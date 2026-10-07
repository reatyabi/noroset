#!/usr/bin/env node
/**
 * Vertical Slice 6C — end-to-end verification.
 *
 * Covers: entity-driven workflow definitions bound to NoroData tables + status
 * columns, the automatic `record.mutated` entry trigger, manual start, stage
 * progression with automatic entity-status sync, the deterministic Stage Agent
 * on AI-owned stages, the 4-way review (APPROVE / SEND_BACK / REJECT), the
 * embedded record payload + SLA metrics on the cartable + radar endpoints, the
 * two `1x` General AI Skills, and the 4 canonical Persian templates.
 *
 * Usage: node apps/backend/scripts/verify-slice-6c.mjs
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
  const email = `slice6c-${Date.now()}@example.com`;
  const res = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Passw0rd123', fullName: 'Slice 6C Owner' }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.accessToken) {
    throw new Error(`register failed: ${res.status} ${JSON.stringify(payload)}`);
  }
  token = payload.accessToken;
  const setCookie = res.headers.getSetCookie?.() ?? [];
  cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  if (!cookie) {
    const raw = res.headers.get('set-cookie');
    if (raw) cookie = raw.split(';')[0];
  }
  return payload;
}

/** Shared entity-table fixture: a `status` select column drives the states. */
const ENTITY_COLUMNS = [
  { key: 'title', label: 'شرح', type: 'text', required: true },
  { key: 'amount', label: 'مبلغ', type: 'currency_irr', required: true },
  {
    key: 'status',
    label: 'وضعیت',
    type: 'select',
    required: true,
    options: [
      'ثبت‌شده',
      'پیش‌نویس',
      'عدم‌انطباق ثبت‌شده',
      'در انتظار تایید سرپرست',
      'در انتظار کنترل مالی',
      'تسویه‌شده',
      'رد‌شده',
    ],
  },
];

