/**
 * Verification script for Vertical Slice 15 — "Real-Time Engine & Live
 * Notifications".
 *
 * Exercises the pure message contracts (envelope mapping, ring-buffer append /
 * dedupe / cap, read-marking and SSE frame formatting) offline — no DB, no
 * network:
 *
 *   npm run build -w noroset-backend   # emits dist/ first
 *   node ./scripts/verify-slice-15.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const {
  NOTIFICATION_CHANNEL,
  MAX_NOTIFICATIONS,
  buildNotificationEnvelope,
  appendNotification,
  markNotificationsRead,
  readNotificationList,
  formatSseEvent,
} = require("../dist/modules/realtime/realtime-messages.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const TENANT = "11111111-1111-1111-1111-111111111111";
const MEMBER = "22222222-2222-2222-2222-222222222222";
const ctx = { tenantId: TENANT, actorMembershipId: MEMBER };
const evt = (type, payload) => ({ type, ctx, payload });

// ---------------------------------------------------------------------------
console.log("Envelope mapping (domain event → realtime notification)");
// ---------------------------------------------------------------------------
check("channel + cap constants are fixed", () => {
  assert.equal(NOTIFICATION_CHANNEL, "realtime_events");
  assert.equal(MAX_NOTIFICATIONS, 20);
});

check("form.submitted → NOROFORM with submission id", () => {
  const n = buildNotificationEnvelope(evt("form.submitted", { submissionId: "s1", schemaId: "x", linkedTableId: null, linkedFlowId: null, submissionPayload: {}, captureChannel: "WEB", submittedByMembershipId: null }));
  assert.equal(n.module, "NOROFORM");
  assert.equal(n.entityId, "s1");
  assert.equal(n.id, "sub:s1");
  assert.equal(n.tenantId, TENANT);
});

check("record.mutated id is version-scoped (distinct versions stay distinct)", () => {
  const a = buildNotificationEnvelope(evt("record.mutated", { recordId: "r1", tableId: "t1", sourceSubmissionId: null, version: 3 }));
  const b = buildNotificationEnvelope(evt("record.mutated", { recordId: "r1", tableId: "t1", sourceSubmissionId: null, version: 4 }));
  assert.equal(a.id, "rec:r1:v3");
  assert.equal(b.id, "rec:r1:v4");
  assert.notEqual(a.id, b.id);
});

check("flow.stage_entered carries stage title and instance+stage id", () => {
  const n = buildNotificationEnvelope(evt("flow.stage_entered", { instanceId: "i1", definitionId: "", recordId: null, tableId: null, stageKey: "review", stageTitle: "بازبینی", targetStatusValue: null, assigneeMembershipId: MEMBER, assigneeType: "ROLE" }));
  assert.equal(n.module, "NOROFLOW");
  assert.equal(n.id, "flow:i1:review");
  assert.ok(n.message.includes("بازبینی"));
});

check("flow.stage_entered to a ROLE/MEMBER is a targeted (offline-safe) alert", () => {
  const role = buildNotificationEnvelope(evt("flow.stage_entered", { instanceId: "i2", definitionId: "", recordId: null, tableId: null, stageKey: "review", stageTitle: "بازبینی", targetStatusValue: null, assigneeMembershipId: MEMBER, assigneeType: "ROLE" }));
  assert.equal(role.targetMembershipId, MEMBER);

  const member = buildNotificationEnvelope(evt("flow.stage_entered", { instanceId: "i3", definitionId: "", recordId: null, tableId: null, stageKey: "review", stageTitle: "بازبینی", targetStatusValue: null, assigneeMembershipId: MEMBER, assigneeType: "MEMBER" }));
  assert.equal(member.targetMembershipId, MEMBER);
});

check("flow.stage_entered to an AI_AGENT / EXTERNAL_API stays ambient (no target)", () => {
  const ai = buildNotificationEnvelope(evt("flow.stage_entered", { instanceId: "i4", definitionId: "", recordId: null, tableId: null, stageKey: "review", stageTitle: "بازبینی", targetStatusValue: null, assigneeMembershipId: MEMBER, assigneeType: "AI_AGENT" }));
  assert.equal(ai.targetMembershipId, null);

  const ext = buildNotificationEnvelope(evt("flow.stage_entered", { instanceId: "i5", definitionId: "", recordId: null, tableId: null, stageKey: "review", stageTitle: "بازبینی", targetStatusValue: null, assigneeMembershipId: MEMBER, assigneeType: "EXTERNAL_API" }));
  assert.equal(ext.targetMembershipId, null);
});

check("goal.kpi_drifted → NOROREPORT with goal+status id", () => {
  const n = buildNotificationEnvelope(evt("goal.kpi_drifted", { goalId: "g1", driftStatus: "OFF_TRACK", currentValue: "1", targetValue: "5", bottleneckModule: "NOROFLOW", bottleneckEntityId: "e1" }));
  assert.equal(n.module, "NOROREPORT");
  assert.equal(n.id, "goal:g1:OFF_TRACK");
});

check("unknown event type returns null", () => {
  assert.equal(buildNotificationEnvelope(evt("bogus.event", {})), null);
});

// ---------------------------------------------------------------------------
console.log("Ring-buffer append (dedupe + cap)");
// ---------------------------------------------------------------------------
check("append dedupes by id (idempotent across duplicate deliveries)", () => {
  const n = { id: "x", type: "record.mutated", tenantId: TENANT, module: "NORODATA", entityId: "r", title: "t", message: "m", ts: "now" };
  const once = appendNotification([], n);
  const twice = appendNotification(once, n);
  assert.equal(once.length, 1);
  assert.equal(twice.length, 1);
});

check("append prepends newest-first", () => {
  const list = [{ id: "a" }, { id: "b" }];
  const next = appendNotification(list, { id: "c" });
  assert.deepEqual(next.map((n) => n.id), ["c", "a", "b"]);
});

check("append caps the ring-buffer at MAX_NOTIFICATIONS", () => {
  let list = [];
  for (let i = 0; i < 25; i += 1) list = appendNotification(list, { id: `n${i}` });
  assert.equal(list.length, MAX_NOTIFICATIONS);
  assert.equal(list[0].id, "n24");
  assert.equal(list[list.length - 1].id, "n5");
});

// ---------------------------------------------------------------------------
console.log("Read-marking + list coercion");
// ---------------------------------------------------------------------------
check("markRead with no ids marks everything read", () => {
  const out = markNotificationsRead([{ id: "a" }, { id: "b" }]);
  assert.ok(out.every((n) => n.read === true));
});

check("markRead with ids marks only those", () => {
  const out = markNotificationsRead([{ id: "a" }, { id: "b" }], ["a"]);
  assert.equal(out[0].read, true);
  assert.equal(out[1].read, undefined);
});

check("readNotificationList coerces non-arrays to []", () => {
  assert.deepEqual(readNotificationList(undefined), []);
  assert.deepEqual(readNotificationList({}), []);
  assert.deepEqual(readNotificationList("junk"), []);
});

check("readNotificationList drops entries without an id", () => {
  assert.equal(readNotificationList([{ id: "ok" }, { nope: true }, 42, null]).length, 1);
});

// ---------------------------------------------------------------------------
console.log("SSE frame formatting");
// ---------------------------------------------------------------------------
check("formatSseEvent emits a `data:` frame terminated by blank line", () => {
  const frame = formatSseEvent({ type: "connected", tenantId: TENANT });
  assert.ok(frame.startsWith("data: "));
  assert.ok(frame.endsWith("\n\n"));
  assert.equal(JSON.parse(frame.slice("data: ".length, -2)).tenantId, TENANT);
});

console.log(`\nSlice 15 verification passed: ${passed} checks.`);
