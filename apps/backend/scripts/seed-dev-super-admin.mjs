#!/usr/bin/env node
/**
 * Upsert a local/dev super_admin `ns_users` row for manual testing.
 *
 * Usage:
 *   node ./scripts/seed-dev-super-admin.mjs  (dev-only)
 *
 * Defaults (override with env):
 *   DEV_SUPER_ADMIN_EMAIL=admin@noroset.dev
 *   DEV_SUPER_ADMIN_PASSWORD=DevAdmin1234
 */
import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';

const scrypt = promisify(scryptCallback);

const EMAIL = (process.env.DEV_SUPER_ADMIN_EMAIL || 'admin@noroset.dev').trim().toLowerCase();
const PASSWORD = process.env.DEV_SUPER_ADMIN_PASSWORD || 'DevAdmin1234';
const FIRST_NAME = 'سوپر';
const LAST_NAME = 'ادمین';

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
    const { rows } = await client.query(
      `insert into ns_users (email, username, first_name, last_name, password_hash, platform_role, status, email_verified_at)
       values ($1, $2, $3, $4, $5, 'super_admin', 'active', now())
       on conflict (email) do update set
         password_hash = excluded.password_hash,
         platform_role = 'super_admin',
         status = 'active'
       returning user_id, username, email, platform_role, status`,
      [EMAIL, EMAIL.split('@')[0], FIRST_NAME, LAST_NAME, passwordHash],
    );
    const user = rows[0];

    console.log('Dev super_admin ready');
    console.log(`user_id: ${user.user_id}`);
    console.log(`email: ${user.email}`);
    console.log(`password: ${PASSWORD}`);
    console.log(`platform_role: ${user.platform_role}`);
    console.log(`status: ${user.status}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
