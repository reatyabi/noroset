#!/usr/bin/env node
/**
 * Smoke checks against a running backend (Vertical Slice 1 — Global Auth).
 * Usage: BACKEND_URL=http://127.0.0.1:4100 node apps/backend/scripts/smoke.mjs
 */
const base = (process.env.BACKEND_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');

function fail(label, ...args) {
  console.error(`FAIL ${label}`, ...args);
  process.exit(1);
}

async function main() {
  // 1. health
  const healthRes = await fetch(`${base}/health`);
  const health = await healthRes.json().catch(() => ({}));
  if (!healthRes.ok || health.status !== 'ok' || health.db !== 'up') {
    fail('health', healthRes.status, health);
  }
  console.log('OK health', health.status);

  // 2. DTO validation rejects a malformed login body with 400.
  const bad = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unexpected: true }),
  });
  if (bad.status !== 400) fail('dto reject', 'expected 400, got', bad.status);
  console.log('OK dto reject', bad.status);

  // 3. Unauthenticated /auth/me → 401 (guard).
  const unauth = await fetch(`${base}/auth/me`);
  if (unauth.status !== 401) fail('auth guard', 'expected 401, got', unauth.status);
  console.log('OK auth guard', unauth.status);

  // 4. Register → 1:1 tenant + membership auto-provisioned, cookie + token issued.
  const email = `smoke-${Date.now()}@example.com`;
  const password = 'Passw0rd123';
  const fullName = 'Smoke Test Owner';
  const register = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, fullName }),
  });
  const registerBody = await register.json().catch(() => ({}));
  if (!register.ok || !registerBody.accessToken || !registerBody.user) {
    fail('register', register.status, registerBody);
  }
  if (!registerBody.user.tenantId || !registerBody.user.membershipId || registerBody.user.roleName !== 'OWNER') {
    fail('register provisioning', 'missing tenant/membership context', registerBody.user);
  }
  const setCookie = register.headers.get('set-cookie') ?? '';
  if (!setCookie.includes('noroset_session=')) {
    fail('register cookie', 'expected noroset_session cookie, got', setCookie);
  }
  console.log('OK register', register.status, 'slug=', registerBody.user.tenantSlug);

  // 5. /auth/me with the Bearer token returns the session context.
  const me = await fetch(`${base}/auth/me`, {
    headers: { Authorization: `Bearer ${registerBody.accessToken}` },
  });
  const meBody = await me.json().catch(() => ({}));
  if (!me.ok || meBody.email !== email || meBody.membershipId !== registerBody.user.membershipId) {
    fail('/auth/me with token', me.status, meBody);
  }
  console.log('OK /auth/me with token', me.status);

  // 6. Login round-trip issues a fresh token.
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: email, password }),
  });
  const loginBody = await login.json().catch(() => ({}));
  if (!login.ok || !loginBody.accessToken) fail('login', login.status, loginBody);
  console.log('OK login', login.status);

  // 7. Logout clears the session.
  const logout = await fetch(`${base}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (!logout.ok) fail('logout', logout.status);
  console.log('OK logout', logout.status);

  console.log('smoke passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
