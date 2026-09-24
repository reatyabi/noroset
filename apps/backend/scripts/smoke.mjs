#!/usr/bin/env node
/**
 * Smoke checks against a running backend.
 * Usage: BACKEND_URL=http://127.0.0.1:4100 node apps/backend/scripts/smoke.mjs
 */
const base = (process.env.BACKEND_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');

async function main() {
  const healthRes = await fetch(`${base}/health`);
  const health = await healthRes.json().catch(() => ({}));
  if (!healthRes.ok || health.status !== 'ok' || health.db !== 'up') {
    console.error('FAIL health', healthRes.status, health);
    process.exit(1);
  }
  console.log('OK health', health);

  const bad = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unexpected: true }),
  });
  const badBody = await bad.json().catch(() => ({}));
  if (bad.status !== 400) {
    console.error('FAIL dto reject expected 400, got', bad.status, badBody);
    process.exit(1);
  }
  console.log('OK dto reject', bad.status);

  const unauth = await fetch(`${base}/auth/me`);
  if (unauth.status !== 401) {
    console.error('FAIL /auth/me expected 401, got', unauth.status);
    process.exit(1);
  }
  console.log('OK auth guard', unauth.status);

  const email = `smoke-${Date.now()}@example.com`;
  const register = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Passw0rd123' }),
  });
  const registerBody = await register.json().catch(() => ({}));
  if (!register.ok || !registerBody.accessToken) {
    console.error('FAIL register', register.status, registerBody);
    process.exit(1);
  }
  console.log('OK register', register.status);

  const me = await fetch(`${base}/auth/me`, {
    headers: { Authorization: `Bearer ${registerBody.accessToken}` },
  });
  if (!me.ok) {
    console.error('FAIL /auth/me with token', me.status);
    process.exit(1);
  }
  console.log('OK /auth/me with token', me.status);

  const business = await fetch(`${base}/businesses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${registerBody.accessToken}` },
    body: JSON.stringify({ name: 'Smoke Test Co', slug: `smoke-${Date.now()}` }),
  });
  const businessBody = await business.json().catch(() => ({}));
  if (!business.ok || !businessBody.businessId) {
    console.error('FAIL create business', business.status, businessBody);
    process.exit(1);
  }
  console.log('OK create business', business.status);

  console.log('smoke passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
