#!/usr/bin/env node
/**
 * Provision (upsert) a local/dev super-admin account against the *live*
 * 4-zone Drizzle schema used by the running NestJS backend:
 *
 *   platform_users (Zone 1)  ->  tenants (Zone 1)  ->  tenant_memberships (Zone 2)
 *
 * `AuthService.login` authenticates against `platform_users` and then requires
 * a `HUMAN` row in `tenant_memberships` (+ its `tenants` row), so all three
 * rows must exist for the credentials to actually work.
 *
 * Usage:
 *   DATABASE_URL=postgresql://... node ./scripts/seed-dev-super-admin.mjs  (dev-only)
 *
 * Defaults (override with env):
 *   DEV_SUPER_ADMIN_EMAIL=admin@noroset.dev
 *   DEV_SUPER_ADMIN_PASSWORD=DevAdmin1234
 *   DEV_SUPER_ADMIN_TENANT_SLUG=noroset-hq
 *   DEV_SUPER_ADMIN_TENANT_NAME=نوروست
 */
import { randomBytes, randomUUID, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';

const scrypt = promisify(scryptCallback);

const EMAIL = (process.env.DEV_SUPER_ADMIN_EMAIL || 'admin@noroset.dev').trim().toLowerCase();
const PASSWORD = process.env.DEV_SUPER_ADMIN_PASSWORD || 'DevAdmin1234';
const FIRST_NAME = 'سوپر';
const LAST_NAME = 'ادمین';
const FULL_NAME = `${FIRST_NAME} ${LAST_NAME}`;
const TENANT_SLUG = (process.env.DEV_SUPER_ADMIN_TENANT_SLUG || 'noroset-hq').trim().toLowerCase();
const TENANT_NAME = process.env.DEV_SUPER_ADMIN_TENANT_NAME || 'نوروست';
const ROLE_NAME = 'SUPER_ADMIN';
const ACTIVE_MODULES = ['NOROFORM', 'NORODATA', 'NOROFLOW', 'NOROREPORT'];
const SHADOW_MODULES = ['NOROLINK'];

/** Platform-governance ceiling: full scopes, RESTRICTED clearance. */
const SUPER_ADMIN_PERMISSIONS = {
  scopes: ['*'],
  modules: {},
  data_sensitivity_clearance: 'RESTRICTED',
};

function assertPassword(password) {
  if (password.length < 10 || password.length > 128) {
    throw new Error('DEV_SUPER_ADMIN_PASSWORD must be 10–128 characters');
  }
  if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/\d/.test(password)) {
    throw new Error('DEV_SUPER_ADMIN_PASSWORD must include a letter and a number');
  }
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = /** @type {Buffer} */ (await scrypt(password, salt, 64));
  return `scrypt:${salt}:${key.toString('hex')}`;
}

async function main() {
  assertPassword(PASSWORD);
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const passwordHash = await hashPassword(PASSWORD);
    await client.query('begin');

    // Zone 1 — global human identity (`platform_users.email` is unique).
    const { rows: userRows } = await client.query(
      `insert into platform_users (email, password_hash, full_name, is_active)
       values ($1, $2, $3, true)
       on conflict (email) do update set
         password_hash = excluded.password_hash,
         full_name = excluded.full_name,
         is_active = true
       returning id, email, full_name, is_active`,
      [EMAIL, passwordHash, FULL_NAME],
    );
    const user = userRows[0];

    // Zone 1 — isolation root (the account's 1:1 workspace).
    const { rows: tenantRows } = await client.query(
      `insert into tenants (name, slug, active_modules, shadow_modules, status)
       values ($1, $2, $3::jsonb, $4::jsonb, 'ACTIVE')
       on conflict (slug) do update set name = excluded.name
       returning id, slug, status`,
      [TENANT_NAME, TENANT_SLUG, JSON.stringify(ACTIVE_MODULES), JSON.stringify(SHADOW_MODULES)],
    );
    const tenant = tenantRows[0];

    // Zone 2 — unified principal. RLS is FORCEd on this table, so scope the
    // session to the tenant (harmless for the superuser dev role, required for
    // least-privilege roles).
    await client.query(`select set_config('app.current_tenant', $1, false)`, [tenant.id]);

    const existing = await client.query(
      `select id from tenant_memberships
        where tenant_id = $1 and user_id = $2 and member_type = 'HUMAN'
        limit 1`,
      [tenant.id, user.id],
    );

    let membershipId;
    if (existing.rows.length > 0) {
      membershipId = existing.rows[0].id;
      await client.query(
        `update tenant_memberships
            set display_name = $2, role_name = $3, permissions = $4::jsonb, status = 'ACTIVE'
          where id = $1`,
        [membershipId, FULL_NAME, ROLE_NAME, JSON.stringify(SUPER_ADMIN_PERMISSIONS)],
      );
    } else {
      membershipId = randomUUID();
      await client.query(
        `insert into tenant_memberships
           (id, tenant_id, member_type, user_id, display_name, role_name, permissions, status)
         values ($1, $2, 'HUMAN', $3, $4, $5, $6::jsonb, 'ACTIVE')`,
        [membershipId, tenant.id, user.id, FULL_NAME, ROLE_NAME, JSON.stringify(SUPER_ADMIN_PERMISSIONS)],
      );
    }

    await client.query('commit');

    console.log('Dev super_admin ready');
    console.log(`user_id: ${user.id}`);
    console.log(`email: ${user.email}`);
    console.log(`password: ${PASSWORD}`);
    console.log(`role_name: ${ROLE_NAME}`);
    console.log(`tenant_id: ${tenant.id}`);
    console.log(`tenant_slug: ${tenant.slug}`);
    console.log(`membership_id: ${membershipId}`);
    console.log(`status: ${tenant.status} / active`);
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
