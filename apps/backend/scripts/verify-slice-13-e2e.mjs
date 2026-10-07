#!/usr/bin/env node
/**
 * LIVE E2E verification for Vertical Slice 13 — "Marketplace & 1-Click Templates".
 *
 * Against a RUNNING backend + migrated DB it proves the whole loop:
 *   1. SuperAdmin creates a global template on `sys_noroset.branding_tokens`
 *   2. The template appears in `GET /platform/templates`
 *   3. A tenant installs it via `POST /marketplace/templates/:id/install`
 *      (Deployment Engine: tables -> forms -> flows, symbolic id mapping)
 *   4. A second install is refused with 409 (views_config idempotency stamp)
 *   5. The template is deleted (cleanup)
 *
 * Usage:
 *   node ./scripts/verify-slice-13-e2e.mjs
 *   BACKEND_URL=http://127.0.0.1:4100 SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... \
 *     node ./scripts/verify-slice-13-e2e.mjs
 */
const BASE = (process.env.BACKEND_URL || "http://127.0.0.1:4100").replace(/\/$/, "");
const EMAIL = (process.env.SUPER_ADMIN_EMAIL || "admin@noroset.dev").trim();
const PASSWORD = process.env.SUPER_ADMIN_PASSWORD || "DevAdmin1234";

let cookies = "";

async function req(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookies ? { Cookie: cookies } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (setCookie.length) {
    cookies = setCookie.map((c) => c.split(";")[0]).join("; ");
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const TEMPLATE = {
  title: `E2E Template ${Date.now()}`,
  description: "قالب آزمایشی نصب یک‌کلیکه",
  category: "HR",
  icon: "🧪",
  status: "ACTIVE",
  payload: {
    dataTables: [
      { key: "tpl_table_1", name: `E2E Table ${Date.now()}`, columnsSchema: [], viewsConfig: [] },
    ],
    forms: [
      { key: "tpl_form_1", title: "E2E Form", fieldsSchema: [], linkedTableKey: "tpl_table_1" },
    ],
    flows: [
      { key: "tpl_flow_1", title: "E2E Flow", nodesConfig: [{ id: "s1", stageFormId: "tpl_form_1" }], linkedTableKey: "tpl_table_1" },
    ],
  },
};

async function main() {
  console.log(`Marketplace & 1-Click Templates — E2E against ${BASE}\n`);

  const login = await req("POST", "/auth/login", { identifier: EMAIL, password: PASSWORD });
  record("SuperAdmin login", login.status < 400, `HTTP ${login.status}`);
  if (login.status >= 400) throw new Error("login failed");

  const created = await req("POST", "/platform/templates", TEMPLATE);
  record("create global template", created.status < 400 && created.json?.id, `id=${created.json?.id}`);
  const templateId = created.json?.id;
  if (!templateId) throw new Error("template create failed");

  const list = await req("GET", "/platform/templates");
  record(
    "template appears in SuperAdmin library",
    list.status < 400 && Array.isArray(list.json) && list.json.some((t) => t.id === templateId),
    `${Array.isArray(list.json) ? list.json.length : "?"} templates`,
  );

  const storefront = await req("GET", "/marketplace/templates");
  record(
    "ACTIVE template visible in workspace storefront",
    storefront.status < 400 && storefront.json.some((t) => t.id === templateId),
    `${Array.isArray(storefront.json) ? storefront.json.length : "?"} storefront templates`,
  );

  const install = await req("POST", `/marketplace/templates/${templateId}/install`, {});
  record(
    "install template (Deployment Engine)",
    install.status < 400 && install.json?.installed?.tables === 1 && install.json?.installed?.forms === 1 && install.json?.installed?.flows === 1,
    JSON.stringify(install.json?.installed ?? install.json),
  );

  const second = await req("POST", `/marketplace/templates/${templateId}/install`, {});
  record("second install refused (idempotency 409)", second.status === 409, `HTTP ${second.status}`);

  const del = await req("DELETE", `/platform/templates/${templateId}`);
  record("delete template (cleanup)", del.status < 400, `HTTP ${del.status}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("E2E failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
