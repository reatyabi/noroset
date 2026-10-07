#!/usr/bin/env node
/**
 * End-to-end verification of Vertical Slice 8 — Organizational Positions.
 *
 * A "position" is a real `tenant_memberships` row that may be EMPTY (a ghost
 * seat bound to a placeholder `platform_users` identity). This script proves
 * the full lifecycle with zero schema drift:
 *
 *   register -> create ghost position -> list (ghost) -> invite ->
 *   assign to a real user (FILLED) -> soft-delete (REVOKED).
 *
 * It also asserts the ghost seat carries a `tenant_memberships.id` that a
 * `noroflow_tasks` row could reference at any point in the lifecycle.
 *
 * Usage: BACKEND_URL=http://127.0.0.1:4100 node apps/backend/scripts/verify-positions.mjs
 */
const base = (process.env.BACKEND_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');

let token = '';
const cookieJar = new Map();

function fail(label, ...args) {
  console.error(`FAIL ${label}`, ...args);
  process.exit(1);
}

function cookieHeader() {
  return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function call(method, path, body, useToken = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (useToken && token) headers.Authorization = `Bearer ${token}`;
  const cookie = cookieHeader();
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  for (const raw of res.headers.getSetCookie?.() ?? []) {
    const [pair] = raw.split(';');
    const idx = pair.indexOf('=');
    cookieJar.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
  }

  const payload = await res.json().catch(() => ({}));
  return { status: res.status, body: payload };
}

function expect(condition, label, detail) {
  if (!condition) fail(label, JSON.stringify(detail));
  console.log(`OK ${label}`);
}

async function main() {
  const stamp = Date.now();
  const ownerEmail = `positions-${stamp}@example.com`;
  const memberEmail = `positions-member-${stamp}@example.com`;
  const password = 'Passw0rd123';

  // 1. Register — provisions the root tenant + OWNER membership.
  const reg = await call('POST', '/auth/register', { email: ownerEmail, password, fullName: 'Positions Owner' }, false);
  expect(reg.status === 201 && reg.body.accessToken, 'register', reg);
  token = reg.body.accessToken;

  // 2. Create a ghost position — no human identity is attached yet.
  const created = await call('POST', '/core/positions', {
    title: 'مدیر مالی',
    roleName: 'ADMIN',
    monthlyCreditLimit: 300,
  });
  expect(created.status === 201 && created.body.id, 'create ghost position', created);
  const position = created.body;
  expect(position.isGhost === true, 'new position starts as a ghost seat', position);
  expect(position.inviteStatus === 'OPEN', 'new ghost seat is OPEN', position);
  expect(!position.holderEmail, 'ghost seat exposes no holder email', position);
  expect(typeof position.inviteToken === 'string' && position.inviteToken.length > 0, 'ghost seat carries an invite token', position);

  // 3. List — the ghost seat is part of the unified roster and keeps its id.
  const listed = await call('GET', '/core/positions');
  expect(listed.status === 200 && Array.isArray(listed.body), 'list positions', listed);
  const foundGhost = listed.body.find((p) => p.id === position.id);
  expect(Boolean(foundGhost) && foundGhost.isGhost === true, 'ghost seat listed', listed.body);

  // 4. Invite — the membership row id is PRESERVED (workflow-safe).
  const invited = await call('POST', `/core/positions/${position.id}/invite`, {
    email: memberEmail,
    fullName: 'Member Pending',
  });
  expect(invited.status === 201, 'invite to position', invited);
  expect(invited.body.id === position.id, 'invite preserves the membership id (noroflow_tasks stay valid)', invited.body);
  expect(invited.body.inviteStatus === 'INVITED', 'invited seat reports INVITED', invited.body);
  expect(invited.body.inviteEmail === memberEmail, 'invite email recorded', invited.body);
  expect(invited.body.isGhost === true, 'invited seat remains a ghost until acceptance', invited.body);

  // 5. Assign — binds the seat to a real identity, still the same row id.
  const assigned = await call('POST', `/core/positions/${position.id}/assign`, {
    email: memberEmail,
    fullName: 'Assigned Member',
  });
  expect(assigned.status === 201, 'assign position', assigned);
  expect(assigned.body.id === position.id, 'assign preserves the membership id', assigned.body);
  expect(assigned.body.isGhost === false, 'assigned seat is no longer a ghost', assigned.body);
  expect(assigned.body.inviteStatus === 'FILLED', 'assigned seat reports FILLED', assigned.body);
  expect(assigned.body.holderEmail === memberEmail, 'assigned seat exposes the holder email', assigned.body);

  // 6. Soft delete — `status = 'REVOKED'`, the row survives for audit/SLA.
  const revoked = await call('DELETE', `/core/positions/${position.id}`);
  expect(revoked.status === 200, 'revoke position', revoked);
  expect(revoked.body.id === position.id, 'revoke keeps the row (soft delete)', revoked.body);
  expect(revoked.body.membershipStatus === 'REVOKED', 'revoked seat reports REVOKED', revoked.body);

  const afterRevoke = await call('GET', '/core/positions');
  const stillListed = afterRevoke.body.find((p) => p.id === position.id);
  expect(Boolean(stillListed) && stillListed.membershipStatus === 'REVOKED', 'revoked seat still listed (audit trail)', afterRevoke.body);

  console.log('\nALL POSITION CHECKS PASSED');
}

main().catch((err) => fail('unhandled', err));
