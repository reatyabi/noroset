/**
 * Verification script for Vertical Slice 11 — "NoroLink & Public Form Gateway".
 *
 * Exercises the pure logic (no DB, no network) so the deterministic slug, the
 * tolerant JSONB parsers, the `{{template}}` interpolation and the secret
 * masking are proven offline:
 *
 *   npm run build -w noroset-backend   # emits dist/ first
 *   node ./scripts/verify-slice-11.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const { deriveFormSlug, isValidFormSlug, publicFormUrl } = require("../dist/modules/core/public-slug.js");
const { parseNoroLinkConfig, writeNoroLinkConfig, findEndpoint, findWebhook } = require(
  "../dist/modules/core/integration-config.js",
);
const { secretMapKey, maskSecret, NOROLINK_SECRET_PREFIX } = require(
  "../dist/modules/core/secret-vault.js",
);
const {
  interpolateTemplate,
  renderPayload,
  renderHeaders,
  extractPatchValue,
  readPath,
} = require("../dist/modules/noroflow/external-api.engine.js");
const { parseStages } = require("../dist/modules/noroflow/noroflow-schema.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// ---------------------------------------------------------------------------
console.log("Deterministic public-form slug (zero schema drift)");
// ---------------------------------------------------------------------------
const SCHEMA_A = "1f0c7a2e-4b6d-4f8a-9c1e-8d2b3a4c5e6f";
const SCHEMA_B = "9e8d7c6b-5a49-4837-b6c5-d4e3f2a1b0c9";

check("same schema id always produces the same slug", () => {
  assert.equal(deriveFormSlug(SCHEMA_A), deriveFormSlug(SCHEMA_A));
});

check("different schema ids produce different slugs", () => {
  assert.notEqual(deriveFormSlug(SCHEMA_A), deriveFormSlug(SCHEMA_B));
});

check("slug shape is `f-` + 10 base36 chars and validates", () => {
  const slug = deriveFormSlug(SCHEMA_A);
  assert.match(slug, /^f-[0-9a-z]{10}$/);
  assert.ok(isValidFormSlug(slug));
  assert.ok(!isValidFormSlug("nope"));
  assert.ok(!isValidFormSlug("f-000"));
});

check("slug ignores UUID casing / hyphens (stable across formatting)", () => {
  assert.equal(deriveFormSlug(SCHEMA_A.toUpperCase()), deriveFormSlug(SCHEMA_A));
  assert.equal(deriveFormSlug(SCHEMA_A.replace(/-/g, "")), deriveFormSlug(SCHEMA_A));
});

check("publicFormUrl points at /f/<slug>", () => {
  const url = publicFormUrl(SCHEMA_A, "https://app.noroset.com/");
  assert.ok(url.startsWith("https://app.noroset.com/f/"));
  assert.ok(url.endsWith(deriveFormSlug(SCHEMA_A)));
});

// ---------------------------------------------------------------------------
console.log("Unified secret vault key namespacing + masking");
// ---------------------------------------------------------------------------
check("secret map keys are namespaced per endpoint", () => {
  const key = secretMapKey("ep-1", "SMS_TOKEN");
  assert.equal(key, `${NOROLINK_SECRET_PREFIX}ep-1:SMS_TOKEN`);
});

check("secret previews mask but stay recognizable", () => {
  assert.equal(maskSecret("sk-abcdefghijkl-1234"), "sk-a…1234");
  assert.equal(maskSecret("short"), "••••");
  assert.equal(maskSecret(""), "");
  assert.ok(!maskSecret("supersecrettokenvalue").includes("supersecrettokenvalue"));
});

// ---------------------------------------------------------------------------
console.log("branding_tokens.norolink tolerant parser (endpoints + webhooks)");
// ---------------------------------------------------------------------------
const rawConfig = {
  bio: "شرکت نمونه",
  links: [{ id: "l1", label: "سایت", href: "https://example.com" }],
  endpoints: [
    {
      id: "ep-sms",
      name: "پنل پیامک",
      protocolType: "REST_API",
      baseUrl: "https://sms.example.com/send",
      method: "post",
      secretRefs: ["SMS_TOKEN"],
      secretHeaders: ["Authorization"],
      timeoutMs: 5000,
    },
    { NOT_AN_OBJECT: true },
    { name: "بدون شناسه" },
  ],
  webhooks: [
    {
      hookKey: "wh_orders",
      label: "سفارش‌ها",
      targetFormId: "1f0c7a2e-4b6d-4f8a-9c1e-8d2b3a4c5e6f",
      methods: ["post", "BOGUS"],
    },
    { hookKey: "missing-target" },
  ],
};

const config = parseNoroLinkConfig(rawConfig);

check("keeps valid endpoints and drops unusable entries", () => {
  assert.equal(config.endpoints.length, 1);
  assert.equal(config.endpoints[0].id, "ep-sms");
  assert.equal(config.endpoints[0].method, "POST", "lowercase method is normalized");
  assert.deepEqual(config.endpoints[0].secretRefs, ["SMS_TOKEN"]);
  assert.equal(config.endpoints[0].timeoutMs, 5000);
});

check("keeps valid webhooks, drops those with no target form", () => {
  assert.equal(config.webhooks.length, 1);
  assert.equal(config.webhooks[0].hookKey, "wh_orders");
  assert.deepEqual(config.webhooks[0].methods, ["POST"]);
  assert.equal(config.webhooks[0].signatureHeader, "x-noroset-signature");
});

check("legacy `bio`/`links` survive a parse → write round-trip", () => {
  const written = writeNoroLinkConfig(config);
  assert.equal(written.bio, "شرکت نمونه");
  assert.equal(written.links.length, 1);
});

check("lookups resolve by id / hookKey and miss cleanly", () => {
  assert.equal(findEndpoint(config, "ep-sms").name, "پنل پیامک");
  assert.equal(findEndpoint(config, "nope"), null);
  assert.equal(findWebhook(config, "wh_orders").label, "سفارش‌ها");
  assert.equal(findWebhook(config, "nope"), null);
});

check("empty / hostile input degrades to a safe empty config", () => {
  for (const bad of [null, undefined, 42, "x", [], { endpoints: "nope" }]) {
    const parsed = parseNoroLinkConfig(bad);
    assert.deepEqual(parsed.endpoints, []);
    assert.deepEqual(parsed.webhooks, []);
  }
});


// ---------------------------------------------------------------------------
console.log("Outbound EXTERNAL_API stage — tolerant parse + interpolation");
// ---------------------------------------------------------------------------
check("EXTERNAL_API stages parse with their outbound config", () => {
  const stages = parseStages([
    {
      id: "stage_1",
      title: "ارسال پیامک",
      targetStatusValue: "پیامک ارسال‌شد",
      assigneeType: "EXTERNAL_API",
      externalApi: {
        endpointId: "ep-sms",
        payloadTemplate: '{"mobile":"{{record.mobile}}"}',
        responsePatchField: "sms_id",
        responsePatchPath: "id",
      },
    },
    { id: "stage_2", title: "بررسی", assigneeType: "ROLE", assigneeRole: "ADMIN" },
  ]);
  assert.equal(stages.length, 2);
  assert.equal(stages[0].assigneeType, "EXTERNAL_API");
  assert.equal(stages[0].externalApi.endpointId, "ep-sms");
  assert.equal(stages[0].externalApi.responsePatchField, "sms_id");
  assert.equal(stages[1].externalApi, undefined, "human stage carries no API config");
});

check("legacy stage rows without externalApi still parse (zero migration)", () => {
  const stages = parseStages([
    { id: "s1", title: "تایید", assigneeType: "ROLE", assigneeRole: "ADMIN" },
  ]);
  assert.equal(stages.length, 1);
  assert.equal(stages[0].externalApi, undefined);
});

check("snake_case `external_api` payloads are accepted too", () => {
  const stages = parseStages([
    {
      id: "s1",
      assigneeType: "EXTERNAL_API",
      external_api: { endpoint_id: "ep-x", payload_template: "{}" },
    },
  ]);
  assert.equal(stages[0].externalApi.endpointId, "ep-x");
});

const ctx = { record: { mobile: "09123456789", owner: { name: "علی" } }, order_id: "A-42" };

check("{{record.*}} / {{flat}} tokens interpolate from the snapshot", () => {
  assert.equal(
    interpolateTemplate("موبایل {{record.mobile}} — سفارش {{order_id}}", ctx),
    "موبایل 09123456789 — سفارش A-42",
  );
});

check("nested dotted paths resolve", () => {
  assert.equal(interpolateTemplate("{{record.owner.name}}", ctx), "علی");
  assert.equal(readPath(ctx, "record.owner.name"), "علی");
  assert.equal(readPath(ctx, "record.missing.deep"), undefined);
});

check("missing tokens render as empty strings (never `undefined`)", () => {
  assert.equal(interpolateTemplate("x={{record.nope}}", ctx), "x=");
  assert.ok(!interpolateTemplate("{{a.b.c}}", {}).includes("undefined"));
});

check("a JSON template renders as a JSON body", () => {
  const rendered = renderPayload(
    { endpointId: "e", payloadTemplate: '{"to":"{{record.mobile}}","ref":"{{order_id}}"}' },
    ctx,
  );
  assert.equal(rendered.isJson, true);
  assert.deepEqual(JSON.parse(rendered.body), { to: "09123456789", ref: "A-42" });
});

check("a non-JSON template renders verbatim", () => {
  const rendered = renderPayload(
    { endpointId: "e", payloadTemplate: "mobile={{record.mobile}}" },
    ctx,
  );
  assert.equal(rendered.isJson, false);
  assert.equal(rendered.body, "mobile=09123456789");
});

check("header templates resolve `Name: value` lines", () => {
  const headers = renderHeaders("X-Order: {{order_id}}\nX-Owner: {{record.owner.name}}", ctx);
  assert.deepEqual(headers, { "X-Order": "A-42", "X-Owner": "علی" });
  assert.deepEqual(renderHeaders(undefined, ctx), {});
});

check("response patch value is read from the configured path", () => {
  const result = {
    ok: true,
    status: 200,
    durationMs: 12,
    responseText: '{"id":"SMS-99","status":"queued"}',
    logRequest: {},
    error: null,
  };
  assert.equal(extractPatchValue(result, "id"), "SMS-99");
  assert.equal(extractPatchValue({ ...result, ok: false }, "id"), null);
  assert.equal(extractPatchValue({ ...result, responseText: "plain" }, "id"), "plain");
});

// ---------------------------------------------------------------------------
console.log(`\nSlice 11 verification passed: ${passed} checks.`);

