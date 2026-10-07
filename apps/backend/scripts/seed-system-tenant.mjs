#!/usr/bin/env node
/**
 * Provisions the reserved SYSTEM TENANT (`sys_noroset`) and its SuperAdmin
 * account — the global storage layer for "NoroSet OS" (Vertical Slice 10).
 *
 * Creates (idempotently) inside the frozen 27-table schema:
 *   tenants(slug=sys_noroset) → platform_users → tenant_memberships(role=SUPER_ADMIN)
 *   → ai_tenant_settings (BYOK / AI wallet row).
 *
 * Usage:
 *   DATABASE_URL=postgresql://... node ./scripts/seed-system-tenant.mjs
 *
 * Env overrides:
 *   SYS_ADMIN_EMAIL=admin@noroset.dev
 *   SYS_ADMIN_PASSWORD=DevAdmin1234
 */
import { randomBytes, randomUUID, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';

const scrypt = promisify(scryptCallback);

const EMAIL = (process.env.SYS_ADMIN_EMAIL || 'admin@noroset.dev').trim().toLowerCase();
const PASSWORD = process.env.SYS_ADMIN_PASSWORD || 'DevAdmin1234';
const FULL_NAME = 'مدیر ارشد پلتفرم';
const SYSTEM_SLUG = 'sys_noroset';
const SYSTEM_NAME = 'نوروست — سیستم مرکزی';

const SYSTEM_BRANDING = {
  primaryLight: '#0b57d0',
  primaryDark: '#3b82f6',
  bio: 'مستأجر سیستمی؛ نگهدارنده تنظیمات سراسری پلتفرم نوروست.',
};

const SUPER_ADMIN_PERMISSIONS = {
  scopes: ['*'],
  modules: {},
  data_sensitivity_clearance: 'RESTRICTED',
  aiTierAccess: 'SPECIFIED_AGENTS',
  monthlyCreditLimit: 100000,
  creditsUsedThisMonth: 0,
};

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = /** @type {Buffer} */ (await scrypt(password, salt, 64));
  return `scrypt:${salt}:${key.toString('hex')}`;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');

  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    // 1) System tenant (Zone 1, no RLS).
    const existingTenant = await client.query('SELECT id FROM tenants WHERE slug = $1 LIMIT 1', [SYSTEM_SLUG]);
    let tenantId = existingTenant.rows[0]?.id;
    if (!tenantId) {
      tenantId = randomUUID();
      await client.query(
        `INSERT INTO tenants (id, name, slug, active_modules, shadow_modules, branding_tokens, status)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, 'ACTIVE')`,
        [
          tenantId,
          SYSTEM_NAME,
          SYSTEM_SLUG,
          JSON.stringify(['NOROFORM', 'NORODATA', 'NOROFLOW', 'NOROLINK', 'NOROREPORT']),
          JSON.stringify([]),
          JSON.stringify(SYSTEM_BRANDING),
        ],
      );
      console.log(`✓ created system tenant ${SYSTEM_SLUG} (${tenantId})`);
    } else {
      console.log(`• system tenant ${SYSTEM_SLUG} already exists (${tenantId})`);
    }

    // 2) Platform user (Zone 1).
    const passwordHash = await hashPassword(PASSWORD);
    const existingUser = await client.query('SELECT id FROM platform_users WHERE email = $1 LIMIT 1', [EMAIL]);
    let userId = existingUser.rows[0]?.id;
    if (!userId) {
      userId = randomUUID();
      await client.query(
        `INSERT INTO platform_users (id, email, password_hash, full_name, is_active)
         VALUES ($1, $2, $3, $4, true)`,
        [userId, EMAIL, passwordHash, FULL_NAME],
      );
      console.log(`✓ created platform user ${EMAIL} (${userId})`);
    } else {
      await client.query('UPDATE platform_users SET password_hash = $2 WHERE id = $1', [userId, passwordHash]);
      console.log(`• platform user ${EMAIL} already exists (password refreshed)`);
    }

    // 3) SUPER_ADMIN membership — RLS is active, so set the tenant GUC.
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_tenant', $1, true)`, [tenantId]);
    await client.query(`SELECT set_config('app.current_actor_id', $1, true)`, [randomUUID()]);

    const existingMembership = await client.query(
      `SELECT id FROM tenant_memberships WHERE tenant_id = $1 AND user_id = $2 AND member_type = 'HUMAN' LIMIT 1`,
      [tenantId, userId],
    );
    let membershipId = existingMembership.rows[0]?.id;
    if (!membershipId) {
      membershipId = randomUUID();
      await client.query(
        `INSERT INTO tenant_memberships
           (id, tenant_id, member_type, user_id, display_name, role_name, permissions, status)
         VALUES ($1, $2, 'HUMAN', $3, $4, 'SUPER_ADMIN', $5::jsonb, 'ACTIVE')`,
        [membershipId, tenantId, userId, FULL_NAME, JSON.stringify(SUPER_ADMIN_PERMISSIONS)],
      );
      console.log(`✓ created SUPER_ADMIN membership (${membershipId})`);
    } else {
      await client.query(
        `UPDATE tenant_memberships SET role_name = 'SUPER_ADMIN', permissions = $2::jsonb, status = 'ACTIVE' WHERE id = $1`,
        [membershipId, JSON.stringify(SUPER_ADMIN_PERMISSIONS)],
      );
      console.log(`• SUPER_ADMIN membership already exists (${membershipId})`);
    }

    // 4) Zone 4 AI settings row (BYOK + credit wallet).
    const existingSettings = await client.query('SELECT id FROM ai_tenant_settings WHERE tenant_id = $1 LIMIT 1', [
      tenantId,
    ]);
    if (existingSettings.rows.length === 0) {
      await client.query(
        `INSERT INTO ai_tenant_settings (tenant_id, credit_config) VALUES ($1, $2::jsonb)`,
        [tenantId, JSON.stringify({ balance: 1000000, starterCredits: 1000000 })],
      );
      console.log('✓ created ai_tenant_settings row (system wallet)');
    }

    await client.query('COMMIT');

    console.log('\nSYSTEM_TENANT_SEED_OK');
    console.log(`  tenant slug : ${SYSTEM_SLUG}`);
    console.log(`  login email : ${EMAIL}`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
