#!/usr/bin/env node
/**
 * LIVE E2E verification for the "NoroSet OS" SuperAdmin Platform Studio
 * (Vertical Slice 10 — `/platform`).
 *
 * Simulates a SuperAdmin session against a RUNNING backend and exercises all
 * six studio tabs end-to-end:
 *
 *   1. Telemetry        — GET  /platform/overview (CPU / RAM / uptime + counts)
 *   2. LLM Router       — PUT/GET /platform/llm-router + POST .../llm-router/test
 *   3. Tenants & Billing— GET /platform/tenants, POST .../:id/top-up, POST .../:id/impersonate
 *   4. Users            — GET  /platform/users
 *   5. Plans & Ann.     — PUT/GET /platform/announcements (global banner in sys_noroset JSONB)
 *   6. Design System    — static scan of platform-studio.tsx for physical margins (ml/mr)
 *   7. Authz boundary   — a non-SUPER_ADMIN session must be rejected (403)
 *
 * Usage (defaults target the local dev stack on :4100):
 *   node ./scripts/verify-platform-os.mjs
 *   BACKEND_URL=http://127.0.0.1:4100 \
 *   SUPER_ADMIN_EMAIL=admin@noroset.dev \
 *   SUPER_ADMIN_PASSWORD=DevAdmin1234 \
 *   node ./scripts/verify-platform-os.mjs
 *
 * The script performs a REAL +500 credit top-up on a target tenant. It is
 * dev/test oriented; override TARGET_TENANT_SLUG to pick the wallet it mutates.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const BASE = (process.env.BACKEND_URL || "http://127.0.0.1:4100").replace(/\/$/, "");
const EMAIL = (process.env.SUPER_ADMIN_EMAIL || "admin@noroset.dev").trim();
const PASSWORD = process.env.SUPER_ADMIN_PASSWORD || "DevAdmin1234";
/** Tenant that the top-up / impersonation tests target (never the system tenant). */
const TARGET_TENANT_SLUG = (process.env.TARGET_TENANT_SLUG || "").trim();
const TOP_UP_AMOUNT = 500;

const here = dirname(fileURLToPath(import.meta.url));
const STUDIO_TSX = resolve(here, "../../frontend/components/platform/platform-studio.tsx");

// ---------------------------------------------------------------------------
// Tiny test harness
// ---------------------------------------------------------------------------
const results = [];
let token = null;

