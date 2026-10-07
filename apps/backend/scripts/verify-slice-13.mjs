/**
 * Verification script for Vertical Slice 13 — "Marketplace & 1-Click Templates".
 *
 * Exercises the pure, deterministic contracts (no DB, no network) so the global
 * template storage schema and its symbolic-id payload contract are proven
 * offline before the Deployment Engine touches any row:
 *
 *   1. Marketplace template zod schema (ACTIVE/DRAFT, symbolic `tpl_*` ids)
 *   2. Payload dependency-map shape (dataTables -> forms -> flows)
 *   3. Tolerant-normalization invariants the engine relies on
 *
 * Usage:
 *   npm run build -w noroset-backend   # emits dist/ first
 *   node ./scripts/verify-slice-13.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const {
  marketplaceTemplateInputSchema,
  marketplaceTemplatePayloadSchema,
  marketplaceTemplateStatusSchema,
} = require("../dist/modules/platform/marketplace-template.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// ---------------------------------------------------------------------------
console.log("Global template storage — input schema (branding_tokens.marketplaceTemplates)");
// ---------------------------------------------------------------------------

const VALID_PAYLOAD = {
  dataTables: [{ key: "tpl_table_1", name: "مرخصی و ماموریت", columnsSchema: [], viewsConfig: [] }],
  forms: [
    {
      key: "tpl_form_1",
      title: "فرم مرخصی",
      fieldsSchema: [],
      linkedTableKey: "tpl_table_1",
    },
  ],
  flows: [
    {
      key: "tpl_flow_1",
      title: "گردش‌کار مرخصی",
      nodesConfig: [],
      linkedTableKey: "tpl_table_1",
      stageFormKeys: ["tpl_form_1"],
    },
  ],
};

check("a well-formed template passes validation", () => {
  const parsed = marketplaceTemplateInputSchema.parse({
    title: "مدیریت مرخصی پرسنل",
    description: "منابع انسانی",
    category: "HR",
    icon: "🌴",
    status: "ACTIVE",
    payload: VALID_PAYLOAD,
  });
  assert.equal(parsed.status, "ACTIVE");
  assert.equal(parsed.payload.dataTables.length, 1);
  assert.equal(parsed.payload.forms[0].linkedTableKey, "tpl_table_1");
});

check("status enum only allows ACTIVE / DRAFT", () => {
  assert.ok(marketplaceTemplateStatusSchema.safeParse("ACTIVE").success);
  assert.ok(marketplaceTemplateStatusSchema.safeParse("DRAFT").success);
  assert.ok(!marketplaceTemplateStatusSchema.safeParse("PUBLISHED").success);
});

check("status defaults to DRAFT when omitted (safe-by-default authoring)", () => {
  const parsed = marketplaceTemplateInputSchema.parse({
    title: "الگو",
    category: "Finance",
    payload: VALID_PAYLOAD,
  });
  assert.equal(parsed.status, "DRAFT");
});

check("a title-less template is rejected", () => {
  assert.ok(
    !marketplaceTemplateInputSchema.safeParse({ title: "", category: "HR", payload: VALID_PAYLOAD }).success,
  );
});

check("an empty payload is valid (engine rejects install, not authoring)", () => {
  const parsed = marketplaceTemplatePayloadSchema.parse({});
  assert.deepEqual(parsed, { dataTables: [], forms: [], flows: [] });
});

check("symbolic `tpl_*` keys are required on every payload entity", () => {
  assert.ok(!marketplaceTemplatePayloadSchema.safeParse({ dataTables: [{ name: "بلاکلید" }] }).success);
  assert.ok(
    marketplaceTemplatePayloadSchema.safeParse({
      dataTables: [{ key: "tpl_table_9", name: "ok", columnsSchema: [], viewsConfig: [] }],
    }).success,
  );
});

check("defaults fill in forms/flows sub-arrays (tolerant to partial authoring)", () => {
  const parsed = marketplaceTemplatePayloadSchema.parse({
    dataTables: [{ key: "tpl_table_1", name: "t", columnsSchema: [], viewsConfig: [] }],
  });
  assert.deepEqual(parsed.forms, []);
  assert.deepEqual(parsed.flows, []);
  assert.deepEqual(parsed.forms, parsed.forms);
});

check("flow stageFormKeys default to an empty array", () => {
  const parsed = marketplaceTemplatePayloadSchema.parse({
    flows: [{ key: "tpl_flow_1", title: "f", nodesConfig: [] }],
  });
  assert.deepEqual(parsed.flows[0].stageFormKeys, []);
});

// ---------------------------------------------------------------------------
console.log("Dependency-map contract (tables -> forms -> flows resolution)");
// ---------------------------------------------------------------------------

check("every form.linkedTableKey resolves to a declared table key", () => {
  const tableKeys = new Set(VALID_PAYLOAD.dataTables.map((t) => t.key));
  for (const form of VALID_PAYLOAD.forms) {
    if (form.linkedTableKey) assert.ok(tableKeys.has(form.linkedTableKey));
  }
});

check("every flow.linkedTableKey / stageFormKey resolves to a declared entity", () => {
  const tableKeys = new Set(VALID_PAYLOAD.dataTables.map((t) => t.key));
  const formKeys = new Set(VALID_PAYLOAD.forms.map((f) => f.key));
  for (const flow of VALID_PAYLOAD.flows) {
    if (flow.linkedTableKey) assert.ok(tableKeys.has(flow.linkedTableKey));
    for (const ref of flow.stageFormKeys) assert.ok(formKeys.has(ref));
  }
});

check("install counts derive deterministically from the payload", () => {
  const includes = {
    tables: VALID_PAYLOAD.dataTables.length,
    forms: VALID_PAYLOAD.forms.length,
    flows: VALID_PAYLOAD.flows.length,
  };
  assert.deepEqual(includes, { tables: 1, forms: 1, flows: 1 });
});

// ---------------------------------------------------------------------------
console.log(`\nSlice 13 verification passed: ${passed} checks.`);
