#!/usr/bin/env node
/**
 * Vertical Slice 6B — end-to-end verification.
 *
 * Covers: organizational data classification inside `columns_schema`,
 * clearance-aware access, live AI knowledge grounding into
 * `ai_knowledge_chunks`, record links (`data.__links`), CSV import/export,
 * the `1x` General AI Skills, and the NoroData → NoroForm form bridge.
 *
 * Usage: node apps/backend/scripts/verify-slice-6b.mjs
 */
const base = (process.env.BACKEND_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');

let token = '';
let cookie = '';
const failures = [];
const passes = [];

function ok(label, extra = '') {
  passes.push(label);
  console.log(`OK   ${label}${extra ? ` — ${extra}` : ''}`);
}

function fail(label, detail) {
  failures.push(label);
  console.error(`FAIL ${label}`, detail ?? '');
}

function check(label, condition, detail) {
  if (condition) ok(label);
  else fail(label, detail);
  return Boolean(condition);
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body: payload };
}

async function register() {
  const email = `slice6b-${Date.now()}@example.com`;
  const res = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Passw0rd123', fullName: 'Slice 6B Owner' }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.accessToken) {
    throw new Error(`register failed: ${res.status} ${JSON.stringify(payload)}`);
  }
  token = payload.accessToken;
  cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  return payload.user;
}