function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  const icon = ok ? "PASS" : "FAIL";
  console.log(`  [${icon}] ${name}${detail ? ` — ${detail}` : ""}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, typeof detail === "string" ? detail : "");
    return true;
  } catch (error) {
    record(name, false, error instanceof Error ? error.message : String(error));
    return false;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function api(method, path, body) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, body: json };
}

function statusChain(res) {
  return `HTTP ${res.status}${res.body?.message ? ` — ${res.body.message}` : ""}`;
}

// ---------------------------------------------------------------------------
// 0) Bootstrap: authenticate as SUPER_ADMIN
// ---------------------------------------------------------------------------
async function authenticate() {
  const res = await api("POST", "/auth/login", { identifier: EMAIL, password: PASSWORD });
  assert(res.ok, `login failed (${statusChain(res)})`);
  assert(res.body?.accessToken, "login response missing accessToken");
  token = res.body.accessToken;
  const role = res.body?.user?.roleName;
  if (role !== "SUPER_ADMIN") {
    console.warn(`  ! warning: session role is "${role}", expected SUPER_ADMIN`);
  }
  return res.body;
}

// ---------------------------------------------------------------------------
// Tab 1 — Telemetry
// ---------------------------------------------------------------------------
async function testTelemetry() {
  const res = await api("GET", "/platform/overview");
  assert(res.ok, `overview failed (${statusChain(res)})`);
  const { runtime, hardware, platform } = res.body ?? {};
  assert(runtime && hardware && platform, "overview payload missing runtime/hardware/platform");
  assert(typeof runtime.uptimeSeconds === "number", "missing uptimeSeconds");
  assert(typeof hardware.cpuModel === "string" && hardware.cpuCount > 0, "missing CPU telemetry");
  assert(typeof hardware.totalMemoryBytes === "number" && hardware.totalMemoryBytes > 0, "missing RAM telemetry");
  assert(platform.systemTenantSlug === "sys_noroset", "system tenant slug mismatch");
  return `uptime=${Math.round(runtime.uptimeSeconds)}s, cpu=${hardware.cpuCount}, ram=${(
    hardware.totalMemoryBytes / 1024 ** 3
  ).toFixed(1)}GB, tenants=${platform.totalTenants}, users=${platform.totalUsers}`;
}

// ---------------------------------------------------------------------------
// Tab 2 — LLM Router (add mock DeepSeek, verify save, connection test)
// ---------------------------------------------------------------------------
async function testLlmRouter() {
  const before = await api("GET", "/platform/llm-router");
  assert(before.ok, `get router failed (${statusChain(before)})`);

  const MOCK_ID = "mock_deepseek_verify";
  const existing = Array.isArray(before.body?.providers) ? before.body.providers : [];
  const others = existing.filter((p) => p.id !== MOCK_ID);
  const provider = {
    id: MOCK_ID,
    label: "DeepSeek Mock (verify)",
    baseURL: "https://api.deepseek.com/v1",
    models: ["deepseek-chat"],
    creditMultiplier: 1,
    minCreditRequired: 0,
    enabled: true,
    priority: 1,
    // Write-only mock key — must be pgp_sym_encrypt-ed into encrypted_byok_key.
    apiKey: "sk-verify-mock-key-0000",
  };

  const saved = await api("PUT", "/platform/llm-router", {
    providers: [...others, provider],
    fallbackProviderId: MOCK_ID,
  });
  assert(saved.ok, `save router failed (${statusChain(saved)})`);

  const readBack = await api("GET", "/platform/llm-router");
  assert(readBack.ok, `read router failed (${statusChain(readBack)})`);
  const persisted = (readBack.body?.providers ?? []).find((p) => p.id === MOCK_ID);
  assert(persisted, "mock provider was not persisted");
  assert(persisted.baseURL === provider.baseURL, "persisted baseURL mismatch");
  assert(persisted.hasApiKey === true, "mock provider API key was not stored/encrypted");
  assert(
    typeof persisted.apiKeyPreview === "string" && !persisted.apiKeyPreview.includes("verify-mock-key"),
    "API key preview leaked the full secret",
  );
  assert(readBack.body?.fallbackProviderId === MOCK_ID, "fallback provider was not persisted");

  // Connection test — a probe against the mock host. Any structured result is
  // acceptable (ok:true, or ok:false with a reason); a 5xx / thrown error is not.
  const test = await api("POST", "/platform/llm-router/test", {});
  assert(test.ok, `connection test endpoint failed (${statusChain(test)})`);
  assert(typeof test.body?.ok === "boolean", "connection test returned no boolean `ok`");
  return `saved+masked (preview=${persisted.apiKeyPreview}); test ok=${test.body.ok}${
    test.body.reason ? ` (${test.body.reason})` : ""
  }`;
}


// ---------------------------------------------------------------------------
// Tab 3 — Tenants & Billing (list, +500 top-up, impersonate)
// ---------------------------------------------------------------------------
async function testTenantsAndBilling() {
  const list = await api("GET", "/platform/tenants");
  assert(list.ok, `tenant list failed (${statusChain(list)})`);
  assert(Array.isArray(list.body) && list.body.length > 0, "tenant list is empty");
  const candidates = list.body.filter((t) => !t.isSystem);
  assert(candidates.length > 0, "no non-system tenants available to target");
  const target = TARGET_TENANT_SLUG
    ? candidates.find((t) => t.slug === TARGET_TENANT_SLUG) ?? candidates[0]
    : candidates[0];

  const balanceBefore = Number(target.balance ?? 0);

  // Manual +500 AI credit top-up.
  const topUp = await api("POST", `/platform/tenants/${target.id}/top-up`, {
    amount: TOP_UP_AMOUNT,
    note: "verify-platform-os.mjs E2E top-up",
  });
  assert(topUp.ok, `top-up failed (${statusChain(topUp)})`);
  assert(
    Number(topUp.body?.balance) === balanceBefore + TOP_UP_AMOUNT,
    `balance expected ${balanceBefore + TOP_UP_AMOUNT}, got ${topUp.body?.balance}`,
  );

  // Ledger reflects the entry on the system tenant JSONB.
  const ledger = await api("GET", "/platform/billing/ledger");
  assert(ledger.ok, `billing ledger failed (${statusChain(ledger)})`);
  const entry = (ledger.body ?? []).find((e) => e.id === topUp.body?.entry?.id);
  assert(entry && entry.tenantId === target.id && entry.amount === TOP_UP_AMOUNT, "top-up entry missing from ledger");

  // Impersonate — mint a tenant-bound session token.
  const impersonate = await api("POST", `/platform/tenants/${target.id}/impersonate`, {});
  assert(impersonate.ok, `impersonate failed (${statusChain(impersonate)})`);
  assert(
    typeof impersonate.body?.accessToken === "string" && impersonate.body.accessToken.length > 20,
    "impersonation did not mint an accessToken",
  );
  assert(impersonate.body?.tenantId === target.id, "impersonation tenantId mismatch");
  assert(impersonate.body?.user?.tenantSlug === target.slug, "impersonation user tenantSlug mismatch");

  // The minted token must authenticate a real tenant-scoped call.
  const impersonated = await fetch(`${BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${impersonate.body.accessToken}` },
  });
  assert(impersonated.ok, `impersonation token rejected by /auth/me (HTTP ${impersonated.status})`);
  const me = await impersonated.json().catch(() => ({}));
  assert(me.tenantId === target.id, "impersonation token resolves wrong tenant in /auth/me");

  return `target=${target.slug}, ${balanceBefore} → ${topUp.body.balance} (+${TOP_UP_AMOUNT}), ledger✓, impersonate✓`;
}

// ---------------------------------------------------------------------------
// Tab 4 — Global Users
// ---------------------------------------------------------------------------
async function testUsers() {
  const res = await api("GET", "/platform/users");
  assert(res.ok, `user registry failed (${statusChain(res)})`);
  assert(Array.isArray(res.body), "user registry is not an array");
  assert(res.body.length > 0, "user registry is empty");
  const sample = res.body[0];
  assert(typeof sample.id === "string" && typeof sample.fullName === "string", "user record shape invalid");
  assert(typeof sample.memberships === "number", "user record missing membership count");
  return `${res.body.length} users (first: ${sample.email ?? sample.phone ?? sample.id})`;
}


// ---------------------------------------------------------------------------
// Tab 5 — Plans & Announcements (global banner in sys_noroset JSONB)
// ---------------------------------------------------------------------------
async function testAnnouncements() {
  const before = await api("GET", "/platform/announcements");
  assert(before.ok, `list announcements failed (${statusChain(before)})`);

  const marker = `E2E banner ${Date.now()}`;
  const banner = {
    id: `verify_${Date.now()}`,
    title: marker,
    body: "پیام سنجش سراسری از اسکریپت راستی‌آزمایی.",
    severity: "WARNING",
    active: true,
    createdAt: new Date().toISOString(),
  };
  const saved = await api("PUT", "/platform/announcements", { announcements: [banner] });
  assert(saved.ok, `save announcements failed (${statusChain(saved)})`);

  const readBack = await api("GET", "/platform/announcements");
  assert(readBack.ok, `read-back announcements failed (${statusChain(readBack)})`);
  const persisted = (readBack.body ?? []).find((a) => a.id === banner.id);
  assert(persisted, "announcement was not persisted to sys_noroset JSONB");
  assert(persisted.title === marker, "announcement title mismatch after read-back");
  assert(persisted.severity === "WARNING", "announcement severity mismatch after read-back");

  // Plans tab shares the same JSONB store — verify it round-trips too.
  const plans = await api("GET", "/platform/plans");
  assert(plans.ok, `get plans failed (${statusChain(plans)})`);
  assert(Array.isArray(plans.body?.plans) && plans.body.plans.length > 0, "no plans returned");
  assert(plans.body?.flags && typeof plans.body.flags.signupEnabled === "boolean", "flags payload invalid");

  return `banner persisted (${marker.slice(0, 18)}…); ${plans.body.plans.length} plans, ${
    Object.keys(plans.body.flags).length
  } flags`;
}

// ---------------------------------------------------------------------------
// Tab 6 — Design System (static RTL logical-property scan)
// ---------------------------------------------------------------------------
const PHYSICAL_UTILITY_RE =
  /(^|[\s"'`])(ml|mr|pl|pr)-[0-9a-z[]|(^|[\s"'`])text-(left|right)\b|(^|[\s"'`])border-[lr](-[0-9a-z[]|\b)|(^|[\s"'`])rounded-[lr](-[0-9a-z[]|\b)|(^|[\s"'`])(left|right)-[0-9]/g;

async function testDesignSystem() {
  const source = readFileSync(STUDIO_TSX, "utf8");
  const lines = source.split("\n");
  const offences = [];
  lines.forEach((line, index) => {
    const matches = line.match(PHYSICAL_UTILITY_RE);
    if (matches) {
      for (const m of matches) offences.push(`L${index + 1}: "${m.trim()}"`);
    }
  });
  assert(offences.length === 0, `physical RTL utilities found in platform-studio.tsx: ${offences.slice(0, 8).join(", ")}`);
  // Sanity: the file must actually use logical properties.
  assert(
    /\bms-|\bme-|\bps-|\bpe-|\btext-start\b|\btext-end\b|\bborder-s-|\bborder-e-/.test(source),
    "no logical RTL utilities (ms/me/ps/pe/border-s) found — unexpected",
  );
  return `logical RTL clean (${lines.length} lines scanned, 0 physical utilities)`;
}



// ---------------------------------------------------------------------------
// Tab 7 (bonus) — Authorization boundary (non-SUPER_ADMIN is rejected)
// ---------------------------------------------------------------------------
async function testAuthorizationBoundary() {
  // A freshly-registered OWNER must NOT reach the platform studio.
  const email = `e2e-nonadmin-${Date.now()}@example.com`;
  const reg = await fetch(`${BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Passw0rd123", fullName: "E2E NonAdmin" }),
  });
  assert(reg.ok, `registration for boundary test failed (HTTP ${reg.status})`);
  const regBody = await reg.json().catch(() => ({}));
  assert(regBody?.accessToken, "boundary-test registration returned no token");

  const res = await fetch(`${BASE}/platform/overview`, {
    headers: { Authorization: `Bearer ${regBody.accessToken}` },
  });
  assert(res.status !== 200, "non-SUPER_ADMIN was granted platform access (expected 403)");
  return `OWNER session (role=${regBody?.user?.roleName}) correctly rejected — HTTP ${res.status}`;
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
async function ensureSystemTenant() {
  const res = await api("GET", "/platform/overview");
  if (res.status === 404 && /sys_noroset/.test(JSON.stringify(res.body))) {
    throw new Error(
      "system tenant `sys_noroset` is not provisioned — run:\n" +
        "    DATABASE_URL=postgresql://... npm run seed:system-tenant -w noroset-backend",
    );
  }
}

async function main() {
  console.log(`\nNoroSet OS — live E2E verification`);
  console.log(`  backend : ${BASE}`);
  console.log(`  admin   : ${EMAIL}\n`);

  await check("0 · SuperAdmin authentication", async () => {
    const session = await authenticate();
    await ensureSystemTenant();
    return `role=${session?.user?.roleName}, tenant=${session?.user?.tenantSlug}`;
  });

  if (!token) {
    printMatrix();
    process.exit(1);
  }

  console.log("Tab checks");
  await check("1 · Telemetry (CPU / RAM / uptime)", testTelemetry);
  await check("2 · LLM Router (mock DeepSeek + connection test)", testLlmRouter);
  await check("3 · Tenants & Billing (top-up + impersonate)", testTenantsAndBilling);
  await check("4 · Global user registry", testUsers);
  await check("5 · Announcements (global JSONB banner)", testAnnouncements);
  await check("6 · Design System (RTL logical utilities)", testDesignSystem);
  await check("7 · Authorization boundary (non-SuperAdmin rejected)", testAuthorizationBoundary);

  printMatrix();
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}

function printMatrix() {
  console.log("\n================ PASS / FAIL MATRIX ================");
  for (const r of results) {
    console.log(`  ${r.ok ? "✅ PASS" : "❌ FAIL"}  ${r.name}${r.detail ? `\n           ${r.detail}` : ""}`);
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`----------------------------------------------------`);
  console.log(`  ${passed}/${results.length} checks passed`);
  console.log("====================================================\n");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  printMatrix();
  process.exit(1);
});

