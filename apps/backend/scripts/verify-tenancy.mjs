#!/usr/bin/env node
/**
 * End-to-end verification of Vertical Slice 5 — Two-Tier Hierarchy.
 *
 * Exercises the full flow against a live backend:
 *   register -> hierarchy -> create organization -> create child workspace ->
 *   switch workspace -> edit name/slug/branding -> add human member.
 *
 * Usage: BACKEND_URL=http://127.0.0.1:4100 node apps/backend/scripts/verify-tenancy.mjs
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
  const email = `tenancy-${stamp}@example.com`;
  const password = 'Passw0rd123';

  // 1. Register — provisions a root tenant (Tier 1 organization).
  const reg = await call('POST', '/auth/register', { email, password, fullName: 'Tenancy Owner' }, false);
  expect(reg.status === 201 && reg.body.accessToken, 'register', reg);
  token = reg.body.accessToken;
  const rootTenantId = reg.body.user.tenantId;

  // 2. Hierarchy — the fresh root tenant appears as a Tier 1 organization.
  const h1 = await call('GET', '/core/hierarchy');
  expect(h1.status === 200 && Array.isArray(h1.body.organizations), 'hierarchy 200', h1);
  const rootOrg = h1.body.organizations.find((o) => o.id === rootTenantId);
  expect(Boolean(rootOrg), 'root tenant is a Tier 1 organization', h1.body);
  expect(rootOrg.parentTenantId === null, 'organization has parent_tenant_id = null', rootOrg);
  expect(rootOrg.isActive === true && h1.body.activeWorkspaceId === rootTenantId, 'active tenant marked', h1.body);

  // 3. Starter wallet row was provisioned at register.
  const wallet1 = await call('GET', '/ai/credits/wallet');
  expect(
    wallet1.status === 200 && wallet1.body.wallet.balance === 500 && wallet1.body.wallet.starterCredits === 500,
    'starter credits provisioned at register',
    wallet1.body,
  );

  // 4. Create a second top-level Business (multi-org per user).
  const orgSlug = `biz-${stamp}`;
  const org = await call('POST', '/core/organizations', {
    name: 'کسب‌وکار آزمایشی',
    slug: orgSlug,
    brandingTokens: { primaryLight: '#0b57d0', primaryDark: '#3b82f6', bio: 'تست دو سطحی' },
    switchSession: true,
  });
  expect(org.status === 201 && org.body.organization.slug === orgSlug, 'create organization', org);
  const orgId = org.body.organization.id;
  expect(org.body.organization.parentTenantId === null, 'new organization is a root tenant', org.body);
  expect(org.body.switched === true, 'create organization reports switch intent', org.body);

  // 4b. Duplicate slug is rejected with 409.
  const dup = await call('POST', '/core/organizations', { name: 'تکراری', slug: orgSlug });
  expect(dup.status === 409, 'duplicate slug rejected (409)', dup);

  // 5. Create a child workspace under that Business.
  const ws = await call('POST', `/core/organizations/${orgId}/workspaces`, {
    name: 'مالی و حسابداری',
    slug: 'finance',
    switchSession: true,
  });
  expect(ws.status === 201, 'create child workspace', ws);
  expect(ws.body.workspace.parentTenantId === orgId, 'workspace parent_tenant_id = org id', ws.body);
  expect(ws.body.workspace.slug === `${orgSlug}-finance`, 'child slug auto-prefixed with org slug', ws.body);
  expect(
    ws.body.workspace.brandingTokens?.bio === 'تست دو سطحی',
    'workspace inherits parent branding tokens',
    ws.body,
  );
  const wsId = ws.body.workspace.id;

  // 5b. A second workspace with the same short slug does NOT collide globally.
  const org2 = await call('POST', '/core/organizations', { name: 'کسب‌وکار دوم', slug: `biz2-${stamp}` });
  const ws2 = await call('POST', `/core/organizations/${org2.body.organization.id}/workspaces`, {
    name: 'مالی دوم',
    slug: 'finance',
  });
  expect(
    ws2.status === 201 && ws2.body.workspace.slug !== ws.body.workspace.slug,
    'same short slug in another business never collides',
    ws2,
  );

  // 6. Hierarchy now nests the workspace under its business.
  const h2 = await call('GET', '/core/hierarchy');
  const parent = h2.body.organizations.find((o) => o.id === orgId);
  expect(Boolean(parent), 'created organization visible in hierarchy', h2.body);
  expect(parent.workspaces.some((w) => w.id === wsId), 'child workspace nested under organization', parent);

  // 7. Switch the session to the child workspace (fresh cookie + token).
  const sw = await call('POST', '/auth/switch-workspace', { tenantId: wsId });
  expect(sw.status === 200 && sw.body.user.tenantId === wsId, 'switch to child workspace', sw);
  expect(sw.body.user.tenantSlug === `${orgSlug}-finance`, 'switched session carries workspace slug', sw.body);
  expect(Boolean(sw.body.accessToken) && sw.body.accessToken !== token, 'fresh session token issued', {
    issued: Boolean(sw.body.accessToken),
  });
  token = sw.body.accessToken;

  const meWs = await call('GET', '/auth/me');
  expect(meWs.status === 200 && meWs.body.tenantId === wsId, '/auth/me reflects switched tenant', meWs);

  // 8. Edit the ACTIVE workspace (name + custom slug + branding).
  const newSlug = `finance-custom-${stamp}`;
  const patchWs = await call('PATCH', '/core/workspaces/current', {
    name: 'مالی و حسابداری (ویرایش‌شده)',
    slug: newSlug,
    brandingTokens: { primaryLight: '#0f766e', bio: 'توضیح ویرایش‌شده' },
  });
  expect(
    patchWs.status === 200 && patchWs.body.slug === newSlug && patchWs.body.name.includes('ویرایش‌شده'),
    'edit active workspace name + custom slug',
    patchWs,
  );
  expect(
    patchWs.body.brandingTokens?.bio === 'توضیح ویرایش‌شده' &&
      patchWs.body.brandingTokens?.primaryDark === '#3b82f6',
    'branding tokens merged (inherited keys preserved)',
    patchWs.body,
  );

  // 8b. An invalid branding color is rejected.
  const badBrand = await call('PATCH', '/core/workspaces/current', { brandingTokens: { primaryLight: 'blue' } });
  expect(badBrand.status === 400, 'invalid branding color rejected (400)', badBrand);

  // 8c. A slug already used by another tenant is rejected.
  const takenSlug = await call('PATCH', '/core/workspaces/current', { slug: orgSlug });
  expect(takenSlug.status === 409, 'globally taken slug rejected (409)', takenSlug);

  // 9. Switch back to the Business and edit the ORGANIZATION row itself.
  const swBack = await call('POST', '/auth/switch-workspace', { tenantId: orgId });
  expect(swBack.status === 200 && swBack.body.user.tenantId === orgId, 'switch back to organization', swBack);
  token = swBack.body.accessToken;

  const patchOrg = await call('PATCH', '/core/workspaces/current', {
    name: 'کسب‌وکار آزمایشی (ویرایش‌شده)',
    brandingTokens: { radius: '16px' },
  });
  expect(
    patchOrg.status === 200 && patchOrg.body.id === orgId && patchOrg.body.brandingTokens?.radius === '16px',
    'edit active organization branding',
    patchOrg,
  );

  // 10. Add a human member to the organization.
  const memberEmail = `member-${stamp}@example.com`;
  const member = await call('POST', '/core/members', {
    email: memberEmail,
    fullName: 'عضو آزمایشی',
    roleName: 'ADMIN',
    aiTierAccess: 'SPECIFIED_AGENTS',
    monthlyCreditLimit: 750,
  });
  expect(member.status === 201 && member.body.createdUser === true, 'add new human member', member);
  expect(
    member.body.member.roleName === 'ADMIN' &&
      member.body.member.aiTierAccess === 'SPECIFIED_AGENTS' &&
      member.body.member.monthlyCreditLimit === 750,
    'member created with role + credit RBAC',
    member.body,
  );
  expect(!('passwordHash' in member.body.member), 'no password hash leaked in response', member.body);

  // 10b. Adding the same member twice is rejected.
  const dupMember = await call('POST', '/core/members', {
    email: memberEmail,
    roleName: 'MEMBER',
    aiTierAccess: 'NONE',
    monthlyCreditLimit: 10,
  });
  expect(dupMember.status === 409, 'duplicate member rejected (409)', dupMember);

  // 11. Members list reflects the new member and the OWNER.
  const members = await call('GET', '/core/members');
  expect(members.status === 200 && members.body.length === 2, 'members list has owner + new member', members.body);
  const listed = members.body.find((m) => m.email === memberEmail);
  expect(Boolean(listed), 'new member listed with email', members.body);
  expect(
    members.body.some((m) => m.roleName === 'OWNER' && m.email === email),
    'OWNER membership listed',
    members.body,
  );

  // 12. Switching to a tenant the user does not belong to is denied.
  const denied = await call('POST', '/auth/switch-workspace', {
    tenantId: '00000000-0000-0000-0000-0000000000ff',
  });
  expect(denied.status === 401, 'unknown/foreign tenant switch denied (401)', denied);

  // 13. Unauthenticated requests to the new endpoints are rejected.
  const anon = await fetch(`${base}/core/hierarchy`);
  expect(anon.status === 401, 'hierarchy requires auth (401)', { status: anon.status });

  console.log('\ntenancy verification passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