async function main() {
  const health = await api('/health');
  check('health', health.ok && health.body.db === 'up', health.body);

  const user = await register();
  ok('register + provision', `tenant=${user.tenantSlug}`);

  // --- 1. Templates + AI table generation (1x) ------------------------------
  const templates = await api('/norodata/tables/templates');
  check(
    'GET /norodata/tables/templates returns 4 canonical templates',
    templates.ok && templates.body.templates?.length === 4,
    templates.body,
  );
  check(
    'owner clearance resolves to RESTRICTED',
    templates.body.clearance === 'RESTRICTED',
    templates.body.clearance,
  );

  const generated = await api('/norodata/ai/generate-table', {
    method: 'POST',
    body: { prompt: 'جدول پیگیری فروش مشتریان با مبلغ، تاریخ و وضعیت' },
  });
  check(
    'POST /norodata/ai/generate-table (1x)',
    generated.ok && generated.body.columns?.length >= 3,
    generated.body,
  );
  check(
    'AI suggested a domain category',
    generated.body.classification?.domainCategory === 'SALES',
    generated.body.classification,
  );

  // --- 2. Create a classified table from a template -------------------------
  const created = await api('/norodata/tables', {
    method: 'POST',
    body: { templateKey: 'crm-customers' },
  });
  check(
    'POST /norodata/tables (template, active)',
    created.ok && Boolean(created.body.tableId),
    created.body,
  );
  const tableId = created.body.tableId;

  const tables = await api('/norodata/tables');
  const createdTable = tables.body.find((t) => t.id === tableId);
  check(
    'classification unwrapped on GET /norodata/tables',
    createdTable?.sensitivityLevel === 'CONFIDENTIAL' &&
      createdTable?.domainCategory === 'SALES' &&
      createdTable?.aiIndexEnabled === true,
    createdTable,
  );
  check('created table is active (not shadow)', createdTable?.isShadow === false, createdTable);

  // --- 3. Record create → live AI grounding --------------------------------
  const record = await api(`/norodata/tables/${tableId}/records`, {
    method: 'POST',
    body: { full_name: 'شرکت نمونه', mobile: '09121234567', credit: 1500000, status: 'سرنخ' },
  });
  check('POST record', record.ok && Boolean(record.body.recordId), record.body);
  check('record reports AI grounding', record.body.aiGrounded === true, record.body);

  const sync = await api(`/norodata/tables/${tableId}/sync-ai`, { method: 'POST', body: {} });
  check('POST /sync-ai rebuilds knowledge chunks', sync.ok && sync.body.indexed === 1, sync.body);
  check(
    'knowledge chunk source_doc_title prefix',
    sync.body.sourceDocTitlePrefix === 'NoroData:بانک مشتریان CRM#',
    sync.body.sourceDocTitlePrefix,
  );

  // --- 4. ai_knowledge_chunks carries classification metadata --------------
  const docs = await api('/norofile/documents');
  const grounded = (docs.body ?? []).find((d) => d.sourceModule === 'NORODATA');
  check('ai_knowledge_chunks contains the NoroData chunk', Boolean(grounded), docs.body?.length);
  check(
    'grounded chunk carries sensitivity_level + source_doc_title',
    grounded?.metadata?.sensitivity_level === 'CONFIDENTIAL' &&
      String(grounded?.metadata?.source_doc_title ?? '').startsWith('NoroData:'),
    grounded?.metadata,
  );
  check(
    'grounded chunk visibility_scope encodes classification',
    grounded?.visibilityScope === 'SENSITIVITY:CONFIDENTIAL',
    grounded?.visibilityScope,
  );

  // --- 5. Record links stored inside `data.__links` ------------------------
  const second = await api('/norodata/tables', {
    method: 'POST',
    body: {
      name: 'جدول پیگیری عملیات',
      classification: {
        sensitivityLevel: 'INTERNAL',
        domainCategory: 'OPERATIONS',
        aiIndexEnabled: true,
        aiContextNote: '',
      },
      columns: [
        { key: 'title', label: 'عنوان', type: 'text', required: true },
        { key: 'amount', label: 'مبلغ (تومان)', type: 'currency_irr', required: false },
      ],
    },
  });
  check('POST /norodata/tables (from scratch)', second.ok && Boolean(second.body.tableId), second.body);

  const targetRecord = await api(`/norodata/tables/${second.body.tableId}/records`, {
    method: 'POST',
    body: { title: 'تسویه مهر', amount: 500000 },
  });
  check('target record created', targetRecord.ok, targetRecord.body);

  const link = await api(`/norodata/tables/${tableId}/records/${record.body.recordId}/links`, {
    method: 'POST',
    body: {
      linkType: 'RELATES_TO',
      targetTableId: second.body.tableId,
      targetRecordId: targetRecord.body.recordId,
      label: 'تسویه مرتبط',
    },
  });
  check('POST record link', link.ok && link.body.links?.length === 1, link.body);
  check(
    'link decorated with target table + sensitivity',
    link.body.links?.[0]?.targetTableName === 'جدول پیگیری عملیات' &&
      link.body.links?.[0]?.targetSensitivityLevel === 'INTERNAL',
    link.body.links?.[0],
  );

  const links = await api(`/norodata/tables/${tableId}/records/${record.body.recordId}/links`);
  check('GET record links', links.ok && links.body.links?.length === 1, links.body);

  const recordsAfterLink = await api(`/norodata/tables/${tableId}/records`);
  check(
    '__links persisted inside record data JSONB',
    Array.isArray(recordsAfterLink.body.records?.[0]?.data?.__links),
    recordsAfterLink.body.records?.[0]?.data,
  );

  // --- 6. AI query (1x) with clearance + aggregates ------------------------
  const query = await api('/norodata/ai/query', {
    method: 'POST',
    body: { question: 'جمع مبلغ بیشتر از ۱۰۰۰', tableId },
  });
  check('POST /norodata/ai/query (1x)', query.ok && typeof query.body.answer === 'string', query.body);
  check(
    'AI query returns clearance + aggregates',
    query.body.clearance === 'RESTRICTED' && typeof query.body.aggregates?.count === 'number',
    query.body.aggregates,
  );
  check('AI query matched the classified record', query.body.matches?.length >= 1, query.body.matches);

  // --- 7. AI cleanse (1x) — Persian digits / ک / Sheba ---------------------
  const dirty = await api('/norodata/tables', {
    method: 'POST',
    body: {
      name: 'جدول نیازمند پاک‌سازی',
      classification: {
        sensitivityLevel: 'INTERNAL',
        domainCategory: 'GENERAL',
        aiIndexEnabled: true,
        aiContextNote: '',
      },
      columns: [
        { key: 'full_name', label: 'نام', type: 'text', required: true },
        { key: 'mobile', label: 'موبایل', type: 'mobile_ir', required: false },
        { key: 'shaba', label: 'شبا', type: 'iban_sheba', required: false },
      ],
    },
  });
  await api(`/norodata/tables/${dirty.body.tableId}/records`, {
    method: 'POST',
    body: {
      full_name: 'كيان   تست',
      mobile: '۰۹۱۲۳۴۵۶۷۸۹',
      shaba: 'IR۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶۷۸۹۰۱۲',
    },
  });
  const cleanse = await api(`/norodata/ai/cleanse/${dirty.body.tableId}`, {
    method: 'POST',
    body: {},
  });
  check('POST /norodata/ai/cleanse (1x, charged)', cleanse.ok && cleanse.body.charged >= 1, cleanse.body);
  check('cleanse normalized values', cleanse.body.changedFields >= 1, cleanse.body.changes);

  const cleansed = await api(`/norodata/tables/${dirty.body.tableId}/records`);
  const cleanedData = cleansed.body.records?.[0]?.data ?? {};
  check(
    'cleanse produced ASCII mobile + canonical Sheba + fixed ک',
    cleanedData.mobile === '09123456789' &&
      cleanedData.shaba === 'IR1234567890123456789012' &&
      String(cleanedData.full_name ?? '').includes('ک'),
    cleanedData,
  );

  // --- 8. CSV export (UTF-8 BOM) / import ---------------------------------
  const csv = await api(`/norodata/tables/${second.body.tableId}/export-csv`);
  check(
    'GET /export-csv returns a UTF-8 BOM payload',
    csv.ok && csv.body.csv?.startsWith('\uFEFF'),
    JSON.stringify(csv.body.csv?.slice(0, 14)),
  );

  const imported = await api(`/norodata/tables/${second.body.tableId}/import-csv`, {
    method: 'POST',
    body: { csv: 'عنوان,مبلغ (تومان)\nفروش آبان,۱۲۵۰۰۰۰\nفروش آذر,850000' },
  });
  check(
    'POST /import-csv handles header + Persian digits',
    imported.ok && imported.body.imported === 2,
    imported.body,
  );

  // --- 9. Classification patch + AI-index purge ---------------------------
  const patched = await api(`/norodata/tables/${second.body.tableId}`, {
    method: 'PATCH',
    body: {
      sensitivityLevel: 'CONFIDENTIAL',
      domainCategory: 'FINANCE',
      aiContextNote: 'مبالغ به تومان است.',
    },
  });
  check(
    'PATCH classification (level + domain + note)',
    patched.ok &&
      patched.body.sensitivityLevel === 'CONFIDENTIAL' &&
      patched.body.domainCategory === 'FINANCE',
    patched.body,
  );

  const off = await api(`/norodata/tables/${second.body.tableId}`, {
    method: 'PATCH',
    body: { aiIndexEnabled: false },
  });
  check('PATCH aiIndexEnabled=false', off.ok && off.body.aiIndexEnabled === false, off.body);

  const purged = await api(`/norodata/tables/${second.body.tableId}/sync-ai`, {
    method: 'POST',
    body: {},
  });
  check(
    'sync-ai purges chunks when the AI index is off',
    purged.ok && purged.body.removed === true && purged.body.indexed === 0,
    purged.body,
  );

  // --- 10. NoroData → NoroForm form bridge --------------------------------
  const form = await api(`/norodata/tables/${tableId}/create-form`, {
    method: 'POST',
    body: { title: 'فرم ورودی مشتریان' },
  });
  check(
    'POST /create-form creates a linked NoroForm schema',
    form.ok && Boolean(form.body.formId) && form.body.fieldCount >= 4,
    form.body,
  );

  const schemas = await api('/noroform/schemas');
  const linkedForm = schemas.body.find((s) => s.id === form.body.formId);
  check('created form links back to the NoroData table', linkedForm?.linkedTableId === tableId, linkedForm);

  // --- 11. NoroForm edit preserves the classification wrapper -------------
  const edited = await api(`/noroform/schemas/${form.body.formId}`, {
    method: 'PATCH',
    body: {
      fieldsSchema: [{ name: 'full_name', label: 'نام مشتری', type: 'text', required: true }],
    },
  });
  check('PATCH /noroform/schemas succeeds', edited.ok, edited.body);

  const afterEdit = await api('/norodata/tables');
  const preserved = afterEdit.body.find((t) => t.id === tableId);
  check(
    'NoroForm field edit preserves the __classification header',
    preserved?.sensitivityLevel === 'CONFIDENTIAL' &&
      preserved?.domainCategory === 'SALES' &&
      preserved?.aiIndexEnabled === true,
    preserved,
  );

  // --- 12. Delete record removes its grounded chunk -----------------------
  const deleted = await api(`/norodata/records/${record.body.recordId}`, { method: 'DELETE' });
  check('DELETE record', deleted.ok && deleted.body.deleted === true, deleted.body);

  const docsAfter = await api('/norofile/documents');
  const stillGrounded = (docsAfter.body ?? []).find(
    (d) => d.metadata?.record_id === record.body.recordId,
  );
  check('knowledge chunk removed with its record', !stillGrounded, stillGrounded);

  // --- 13. Existing shadow → active upgrade still works --------------------
  const activate = await api('/norodata/activate', { method: 'POST', body: {} });
  check(
    'POST /norodata/activate (shadow upgrade)',
    activate.ok && activate.body.activated === true,
    activate.body,
  );

  // --- Summary -------------------------------------------------------------
  console.log(`\n${passes.length} passed, ${failures.length} failed`);
  if (failures.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exit(1);
});
