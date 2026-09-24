import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createDatabase, type Database } from '@noroset/db';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';

type TransactionCallback = Parameters<Database['transaction']>[0];
/** Either the top-level db handle or a transaction handle — both support the same query builder API. */
export type DbClient = Database | Parameters<TransactionCallback>[0];

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Database');
  readonly db: Database;
  private readonly pool: Pool;

  constructor() {
    const { db, pool } = createDatabase();
    this.db = db;
    this.pool = pool;
  }

  async onModuleInit() {
    await this.pool.query('SELECT 1');
    this.logger.log('database connection established');
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  /**
   * Runs `fn` inside a transaction with the `app.business_id` / `app.user_id`
   * session variables set for its duration, so RLS policies on tenant tables
   * (ns_workspaces, ns_business_members, ns_workspace_members,
   * ns_business_subscriptions, ns_invoices) evaluate against the caller's
   * current context. Every tenant-scoped read/write must go through this
   * helper (or its convenience wrappers below) instead of querying
   * `this.db` directly.
   */
  async runInContext<T>(context: { businessId?: string; userId?: string }, fn: (tx: DbClient) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      if (context.businessId) {
        await tx.execute(sql`select set_config('app.business_id', ${context.businessId}, true)`);
      }
      if (context.userId) {
        await tx.execute(sql`select set_config('app.user_id', ${context.userId}, true)`);
      }
      return fn(tx);
    });
  }

  /** Sets only the business context — the common case for CRUD scoped to one business. */
  async withBusinessContext<T>(businessId: string, fn: (tx: DbClient) => Promise<T>): Promise<T> {
    return this.runInContext({ businessId }, fn);
  }

  /** Sets only the user context — used by cross-tenant "list my memberships" reads. */
  async withUserContext<T>(userId: string, fn: (tx: DbClient) => Promise<T>): Promise<T> {
    return this.runInContext({ userId }, fn);
  }
}
