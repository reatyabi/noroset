/**
 * Verification script for Vertical Slice 9 — Live LLM Gateway & Auto-PII
 * Redaction Layer. Exercises the pure logic (no DB, no network) so the
 * redaction guarantees and the gateway's JSON/PII guards are proven offline.
 *
 *   node --experimental-strip-types ./scripts/verify-slice-9.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const dist = "../dist/modules/ai-fabric";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { PiiRedactorService, PII_REDACTED_MARKER } = require(`${dist}/pii-redactor.service.js`);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { LlmGatewayService } = require(`${dist}/llm-gateway.service.js`);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { LlmConfigService, SYSTEM_TENANT_SLUG } = require(`${dist}/llm-config.service.js`);

const redactor = new PiiRedactorService();
const gateway = new LlmGatewayService();
const llmConfig = new LlmConfigService();

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}


console.log("PII Redactor");
await check("masks a valid Iranian National ID with a checksum-valid value", () => {
  // 0012345679 is a checksum-valid Iranian NID.
  const out = redactor.redactText("کد ملی 0012345679 ثبت شد");
  assert.match(out, /\[MASKED_NID\]/);
  assert.ok(!out.includes("0012345679"));
});

await check("does NOT mask a checksum-invalid 10-digit number", () => {
  const out = redactor.redactText("شماره سفارش 1234567890");
  assert.ok(out.includes("1234567890"));
});

await check("masks Iranian mobile numbers and Persian-digit variants", () => {
  assert.match(redactor.redactText("تماس 09123456789"), /\[MASKED_MOBILE\]/);
  assert.match(redactor.redactText("تماس ۰۹۱۲۳۴۵۶۷۸۹"), /\[MASKED_MOBILE\]/);
  assert.match(redactor.redactText("تماس +989123456789"), /\[MASKED_MOBILE\]/);
});

await check("masks IBAN/Shaba", () => {
  const out = redactor.redactText("شبا IR820540102680020817909002 حساب");
  assert.match(out, /\[MASKED_IBAN\]/);
});

await check("masks e-mails and 16-digit cards when those rules are enabled", () => {
  assert.match(redactor.redactText("ایمیل a.b@example.co.uk", ["EMAIL"]), /\[MASKED_EMAIL\]/);
  assert.match(redactor.redactText("کارت 6037-9977-1234-5678", ["CARD"]), /\[MASKED_CARD\]/);
});

await check("deep-walks nested payloads preserving shape", () => {
  const payload = {
    form: { owner: "علی", nid: "0012345679", nested: ["09123456789", { x: "a@b.co" }] },
    count: 5,
  };
  const out = redactor.redact(payload, ["NATIONAL_ID", "PHONE", "EMAIL"]);
  assert.equal(typeof out.form, "object");
  assert.equal(out.count, 5);
  assert.equal(out.form.owner, "علی");
  assert.match(out.form.nid, /\[MASKED_NID\]/);
  assert.match(out.form.nested[0], /\[MASKED_MOBILE\]/);
  assert.match(out.form.nested[1].x, /\[MASKED_EMAIL\]/);
});

await check("stamps the redaction marker for the gateway guard", () => {
  const marked = redactor.redactMarked({ a: "0012345679" });
  assert.equal(marked.__pii, PII_REDACTED_MARKER);
});

await check("honors tenant rules (PHONE-only leaves NID intact)", () => {
  const out = redactor.redactText("کد ملی 0012345679 و تماس 09123456789", ["PHONE"]);
  assert.ok(out.includes("0012345679"));
  assert.match(out, /\[MASKED_MOBILE\]/);
});

console.log("LLM Gateway");
await check("extracts a strict JSON object from a fenced reply", () => {
  const parsed = gateway.extractJsonObject('```json\n{"name":"کارکنان"}\n```');
  assert.deepEqual(parsed, { name: "کارکنان" });
});

await check("extracts the first balanced object despite leading/trailing prose", () => {
  const parsed = gateway.extractJsonObject('Sure! {"a":{"b":1}} hope that helps');
  assert.deepEqual(parsed, { a: { b: 1 } });
});

await check("returns null when no JSON object exists", () => {
  assert.equal(gateway.extractJsonObject("no json here"), null);
});

await check("refuses an un-redacted network call (PII guard)", async () => {
  const result = await gateway.completeJson({
    baseURL: "https://example.invalid/v1",
    model: "m",
    apiKey: "k",
    system: "s",
    user: "u",
    redacted: { __pii: "NOT_REDACTED" },
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "NO_CONFIG");
});

await check("returns NO_CONFIG when baseURL/key are missing", async () => {
  const result = await gateway.completeJson({
    baseURL: "",
    model: "",
    apiKey: "",
    system: "s",
    user: "u",
    redacted: { __pii: PII_REDACTED_MARKER },
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "NO_CONFIG");
});

await check("caps retries and maps a transport error to NETWORK_ERROR", async () => {
  const result = await gateway.completeJson({
    baseURL: "https://127.0.0.1:1/v1",
    model: "m",
    apiKey: "k",
    system: "s",
    user: "u",
    redacted: { __pii: PII_REDACTED_MARKER },
    maxRetries: 0,
    timeoutMs: 1500,
  });
  assert.equal(result.ok, false);
  assert.ok(["NETWORK_ERROR", "TIMEOUT", "HTTP_ERROR"].includes(result.reason));
});

console.log("System Tenant & LLM Router");
await check("reserves the sys_noroset slug for the global storage layer", () => {
  assert.equal(SYSTEM_TENANT_SLUG, "sys_noroset");
});

await check("platform fallback is null when no GLOBAL_LLM_* env is configured", () => {
  const saved = { ...process.env };
  delete process.env.GLOBAL_LLM_BASE_URL;
  delete process.env.GLOBAL_LLM_API_KEY;
  assert.equal(llmConfig.platformConfig(), null);
  process.env = saved;
});

await check("platform fallback resolves from env when configured", () => {
  const saved = { ...process.env };
  process.env.GLOBAL_LLM_BASE_URL = "https://api.deepseek.com/v1";
  process.env.GLOBAL_LLM_API_KEY = "sk-test";
  process.env.GLOBAL_LLM_MODEL = "deepseek-chat";
  const cfg = llmConfig.platformConfig();
  assert.equal(cfg?.baseURL, "https://api.deepseek.com/v1");
  assert.equal(cfg?.model, "deepseek-chat");
  process.env = saved;
});

console.log(`\nSLICE_9_10_EXIT=0 (${passed} assertions passed)`);
