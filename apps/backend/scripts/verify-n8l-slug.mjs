#!/usr/bin/env node
/**
 * Verifies that editing a tenant slug/branding via `PATCH /core/workspaces/current`
 * propagates to the ZERO-AUTH `n8l` public link-box (`GET /public/n8l/:slug`),
 * with no data migration and no authentication on the public read path.
 */
const base = (process.env.BACKEND_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');

function fail(label, ...args) {
  console.error(`FAIL ${label}`, ...args);
  process.exit(1);
}

async function main() {
  const stamp = Date.now();
  const email = `n8l-${stamp}@example.com`;

  const reg = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Passw0rd123', fullName: 'N8L Owner' }),
  });
  const rb = await reg.json();
  if (!reg.ok) fail('register', reg.status, rb);
  const token = rb.accessToken;
  const previousSlug = rb.user.tenantSlug;

  const slug = `tenantslug-${stamp}`;
  const bioText = 'معرفی کوتاه سازمان';
  const patch = await fetch(`${base}/core/workspaces/current`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ slug, brandingTokens: { primaryLight: '#0f766e', bio: bioText } }),
  });
  const pb = await patch.json();
  if (!patch.ok) fail('patch slug', patch.status, pb);
  console.log('OK slug edited ->', pb.slug);

  // The public surface is resolved purely by slug — no session, no cookie.
  const pub = await fetch(`${base}/public/n8l/${slug}`);
  const pubBody = await pub.json();
  if (!pub.ok) fail('public n8l', pub.status, pubBody);
  if (pubBody.slug !== slug) fail('n8l slug mismatch', pubBody.slug);
  if (pubBody.brandingTokens?.bio !== bioText) fail('n8l branding not propagated', pubBody.brandingTokens);
  console.log('OK zero-auth n8l resolves edited slug + branding');

  // The pre-edit slug must no longer resolve.
  const stale = await fetch(`${base}/public/n8l/${previousSlug}`);
  if (stale.status !== 404) fail('stale slug should 404', stale.status);
  console.log('OK previous slug no longer resolves (404)');

  console.log('\nn8l slug/branding verification passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
