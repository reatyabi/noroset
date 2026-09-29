#!/usr/bin/env node
/**
 * Vertical Slice 6A live E2E verification — NoroForm Studio.
 *
 * Covers: create schema (+ companion shadow/active .norodata table) → 1x AI
 * generate-fields → 1x AI autofill → PATCH schema & column sync → Iranian-native
 * validation (accepted + rejected) → digital receipt → submissions list →
 * public n8l visibility filter & public submit.
 *
 * Usage: node apps/backend/scripts/verify-slice-6a.mjs
 */
const base = (process.env.BACKEND_URL || "http://127.0.0.1:4100").replace(/\/$/, "");

let cookie = "";
let failures = 0;
let checks = 0;

function ok(label, extra = "") {
  checks += 1;
  console.log(`  OK  ${label}${extra ? ` — ${extra}` : ""}`);
}

function bad(label, detail) {
  checks += 1;
  failures += 1;
  console.error(`FAIL  ${label}`, detail ?? "");
}

function assert(condition, label, detail) {
  if (condition) ok(label);
  else bad(label, detail);
}

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (setCookie.length > 0) cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
  const payload = await res.json().catch(() => ({}));
  return { status: res.status, body: payload };
}

const VEHICLE_FIELDS = [
  { name: "plate_number", label: "شماره پلاک", type: "text", required: true, order: 0 },
  { name: "national_id", label: "کد ملی", type: "national_id", required: true, order: 1 },
  { name: "mobile", label: "شماره موبایل", type: "mobile_ir", required: true, order: 2 },
  {
    name: "amount",
    label: "هزینه تخمینی (تومان)",
    type: "currency_irr",
    required: false,
    order: 3,
    currencyUnit: "TOMAN",
  },
  { name: "accept_date", label: "تاریخ پذیرش", type: "jalali_date", required: false, order: 4 },
  { name: "sheba", label: "شبا", type: "iban_sheba", required: false, order: 5 },
  { name: "origin", label: "استان و شهر", type: "province_city", required: false, order: 6 },
  {
    name: "vehicle",
    label: "نوع خودرو",
    type: "select",
    required: false,
    order: 7,
    options: ["سواری", "وانت", "کامیون"],
  },
  { name: "description", label: "توضیحات", type: "textarea", required: false, order: 8 },
];

