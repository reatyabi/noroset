import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  createDatabase,
  type Database,
  type DbTransaction,
  type SecurityContext,
  withTenantTransaction,
} from '@noroset/db';
import type { Pool, PoolClient } from 'pg';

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

  /**
   * Checks out a dedicated client from the shared pool for a long-lived
   * PostgreSQL `LISTEN` connection (used by the real-time engine). The caller
   * MUST release it back with `client.release()` when done.
   */
  async connectRealtimeClient(): Promise<PoolClient> {
    return this.pool.connect();
  }

  async onModuleInit() {
    await this.pool.query('SELECT 1');
    this.logger.log('database connection established');
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  /**
   * Runs `fn` inside an ACID transaction with `app.current_tenant` and
   * `app.current_actor_id` session variables set, so RLS policies on every
   * tenant-scoped table evaluate against the caller's context. Every
   * tenant-scoped read/write MUST go through this helper.
   */
  withTenantTransaction<T>(ctx: SecurityContext, fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
    return withTenantTransaction(this.db, ctx, fn);
  }
}
