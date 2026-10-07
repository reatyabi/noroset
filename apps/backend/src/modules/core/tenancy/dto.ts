import { BadRequestException } from '@nestjs/common';
import { AI_TIER_ACCESS, type AiTierAccess } from './types';
import { parseSlug } from './slug';

/** Fields of `tenants.branding_tokens` this module is allowed to write. */
export const BRANDING_KEYS = [
  'primaryLight',
  'primaryDark',
  'radius',
  'logoUrl',
  'bio',
  'wallpaper',
] as const;

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const MEMBER_ROLES = ['OWNER', 'ADMIN', 'MEMBER'] as const;

export interface CreateOrganizationBody {
  name: string;
  slug?: string;
  brandingTokens?: Record<string, unknown>;
  switchSession: boolean;
}

export interface CreateWorkspaceBody {
  name: string;
  slug?: string;
  brandingTokens?: Record<string, unknown>;
  switchSession: boolean;
}

export interface UpdateCurrentTenantBody {
  name?: string;
  slug?: string;
  brandingTokens?: Record<string, unknown>;
}

export interface AddMemberBody {
  email: string;
  fullName?: string;
  roleName: 'OWNER' | 'ADMIN' | 'MEMBER';
  aiTierAccess: AiTierAccess;
  monthlyCreditLimit: number;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function asObject(raw: unknown): Record<string, unknown> {
  return (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
}

function parseName(raw: unknown, label: string): string {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) throw new BadRequestException(`${label} لازم است.`);
  if (name.length > 150) throw new BadRequestException(`${label} حداکثر ۱۵۰ کاراکتر است.`);
  return name;
}

/**
 * Validates branding tokens against an allow-list. Unknown keys are ignored and
 * `null`/empty values mean "leave as is" — `branding_tokens` is merged, never
 * replaced wholesale, so the `n8l` link-box configuration survives an edit.
 */
export function parseBrandingTokens(raw: unknown): Record<string, unknown> | undefined {
  if (raw === undefined || raw === null) return undefined;
  const body = asObject(raw);
  const out: Record<string, unknown> = {};

  for (const key of BRANDING_KEYS) {
    const value = body[key];
    if (value === undefined || value === null) continue;

    if (key === 'primaryLight' || key === 'primaryDark') {
      if (typeof value !== 'string' || !HEX_COLOR_RE.test(value.trim())) {
        throw new BadRequestException('رنگ برند باید کد رنگ HEX معتبر باشد (مثال: ‎#0b57d0).');
      }
      out[key] = value.trim();
      continue;
    }

    if (key === 'radius') {
      const radius = typeof value === 'string' ? value.trim() : String(value).trim();
      if (!/^\d{1,2}(\.\d{1,2})?(px|rem)$/.test(radius)) {
        throw new BadRequestException('شعاع گوشه باید با واحد px یا rem باشد (مثال: 16px).');
      }
      out[key] = radius;
      continue;
    }

    if (key === 'bio') {
      if (typeof value !== 'string') throw new BadRequestException('توضیح سازمان باید متن باشد.');
      if (value.length > 1000) throw new BadRequestException('توضیح سازمان حداکثر ۱۰۰۰ کاراکتر است.');
      out[key] = value.trim();
      continue;
    }

    if (typeof value !== 'string') {
      throw new BadRequestException(`${key} باید متن باشد.`);
    }
    out[key] = value.trim();
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export function parseCreateOrganizationBody(raw: unknown): CreateOrganizationBody {
  const body = asObject(raw);
  return {
    name: parseName(body.name, 'نام کسب‌وکار'),
    slug: body.slug === undefined || body.slug === null ? undefined : parseSlug(body.slug, 'نشانی کسب‌وکار'),
    brandingTokens: parseBrandingTokens(body.brandingTokens),
    switchSession: body.switchSession === true,
  };
}

export function parseCreateWorkspaceBody(raw: unknown): CreateWorkspaceBody {
  const body = asObject(raw);
  return {
    name: parseName(body.name, 'نام فضای کاری'),
    slug: body.slug === undefined || body.slug === null ? undefined : parseSlug(body.slug, 'نشانی فضای کاری'),
    brandingTokens: parseBrandingTokens(body.brandingTokens),
    switchSession: body.switchSession === true,
  };
}

export function parseUpdateCurrentTenantBody(raw: unknown): UpdateCurrentTenantBody {
  const body = asObject(raw);
  const out: UpdateCurrentTenantBody = {};

  if (body.name !== undefined && body.name !== null) out.name = parseName(body.name, 'نام');
  if (body.slug !== undefined && body.slug !== null) out.slug = parseSlug(body.slug, 'نشانی');
  out.brandingTokens = parseBrandingTokens(body.brandingTokens);

  if (out.name === undefined && out.slug === undefined && out.brandingTokens === undefined) {
    throw new BadRequestException('حداقل یک مورد برای ویرایش لازم است.');
  }
  return out;
}

export function parseAddMemberBody(raw: unknown): AddMemberBody {
  const body = asObject(raw);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) throw new BadRequestException('ایمیل معتبر وارد کنید.');

  const fullName =
    typeof body.fullName === 'string' && body.fullName.trim()
      ? body.fullName.trim().slice(0, 150)
      : undefined;

  const roleName = typeof body.roleName === 'string' ? body.roleName.toUpperCase() : 'MEMBER';
  if (!(MEMBER_ROLES as readonly string[]).includes(roleName)) {
    throw new BadRequestException('نقش انتخابی معتبر نیست.');
  }

  const aiTierAccess = typeof body.aiTierAccess === 'string' ? body.aiTierAccess.toUpperCase() : 'GENERAL_ONLY';
  if (!(AI_TIER_ACCESS as readonly string[]).includes(aiTierAccess)) {
    throw new BadRequestException('سطح دسترسی هوش مصنوعی معتبر نیست.');
  }

  const limitRaw = body.monthlyCreditLimit;
  const monthlyCreditLimit = typeof limitRaw === 'number' ? limitRaw : Number(limitRaw ?? 200);
  if (!Number.isFinite(monthlyCreditLimit) || monthlyCreditLimit < 0 || monthlyCreditLimit > 100000) {
    throw new BadRequestException('سقف اعتبار ماهانه باید عددی بین ۰ تا ۱۰۰۰۰۰ باشد.');
  }

  return {
    email,
    fullName,
    roleName: roleName as AddMemberBody['roleName'],
    aiTierAccess: aiTierAccess as AiTierAccess,
    monthlyCreditLimit: Math.trunc(monthlyCreditLimit),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseSwitchWorkspaceBody(raw: unknown): { tenantId: string } {
  const body = asObject(raw);
  const tenantId = typeof body.tenantId === 'string' ? body.tenantId.trim() : '';
  if (!UUID_RE.test(tenantId)) throw new BadRequestException('شناسه فضای کاری معتبر نیست.');
  return { tenantId };
}

// ---------------------------------------------------------------------------
// Organizational positions (`پست سازمانی`) — Vertical Slice 8
// ---------------------------------------------------------------------------

export interface CreatePositionBody {
  /** Position title shown to humans, e.g. «مسئول خرید». */
  title: string;
  roleName: 'OWNER' | 'ADMIN' | 'MEMBER';
  /** Optional email supplied at creation time (moves the seat to `INVITED`). */
  inviteEmail?: string;
  monthlyCreditLimit: number;
}

export interface InvitePositionBody {
  email: string;
  fullName?: string;
}

export interface AssignPositionBody {
  email: string;
  fullName?: string;
}

/** Validates an optional email, returning `undefined` when the field is absent. */
function parseOptionalEmail(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) throw new BadRequestException('ایمیل معتبر وارد کنید.');
  return email;
}

export function parseCreatePositionBody(raw: unknown): CreatePositionBody {
  const body = asObject(raw);

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) throw new BadRequestException('عنوان پست سازمانی لازم است.');
  if (title.length > 150) throw new BadRequestException('عنوان پست سازمانی حداکثر ۱۵۰ کاراکتر است.');

  const roleName = typeof body.roleName === 'string' ? body.roleName.toUpperCase() : 'MEMBER';
  if (!(MEMBER_ROLES as readonly string[]).includes(roleName)) {
    throw new BadRequestException('نقش انتخابی معتبر نیست.');
  }

  const limitRaw = body.monthlyCreditLimit;
  const monthlyCreditLimit = typeof limitRaw === 'number' ? limitRaw : Number(limitRaw ?? 200);
  if (!Number.isFinite(monthlyCreditLimit) || monthlyCreditLimit < 0 || monthlyCreditLimit > 100000) {
    throw new BadRequestException('سقف اعتبار ماهانه باید عددی بین ۰ تا ۱۰۰۰۰۰ باشد.');
  }

  return {
    title,
    roleName: roleName as CreatePositionBody['roleName'],
    inviteEmail: parseOptionalEmail(body.inviteEmail),
    monthlyCreditLimit: Math.trunc(monthlyCreditLimit),
  };
}

export function parseInvitePositionBody(raw: unknown): InvitePositionBody {
  const body = asObject(raw);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) throw new BadRequestException('ایمیل معتبر وارد کنید.');

  const fullName =
    typeof body.fullName === 'string' && body.fullName.trim()
      ? body.fullName.trim().slice(0, 150)
      : undefined;

  return { email, fullName };
}

export function parseAssignPositionBody(raw: unknown): AssignPositionBody {
  const body = asObject(raw);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) throw new BadRequestException('ایمیل معتبر وارد کنید.');

  const fullName =
    typeof body.fullName === 'string' && body.fullName.trim()
      ? body.fullName.trim().slice(0, 150)
      : undefined;

  return { email, fullName };
}

/** Validates a position id path param (a `tenant_memberships` UUID). */
export function parsePositionId(raw: unknown): string {
  const id = typeof raw === 'string' ? raw.trim() : '';
  if (!UUID_RE.test(id)) throw new BadRequestException('شناسه پست سازمانی معتبر نیست.');
  return id;
}
