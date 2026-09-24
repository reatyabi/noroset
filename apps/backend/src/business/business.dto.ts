import { BadRequestException } from '@nestjs/common';
import { assertPlainObject, rejectUnknownKeys } from '../common/parse-dto.pipe';
import { requireString } from '../common/user-profile.utils';

const BUSINESS_STATUSES = ['active', 'suspended', 'trial'] as const;
const WORKSPACE_STATUSES = ['active', 'archived', 'disabled'] as const;
const BUSINESS_ROLES = ['owner', 'billing_admin', 'employee', 'guest'] as const;
const BUSINESS_MEMBER_STATUSES = ['active', 'invited', 'suspended'] as const;
const WORKSPACE_ROLES = ['admin', 'editor', 'viewer'] as const;

export type CreateBusinessDto = { name: string; slug: string; industry?: string | null; companySize?: string | null };
export type UpdateBusinessDto = Partial<{
  name: string;
  customDomain: string | null;
  nationalId: string | null;
  logoUrl: string | null;
  industry: string | null;
  companySize: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  status: (typeof BUSINESS_STATUSES)[number];
  settings: Record<string, unknown>;
}>;

export type AddBusinessMemberDto = { userId: string; businessRole?: (typeof BUSINESS_ROLES)[number] };
export type UpdateBusinessMemberDto = Partial<{
  businessRole: (typeof BUSINESS_ROLES)[number];
  status: (typeof BUSINESS_MEMBER_STATUSES)[number];
}>;

export type CreateWorkspaceDto = { name: string; slug: string; description?: string | null };
export type UpdateWorkspaceDto = Partial<{
  name: string;
  description: string | null;
  iconUrl: string | null;
  isDefault: boolean;
  status: (typeof WORKSPACE_STATUSES)[number];
  settings: Record<string, unknown>;
}>;

export type AddWorkspaceMemberDto = { userId: string; workspaceRole?: (typeof WORKSPACE_ROLES)[number] };
export type UpdateWorkspaceMemberDto = Partial<{
  workspaceRole: (typeof WORKSPACE_ROLES)[number];
  permissions: Record<string, unknown>;
}>;

function requireSlug(value: unknown): string {
  const slug = requireString(value, 'شناسه یکتا (slug)').toLowerCase();
  if (!/^[a-z0-9-]{2,100}$/.test(slug)) {
    throw new BadRequestException('شناسه یکتا باید حروف کوچک انگلیسی، عدد و خط تیره باشد.');
  }
  return slug;
}

function optionalString(value: unknown, label: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return requireString(value, label);
}

function requireEnum<T extends readonly string[]>(value: unknown, values: T, label: string): T[number] {
  const text = requireString(value, label);
  if (!values.includes(text)) {
    throw new BadRequestException(`${label} نامعتبر است. مقادیر مجاز: ${values.join(', ')}`);
  }
  return text as T[number];
}

export function parseCreateBusinessDto(body: unknown): CreateBusinessDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['name', 'slug', 'industry', 'companySize']);
  return {
    name: requireString(raw.name, 'نام کسب‌وکار'),
    slug: requireSlug(raw.slug),
    industry: optionalString(raw.industry, 'صنعت') ?? null,
    companySize: optionalString(raw.companySize, 'اندازه شرکت') ?? null,
  };
}