async function main() {
  console.log(`Verifying NoroFlow entity-driven slice 6C at ${base}\n`);

  await register();

  // --- 1. Create the entity table with a status select column --------------
  const tableRes = await api('/norodata/tables', {
    method: 'POST',
    body: { name: 'تنخواه و فاکتور', columns: ENTITY_COLUMNS },
  });
  check('POST /norodata/tables (entity table)', tableRes.ok && Boolean(tableRes.body.tableId), tableRes.body);
  const tableId = tableRes.body.tableId;

  // --- 2. Templates catalog exposes the 4 canonical Persian templates ------
  const templates = await api('/noroflow/definitions/templates');
  check('GET /noroflow/definitions/templates', templates.ok, templates.body);
  const templateList = templates.body.templates ?? [];
  check(
    'all 4 canonical Persian templates are present',
    ['petty_cash_invoice', 'leave_mission', 'iso_capa', 'sales_proforma'].every((key) =>
      templateList.some((t) => t.key === key),
    ),
    templateList.map((t) => t.key),
  );
  const tableCandidate = (templates.body.tables ?? []).find((t) => t.id === tableId);
  check(
    'templates endpoint suggests the entity status column',
    tableCandidate?.suggestedStatusField === 'status',
    tableCandidate,
  );

  // --- 3. Create a definition from a template bound to the table -----------
  const created = await api('/noroflow/definitions', {
    method: 'POST',
    body: {
      templateKey: 'petty_cash_invoice',
      linkedTableId: tableId,
      entityStatusField: 'status',
      entryStatusValue: 'ثبت‌شده',
    },
  });
  check('POST /noroflow/definitions (template)', created.ok && Boolean(created.body.definitionId), created.body);
  const definitionId = created.body.definitionId;
  check(
    'definition is bound to the entity table + status column',
    created.body.entityBinding?.linkedTableId === tableId &&
      created.body.entityBinding?.entityStatusField === 'status',
    created.body.entityBinding,
  );
  check('definition has 3 stages from the template', created.body.stageCount === 3, created.body.stageCount);

  // --- 4. GET definitions reflects the entity binding + stages -------------
  const defs = await api('/noroflow/definitions');
  check('GET /noroflow/definitions', defs.ok && Array.isArray(defs.body), defs.body);
  const def = defs.body.find((d) => d.id === definitionId);
  check(
    'definition view exposes stages with target status values',
    def?.stages?.length === 3 && def.stages.every((s) => typeof s.targetStatusValue === 'string'),
    def?.stages,
  );
  check(
    'definition view resolves the linked table name',
    def?.linkedTableName === 'تنخواه و فاکتور',
    def?.linkedTableName,
  );
  check('definition view reports source = TEMPLATE', def?.source === 'TEMPLATE', def?.source);

  // --- 5. AUTOMATIC TRIGGER: record status change spawns an instance -------
  const record = await api(`/norodata/tables/${tableId}/records`, {
    method: 'POST',
    body: { title: 'تنخواه سفر مشهد', amount: 4500000, status: 'ثبت‌شده' },
  });
  check('POST record with entry status value', record.ok && Boolean(record.body.recordId), record.body);
  const recordId = record.body.recordId;

  const afterTrigger = await api('/noroflow/instances');
  const spawned = (afterTrigger.body ?? []).find((i) => i.recordId === recordId);
  check('record.mutated entry trigger auto-spawned an instance', Boolean(spawned), afterTrigger.body);
  check(
    'auto-spawned instance is RUNNING on the first stage',
    spawned?.status === 'RUNNING' && spawned?.currentStageKey === 'stage_1',
    spawned,
  );
  check(
    'entity status was written to the first stage target value',
    spawned?.entityStatusValue === 'در انتظار تایید سرپرست',
    spawned?.entityStatusValue,
  );
  check(
    'instance exposes a 3-step stageProgress stepper',
    spawned?.stageProgress?.length === 3 && spawned.stageProgress[0].isCurrent === true,
    spawned?.stageProgress,
  );

  // --- 6. Cartable task carries SLA metrics + embedded record -------------
  const tasks = await api('/noroflow/tasks');
  check('GET /noroflow/tasks', tasks.ok && Array.isArray(tasks.body), tasks.body);
  const task = (tasks.body ?? []).find((t) => t.instanceId === spawned?.id);
  check('cartable task exists for the spawned instance', Boolean(task), tasks.body);
  check('task exposes computed SLA metrics', task?.slaStatus === 'ON_TRACK' && task?.dueAt !== null, task);
  check(
    'task exposes the embedded NoroData record payload',
    task?.record?.data?.title === 'تنخواه سفر مشهد',
    task?.record,
  );
  check(
    'task exposes its stage title + target status',
    task?.stageTitle === 'تایید سرپرست واحد',
    task?.stageTitle,
  );
  check('task is PENDING for a human ROLE stage', task?.status === 'PENDING', task?.status);
  check('task has no AI suggestion for a human stage', !task?.aiSuggestedOutput, task?.aiSuggestedOutput);

  // --- 7. `1x` AI case summary + suggested referral note -------------------
  const summary = await api(`/noroflow/ai/summarize-task/${task.id}`, { method: 'POST', body: {} });
  check('POST /noroflow/ai/summarize-task (1x)', summary.ok, summary.body);
  check(
    'summary returns exactly 3 executive lines',
    Array.isArray(summary.body.summary) && summary.body.summary.length === 3,
    summary.body.summary,
  );
  check(
    'summary suggests a Persian administrative referral note',
    typeof summary.body.referralNote === 'string' && summary.body.referralNote.includes('پرونده'),
    summary.body.referralNote,
  );
  check('summary is charged at 1x', summary.body.creditMultiplier === 1, summary.body);

  const afterSummary = await api('/noroflow/tasks');
  const summarized = (afterSummary.body ?? []).find((t) => t.id === task.id);
  check(
    'aiSummary is persisted into decision_payload',
    Array.isArray(summarized?.aiSummary?.summary) && summarized.aiSummary.summary.length === 3,
    summarized?.aiSummary,
  );

  // --- 8. 4-way review: APPROVE advances + syncs the entity status --------
  const approved = await api(`/noroflow/tasks/${task.id}/review`, {
    method: 'POST',
    body: { decision: 'APPROVE', note: 'فاکتور و پیوست‌ها کنترل شد.' },
  });
  check('POST review decision=APPROVE', approved.ok, approved.body);
  check(
    'APPROVE advanced the instance to stage_2',
    approved.body.nextStageKey === 'stage_2' && approved.body.status === 'RUNNING',
    approved.body,
  );
  check(
    'APPROVE wrote the next target status onto the entity',
    approved.body.targetStatusValue === 'در انتظار کنترل مالی',
    approved.body.targetStatusValue,
  );
  check('APPROVE created the next task', Boolean(approved.body.nextTaskId), approved.body);

  const recordAfterApprove = await api(`/norodata/tables/${tableId}/records`);
  const entityRow = (recordAfterApprove.body.records ?? []).find((r) => r.id === recordId);
  check(
    'the NoroData record status column now equals the new stage target',
    entityRow?.data?.status === 'در انتظار کنترل مالی',
    entityRow?.data,
  );

  // --- 9. SEND_BACK reworks the same stage with a fresh task --------------
  const tasks2 = await api('/noroflow/tasks');
  const task2 = (tasks2.body ?? []).find(
    (t) => t.instanceId === spawned?.id && t.status === 'PENDING' && t.stageKey === 'stage_2',
  );
  check('second-stage task exists for the reviewer', Boolean(task2), tasks2.body);

  const sentBack = await api(`/noroflow/tasks/${task2.id}/review`, {
    method: 'POST',
    body: { decision: 'SEND_BACK', note: 'شبا تامین‌کننده اصلاح شود.' },
  });
  check('POST review decision=SEND_BACK', sentBack.ok, sentBack.body);
  check(
    'SEND_BACK re-opens the SAME stage',
    sentBack.body.nextStageKey === 'stage_2' && sentBack.body.status === 'RUNNING',
    sentBack.body,
  );

  const tasks3 = await api('/noroflow/tasks');
  const reworkTask = (tasks3.body ?? []).find(
    (t) =>
      t.instanceId === spawned?.id && t.status === 'PENDING' && t.stageKey === 'stage_2' && t.id !== task2.id,
  );
  check('SEND_BACK created a fresh rework task', Boolean(reworkTask), tasks3.body.filter((t) => t.stageKey === 'stage_2'));

  // --- 10. REJECT terminates + writes the rejected status -----------------
  const rejected = await api(`/noroflow/tasks/${reworkTask.id}/review`, {
    method: 'POST',
    body: { decision: 'REJECT', note: 'مغایرت غیرقابل رفع در سند.' },
  });
  check('POST review decision=REJECT', rejected.ok, rejected.body);
  check(
    'REJECT terminated the instance',
    rejected.body.status === 'REJECTED' && rejected.body.targetStatusValue === 'رد‌شده',
    rejected.body,
  );

  const recordAfterReject = await api(`/norodata/tables/${tableId}/records`);
  const rejectedRow = (recordAfterReject.body.records ?? []).find((r) => r.id === recordId);
  check(
    'REJECT wrote «ردشده» onto the entity status column',
    rejectedRow?.data?.status === 'رد‌شده',
    rejectedRow?.data,
  );

  // --- 11. Manual start endpoint ------------------------------------------
  const record2 = await api(`/norodata/tables/${tableId}/records`, {
    method: 'POST',
    body: { title: 'تنخواه جلسه هیئت مدیره', amount: 900000, status: 'پیش‌نویس' },
  });
  const manual = await api(`/noroflow/definitions/${definitionId}/start`, {
    method: 'POST',
    body: { recordId: record2.body.recordId },
  });
  check('POST /noroflow/definitions/:id/start (manual start)', manual.ok, manual.body);
  check('manual start returns an instance + first stage', Boolean(manual.body.instanceId), manual.body);

  // --- 12. AI-owned stage runs the Stage Agent on entry -------------------
  const aiDef = await api('/noroflow/definitions', {
    method: 'POST',
    body: {
      title: 'گردش‌کار ایزو CAPA',
      templateKey: 'iso_capa',
      linkedTableId: tableId,
      entityStatusField: 'status',
      entryStatusValue: 'عدم‌انطباق ثبت‌شده',
    },
  });
  check('POST definition from the ISO CAPA template', aiDef.ok, aiDef.body);

  const capaRecord = await api(`/norodata/tables/${tableId}/records`, {
    method: 'POST',
    body: { title: 'عدم‌انطباق انبار', amount: 0, status: 'عدم‌انطباق ثبت‌شده' },
  });
  check('ISO CAPA entry record created', capaRecord.ok, capaRecord.body);

  const capaTasks = await api('/noroflow/tasks');
  const capaTask = (capaTasks.body ?? []).find(
    (t) => t.recordId === capaRecord.body.recordId && t.stageKey === 'stage_1',
  );
  check('AI-owned first stage auto-spawned a task', Boolean(capaTask), capaTasks.body);
  check(
    'Stage Agent pre-populated aiSuggestedOutput',
    Boolean(capaTask?.aiSuggestedOutput?.summary),
    capaTask?.aiSuggestedOutput,
  );
  check(
    'AI-owned stage task is NEEDS_HUMAN_REVIEW',
    capaTask?.status === 'NEEDS_HUMAN_REVIEW',
    capaTask?.status,
  );
  check(
    'Stage Agent output carries a checklist + confidence',
    Array.isArray(capaTask?.aiSuggestedOutput?.checklist) &&
      typeof capaTask?.aiSuggestedOutput?.confidence === 'number',
    capaTask?.aiSuggestedOutput,
  );

  // --- 13. Human correction feeds ai_feedback_memory ----------------------
  const corrected = await api(`/noroflow/tasks/${capaTask.id}/review`, {
    method: 'POST',
    body: {
      decision: 'APPROVE',
      correctedOutput: { rootCause: 'نبود دستورکار انبارش', severity: 'متوسط' },
      extractedRule: 'هر عدم‌انطباق انبار باید دستورکار انبارش داشته باشد.',
    },
  });
  check('APPROVE on an AI task records the human correction', corrected.ok, corrected.body);

  // --- 14. `1x` AI flow generation ---------------------------------------
  const aiFlow = await api('/noroflow/ai/generate-flow', {
    method: 'POST',
    body: {
      prompt: 'گردش‌کار تایید تنخواه با کنترل مالی، تایید مدیر و تسویه نهایی',
      linkedTableId: tableId,
    },
  });
  check('POST /noroflow/ai/generate-flow (1x)', aiFlow.ok, aiFlow.body);
  check(
    'AI generation returns a multi-stage entity-aware workflow',
    Array.isArray(aiFlow.body.stages) && aiFlow.body.stages.length >= 2,
    aiFlow.body.stages,
  );
  check(
    'AI generation binds an entity status field',
    typeof aiFlow.body.entityStatusField === 'string' && aiFlow.body.entityStatusField.length > 0,
    aiFlow.body.entityStatusField,
  );
  check('AI generation is charged at 1x', aiFlow.body.creditMultiplier === 1, aiFlow.body);

  // --- 15. PATCH definition -------------------------------------------------
  const patchDef = await api(`/noroflow/definitions/${definitionId}`, {
    method: 'PATCH',
    body: { title: 'تنخواه و فاکتور (بازنگری‌شده)' },
  });
  check('PATCH /noroflow/definitions/:id', patchDef.ok, patchDef.body);

  // --- 16. SLA Radar reports health across instances ----------------------
  const radar = await api('/noroflow/instances');
  check('GET /noroflow/instances (SLA radar)', radar.ok && Array.isArray(radar.body), radar.body);
  check(
    'radar rows expose SLA status + health percent',
    radar.body.every((i) => typeof i.slaStatus === 'string' && typeof i.elapsedPercent === 'number'),
    radar.body.slice(0, 2),
  );
  check(
    'radar rows expose the stage stepper + history',
    radar.body.every((i) => Array.isArray(i.stageProgress) && Array.isArray(i.history)),
    radar.body.slice(0, 2),
  );
  check(
    'radar tracks both RUNNING and closed instances',
    radar.body.some((i) => i.status === 'RUNNING') && radar.body.some((i) => i.status !== 'RUNNING'),
    radar.body.map((i) => i.status),
  );

  // --- 17. Legacy `approved: boolean` contract still works ----------------
  const manualTasks = await api('/noroflow/tasks');
  const legacyTask = (manualTasks.body ?? []).find(
    (t) => t.instanceId === manual.body.instanceId && t.status === 'PENDING',
  );
  if (legacyTask) {
    const legacy = await api(`/noroflow/tasks/${legacyTask.id}/review`, {
      method: 'POST',
      body: { approved: true },
    });
    check('legacy { approved: true } review contract still works', legacy.ok, legacy.body);
  } else {
    check('legacy { approved: true } review contract still works', false, 'no pending manual task');
  }

  // --- 18. No duplicate instance per record (double-spawn guard) ----------
  const finalRadar = await api('/noroflow/instances');
  check(
    'no duplicate instance was spawned for the same record',
    (finalRadar.body ?? []).filter((i) => i.recordId === recordId).length === 1,
    (finalRadar.body ?? []).filter((i) => i.recordId === recordId).length,
  );

  // --- Summary -------------------------------------------------------------
  console.log(`\n${passes.length} passed, ${failures.length} failed`);
  if (failures.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exit(1);
});
