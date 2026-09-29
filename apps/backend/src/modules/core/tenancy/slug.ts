import { BadRequestException, ConflictException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { tenants } from '@noroset/db';
import { DatabaseService } from '../../../database/database.service';

/** Latin/digit slug accepted by `tenants.slug` (varchar(100), globally unique). */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,98}[a-z0-9]$/;

export const MAX_SLUG_LENGTH = 100;

/**
 * Normalizes free text (Persian or latin) into a URL-safe latin slug.
 *
 * Persian text cannot survive `[^a-z0-9]+` stripping, so a purely non-latin
 * label falls back to `<fallback>-<short random>` instead of the empty string —
 * this keeps brand-new organizations/workspaces addressable on `*.n8l.ir`.
 */
export function slugify(value: string, fallback = 'tenant'): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || `${fallback}-${randomUUID().slice(0, 8)}`;
}

/** Validates an operator-supplied slug and returns it normalized. */
export function parseSlug(raw: unknown, fieldLabel = 'نشانی'): string {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!value) throw new BadRequestException(`${fieldLabel} لازم است.`);
  if (value.length > MAX_SLUG_LENGTH || !SLUG_RE.test(value)) {
    throw new BadRequestException(
      `${fieldLabel} باید با حرف یا رقم لاتین شروع و پایان یابد و فقط شامل حروف کوچک لاتین، رقم و خط تیره باشد.`,
    );
  }
  return value;
}

/**
 * Derives a child-workspace slug that cannot collide with a sibling workspace
 * of another business: `tenants.slug` is **globally** unique, so a bare `finance`
 * would only ever be usable by one tenant platform-wide.
 */
export function deriveChildSlug(orgSlug: string, workspaceSlug: string): string {
  const combined = `${orgSlug}-${workspaceSlug}`.slice(0, MAX_SLUG_LENGTH).replace(/-+$/g, '');
  return SLUG_RE.test(combined) ? combined : combined.slice(0, MAX_SLUG_LENGTH - 1) + '0';
}

/** Throws when `slug` is already taken by another tenant. */
export async function assertSlugAvailable(
  databaseService: DatabaseService,
  slug: string,
  exceptTenantId?: string,
): Promise<void> {
  const [existing] = await databaseService.db
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, slug))
    .limit(1);
  if (existing && existing.id !== exceptTenantId) {
    throw new ConflictException('این نشانی (slug) قبلاً استفاده شده است. نشانی دیگری انتخاب کنید.');
  }
}

/**
 * Resolves a unique slug by appending a short random suffix when the preferred
 * value is taken — used for auto-derived slugs where failing would be hostile.
 */
export async function uniqueSlug(
  databaseService: DatabaseService,
  preferred: string,
): Promise<string> {
  let candidate = preferred;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const [existing] = await databaseService.db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, candidate))
      .limit(1);
    if (!existing) return candidate;
    candidate = `${preferred.slice(0, 90)}-${randomUUID().slice(0, 6)}`;
  }
  return `${preferred.slice(0, 80)}-${randomUUID().slice(0, 12)}`;
}