export function parseUpdateBusinessDto(body: unknown): UpdateBusinessDto {
  const raw = assertPlainObject(body);
  const allowed = [
    'name',
    'customDomain',
    'nationalId',
    'logoUrl',
    'industry',
    'companySize',
    'address',
    'contactEmail',
    'contactPhone',
    'status',
    'settings',
  ];
  rejectUnknownKeys(raw, allowed);
  const dto: UpdateBusinessDto = {};
  if (raw.name !== undefined) dto.name = requireString(raw.name, 'نام کسب‌وکار');
  if (raw.customDomain !== undefined) dto.customDomain = optionalString(raw.customDomain, 'دامنه اختصاصی') ?? null;
  if (raw.nationalId !== undefined) dto.nationalId = optionalString(raw.nationalId, 'شناسه ملی') ?? null;
  if (raw.logoUrl !== undefined) dto.logoUrl = optionalString(raw.logoUrl, 'آدرس لوگو') ?? null;
  if (raw.industry !== undefined) dto.industry = optionalString(raw.industry, 'صنعت') ?? null;
  if (raw.companySize !== undefined) dto.companySize = optionalString(raw.companySize, 'اندازه شرکت') ?? null;
  if (raw.address !== undefined) dto.address = optionalString(raw.address, 'آدرس') ?? null;
  if (raw.contactEmail !== undefined) dto.contactEmail = optionalString(raw.contactEmail, 'ایمیل تماس') ?? null;
  if (raw.contactPhone !== undefined) dto.contactPhone = optionalString(raw.contactPhone, 'تلفن تماس') ?? null;
  if (raw.status !== undefined) dto.status = requireEnum(raw.status, BUSINESS_STATUSES, 'وضعیت');
  if (raw.settings !== undefined) dto.settings = assertPlainObject(raw.settings);
  return dto;
}

export function parseAddBusinessMemberDto(body: unknown): AddBusinessMemberDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['userId', 'businessRole']);
  return {
    userId: requireString(raw.userId, 'شناسه کاربر'),
    businessRole: raw.businessRole === undefined ? undefined : requireEnum(raw.businessRole, BUSINESS_ROLES, 'نقش کسب‌وکار'),
  };
}

export function parseUpdateBusinessMemberDto(body: unknown): UpdateBusinessMemberDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['businessRole', 'status']);
  const dto: UpdateBusinessMemberDto = {};
  if (raw.businessRole !== undefined) dto.businessRole = requireEnum(raw.businessRole, BUSINESS_ROLES, 'نقش کسب‌وکار');
  if (raw.status !== undefined) dto.status = requireEnum(raw.status, BUSINESS_MEMBER_STATUSES, 'وضعیت عضویت');
  return dto;
}

export function parseCreateWorkspaceDto(body: unknown): CreateWorkspaceDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['name', 'slug', 'description']);
  return {
    name: requireString(raw.name, 'نام ورک‌اسپیس'),
    slug: requireSlug(raw.slug),
    description: optionalString(raw.description, 'توضیحات') ?? null,
  };
}

export function parseUpdateWorkspaceDto(body: unknown): UpdateWorkspaceDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['name', 'description', 'iconUrl', 'isDefault', 'status', 'settings']);
  const dto: UpdateWorkspaceDto = {};
  if (raw.name !== undefined) dto.name = requireString(raw.name, 'نام ورک‌اسپیس');
  if (raw.description !== undefined) dto.description = optionalString(raw.description, 'توضیحات') ?? null;
  if (raw.iconUrl !== undefined) dto.iconUrl = optionalString(raw.iconUrl, 'آدرس آیکون') ?? null;
  if (raw.isDefault !== undefined) {
    if (typeof raw.isDefault !== 'boolean') throw new BadRequestException('isDefault باید مقدار boolean باشد.');
    dto.isDefault = raw.isDefault;
  }
  if (raw.status !== undefined) dto.status = requireEnum(raw.status, WORKSPACE_STATUSES, 'وضعیت');
  if (raw.settings !== undefined) dto.settings = assertPlainObject(raw.settings);
  return dto;
}

export function parseAddWorkspaceMemberDto(body: unknown): AddWorkspaceMemberDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['userId', 'workspaceRole']);
  return {
    userId: requireString(raw.userId, 'شناسه کاربر'),
    workspaceRole:
      raw.workspaceRole === undefined ? undefined : requireEnum(raw.workspaceRole, WORKSPACE_ROLES, 'نقش ورک‌اسپیس'),
  };
}

export function parseUpdateWorkspaceMemberDto(body: unknown): UpdateWorkspaceMemberDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['workspaceRole', 'permissions']);
  const dto: UpdateWorkspaceMemberDto = {};
  if (raw.workspaceRole !== undefined) dto.workspaceRole = requireEnum(raw.workspaceRole, WORKSPACE_ROLES, 'نقش ورک‌اسپیس');
  if (raw.permissions !== undefined) dto.permissions = assertPlainObject(raw.permissions);
  return dto;
}