async function main() {
  console.log(`\n== NoroForm Vertical Slice 6A E2E @ ${base} ==\n`);

  // ---------------------------------------------------------------- 0. auth
  const email = `slice6a-${Date.now()}@example.com`;
  const reg = await api("/auth/register", {
    method: "POST",
    body: { email, password: "Passw0rd123", fullName: "Slice 6A Owner" },
  });
  if (reg.status >= 300 || !reg.body?.user?.membershipId) {
    bad("register tenant", `${reg.status} ${JSON.stringify(reg.body)}`);
    process.exit(1);
  }
  const tenantSlug = reg.body.user.tenantSlug;
  ok("register tenant + owner membership", `slug=${tenantSlug}`);

  // ------------------------------------------------- 1. create from template
  const templateForm = await api("/noroform/schemas", {
    method: "POST",
    body: { title: "", templateKey: "petty-cash-invoice" },
  });
  assert(
    templateForm.status < 300,
    "POST /noroform/schemas (template فاکتور تنخواه)",
    `${templateForm.status} ${JSON.stringify(templateForm.body).slice(0, 200)}`,
  );
  const templateId = templateForm.body?.id;
  assert(templateForm.body?.status === "DRAFT", "new schema defaults to DRAFT", templateForm.body?.status);
  assert(Boolean(templateForm.body?.linkedTableId), "companion .norodata table auto-created");
  assert(
    templateForm.body?.linkedTableIsShadow === true,
    "companion table is SHADOW for a standalone NoroForm tenant",
    `isShadow=${templateForm.body?.linkedTableIsShadow}`,
  );
  const fieldTypes = (templateForm.body?.fieldsSchema ?? []).map((f) => f.type);
  assert(
    fieldTypes.includes("currency_irr") &&
      fieldTypes.includes("iban_sheba") &&
      fieldTypes.includes("mobile_ir") &&
      fieldTypes.includes("jalali_date"),
    "template carries Iranian native field types",
    fieldTypes.join(","),
  );

  const norofileTables = await api("/norofile/tables");
  const shadowTable = (norofileTables.body ?? []).find((t) => t.id === templateForm.body?.linkedTableId);
  assert(Boolean(shadowTable), "companion table visible in NoroFile (.norodata)");
  assert(shadowTable?.isShadow === true, "NoroFile reports the table as shadow");

  // ----------------------------------------------------- 2. create blank form
  const blank = await api("/noroform/schemas", {
    method: "POST",
    body: { title: "فرم بدون فیلد", fieldsSchema: [], status: "DRAFT" },
  });
  assert(blank.body?.linkedTableId === null, "empty-field form creates no companion table");

  // -------------------------------------------------------- 3. PATCH + sync
  const patched = await api(`/noroform/schemas/${blank.body.id}`, {
    method: "PATCH",
    body: {
      title: "پذیرش خودرو",
      status: "PUBLISHED",
      fieldsSchema: VEHICLE_FIELDS,
      multimodalConfig: {
        voiceAiEnabled: true,
        visionOcrEnabled: true,
        visibility: "PUBLIC_N8L",
        description: "پذیرش خودرو در ورودی کارگاه",
      },
    },
  });
  assert(patched.status < 300, "PATCH /noroform/schemas/:id", `${patched.status}`);
  assert(patched.body?.title === "پذیرش خودرو", "PATCH applied title/status");
  assert(Boolean(patched.body?.linkedTableId), "PATCH created the companion table on demand");

  const afterSync = await api("/norofile/tables");
  const synced = (afterSync.body ?? []).find((t) => t.id === patched.body?.linkedTableId);
  assert(
    (synced?.columnsSchema ?? []).length === VEHICLE_FIELDS.length,
    "companion .norodata columns auto-synced from fieldsSchema",
    `${(synced?.columnsSchema ?? []).length} columns`,
  );

  // ---------------------------------------------------------- 4. 1x AI skill
  const generated = await api("/noroform/ai/generate-fields", {
    method: "POST",
    body: { prompt: "فرم پذیرش خودرو شامل پلاک، کد ملی، موبایل و هزینه تخمینی" },
  });
  assert(generated.status < 300, "POST /noroform/ai/generate-fields", `${generated.status}`);
  assert(generated.body?.charged === 1, "generate-fields charged exactly 1x", `charged=${generated.body?.charged}`);
  const aiTypes = (generated.body?.fieldsSchema ?? []).map((f) => f.type);
  assert(
    aiTypes.includes("national_id") && aiTypes.includes("mobile_ir") && aiTypes.includes("currency_irr"),
    "AI produced Iranian native field types",
    aiTypes.join(","),
  );

  // ------------------------------------------------------ 5. 1x AI autofill
  const autofill = await api("/noroform/ai/autofill", {
    method: "POST",
    body: {
      schemaId: patched.body.id,
      mode: "VISION_OCR",
      inputText:
        "فاکتور معتبر - نوع خودرو: سواری، شماره پلاک: 12ب345، کد ملی 0499370899، موبایل 09121234567، مبلغ 2500000 تومان، شبا IR760570000000000000000000",
    },
  });
  assert(autofill.status < 300, "POST /noroform/ai/autofill", `${autofill.status}`);
  assert(autofill.body?.charged === 1, "autofill charged exactly 1x", `charged=${autofill.body?.charged}`);
  assert(
    autofill.body?.values?.national_id === "0499370899",
    "autofill extracted the national ID",
    autofill.body?.values?.national_id,
  );
  assert(autofill.body?.values?.mobile === "09121234567", "autofill extracted the mobile number");
  assert(
    autofill.body?.values?.amount === "2500000",
    "autofill extracted the currency amount",
    autofill.body?.values?.amount,
  );
  assert(
    autofill.body?.values?.sheba === "IR760570000000000000000000",
    "autofill extracted the Sheba",
    autofill.body?.values?.sheba,
  );

  // ------------------------------------------------- 6. Iranian validation
  const rejected = await api(`/noroform/schemas/${patched.body.id}/submit`, {
    method: "POST",
    body: {
      submissionPayload: {
        plate_number: "۱۲ب۳۴۵",
        national_id: "0499370898",
        mobile: "08121234567",
        sheba: "IR12057000000000000000000",
      },
    },
  });
  assert(rejected.status === 400, "invalid Iranian formats rejected with 400", `${rejected.status}`);
  const fieldErrors = rejected.body?.fieldErrors ?? [];
  assert(
    fieldErrors.some((e) => e.field === "national_id") &&
      fieldErrors.some((e) => e.field === "mobile") &&
      fieldErrors.some((e) => e.field === "sheba"),
    "field-level Persian errors for each invalid Iranian field",
    fieldErrors.map((e) => e.field).join(","),
  );

  const missingRequired = await api(`/noroform/schemas/${patched.body.id}/submit`, {
    method: "POST",
    body: { submissionPayload: {} },
  });
  assert(missingRequired.status === 400, "missing required fields rejected with 400");

  // ------------------------------------------------------- 7. digital receipt
  const accepted = await api(`/noroform/schemas/${patched.body.id}/submit`, {
    method: "POST",
    body: {
      submissionPayload: {
        plate_number: "۱۲ب۳۴۵",
        national_id: "۰۴۹۹۳۷۰۸۹۹",
        mobile: "۰۹۱۲۱۲۳۴۵۶۷",
        amount: "۲۵۰۰۰۰۰",
        accept_date: "2026-05-08",
        sheba: "IR760570000000000000000000",
        origin: "تهران / تهران",
        vehicle: "سواری",
        description: "پذیرش خودرو در ورودی کارگاه",
      },
    },
  });
  assert(
    accepted.status < 300,
    "valid submission accepted",
    `${accepted.status} ${JSON.stringify(accepted.body).slice(0, 200)}`,
  );
  const receipt = accepted.body ?? {};
  assert(
    /^NF-\d{4}-[0-9A-F]{5}$/.test(receipt.trackingCode ?? ""),
    "digital receipt carries derived tracking code (NF-<jalali>-<hex>)",
    receipt.trackingCode,
  );
  assert(Boolean(receipt.submittedAt), "receipt carries submittedAt", receipt.submittedAt);
  assert(Boolean(receipt.formTitle), "receipt carries formTitle", receipt.formTitle);
  assert(
    Boolean(receipt.createdRecordId),
    "submission created a .norodata record (closed loop via event bus)",
    receipt.createdRecordId,
  );

  const records = await api(`/norofile/tables/${patched.body.linkedTableId}/records`);
  assert(
    (records.body ?? []).length >= 1,
    "record retrievable through NoroFile (read-only drive)",
    `${(records.body ?? []).length} records`,
  );

  // ------------------------------------------------------ 8. submissions list
  const submissions = await api(`/noroform/schemas/${patched.body.id}/submissions?page=1&limit=25`);
  assert(submissions.status === 200, "GET /noroform/schemas/:id/submissions");
  assert(submissions.body?.total === 1, "submissions total counts 1", `total=${submissions.body?.total}`);
  assert(
    submissions.body?.items?.[0]?.trackingCode === receipt.trackingCode,
    "list returns the exact same tracking code as the receipt",
    `${submissions.body?.items?.[0]?.trackingCode} vs ${receipt.trackingCode}`,
  );

  const list = await api("/noroform/schemas");
  const listed = (list.body ?? []).find((s) => s.id === patched.body.id);
  assert(
    listed?.submissionCount === 1,
    "GET /noroform/schemas exposes submissionCount",
    `count=${listed?.submissionCount}`,
  );
  assert(listed?.visibility === "PUBLIC_N8L", "list exposes normalized visibility");

  // ------------------------------------------------ 9. n8l visibility filter
  const publicBox = await api(`/public/n8l/${tenantSlug}`);
  assert(publicBox.status === 200, "GET /public/n8l/:tenantSlug");
  const publicIds = (publicBox.body?.forms ?? []).map((f) => f.id);
  assert(publicIds.includes(patched.body.id), "PUBLISHED + PUBLIC_N8L form exposed on n8l");
  assert(!publicIds.includes(templateId), "DRAFT form hidden from n8l (status filter)");

  const hidden = await api(`/noroform/schemas/${patched.body.id}`, {
    method: "PATCH",
    body: { multimodalConfig: { visibility: "INTERNAL" } },
  });
  assert(hidden.body?.visibility === "INTERNAL", "PATCH flips visibility to INTERNAL");
  const publicBox2 = await api(`/public/n8l/${tenantSlug}`);
  assert(
    !(publicBox2.body?.forms ?? []).some((f) => f.id === patched.body.id),
    "INTERNAL form disappears from n8l after PATCH",
  );

  // -------------------------------------------- 10. public submit + receipt
  await api(`/noroform/schemas/${patched.body.id}`, {
    method: "PATCH",
    body: { multimodalConfig: { visibility: "PUBLIC_N8L" } },
  });
  const sessionCookie = cookie;
  cookie = "";
  const publicSubmit = await api(`/public/n8l/${tenantSlug}/forms/${patched.body.id}/submit`, {
    method: "POST",
    body: {
      submissionPayload: { plate_number: "۲۲ج۴۵۶", national_id: "0499370899", mobile: "09121234567" },
    },
  });
  assert(
    publicSubmit.status < 300,
    "zero-auth public submit (no session cookie)",
    `${publicSubmit.status} ${JSON.stringify(publicSubmit.body).slice(0, 160)}`,
  );
  assert(
    /^NF-\d{4}-[0-9A-F]{5}$/.test(publicSubmit.body?.trackingCode ?? ""),
    "public submit returns the same digital receipt shape",
    publicSubmit.body?.trackingCode,
  );

  const blocked = await api(`/public/n8l/${tenantSlug}/forms/${templateId}/submit`, {
    method: "POST",
    body: { submissionPayload: { amount: 1 } },
  });
  assert(blocked.status === 404, "public submit on a DRAFT form is blocked", `${blocked.status}`);
  cookie = sessionCookie;

  // ------------------------------------------------- 11. submissionCount sync
  const finalList = await api("/noroform/schemas");
  const updated = (finalList.body ?? []).find((s) => s.id === patched.body.id);
  assert(
    updated?.submissionCount === 2,
    "submissionCount reflects workspace + public submissions",
    `count=${updated?.submissionCount}`,
  );

  console.log(`\n== ${checks - failures}/${checks} checks passed ==\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("FATAL", error);
  process.exit(1);
});

