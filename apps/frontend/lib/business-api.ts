import { getJson, patchJson, postJson } from "@/lib/auth-client";

/**
 * Shape of `GET /businesses/:businessId/profile` — mirrors
 * `BusinessService.presentBusinessProfile` on the backend.
 *
 * The read model is a pair so the page can render in one round-trip:
 * `business` is the tenant row, `viewer` is the caller's own membership.
 */
export type BusinessProfile = {
  businessId: string;
  name: string;
  /** Public tenant identity (NoroLink URLs). Fixed at creation, never editable here. */
  slug: string;
  /** Verified per-tenant domain; `status`/`customDomain` are owner-managed. */
  customDomain: string | null;
  nationalId: string | null;
  legalType: BusinessLegalType | null;
  registrationNumber: string | null;
  economicCode: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  tagline: string | null;
  description: string | null;
  industry: BusinessIndustry | null;
  companySize: BusinessCompanySize | null;
  foundedYear: number | null;
  website: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  contactPerson: string | null;
  status: BusinessStatus;
  /** Profile-owned slice of the JSONB `settings` bag. */
  settings: BusinessProfileSettings;
  createdAt: string;
  updatedAt: string;
};

/** Mirrors `ns_businesses_status_check`. */
export type BusinessStatus = "active" | "suspended" | "trial";
/** Mirrors `ns_businesses_legal_type_check`. */
export type BusinessLegalType =
  | "sole_proprietorship"
  | "llc"
  | "public_joint_stock"
  | "private_joint_stock"
  | "cooperative"
  | "other";
/** Mirrors `ns_businesses_industry_check`. */
export type BusinessIndustry =
  | "technology"
  | "retail"
  | "manufacturing"
  | "services"
  | "healthcare"
  | "education"
  | "finance"
  | "construction"
  | "logistics"
  | "media"
  | "agriculture"
  | "other";
/** Mirrors `ns_businesses_company_size_check`. */
export type BusinessCompanySize = "1-9" | "10-49" | "50-199" | "200-499" | "500-999" | "1000+";

/** Mirrors `BusinessProfileSettings` in `apps/backend/src/business/business.dto.ts`. */
export type BusinessProfileSettings = {
  defaultLocale?: "fa-IR" | "en-US";
  timezone?: string;
  currency?: "IRR" | "IRT" | "USD";
  fiscalYearStartMonth?: number;
  brandColor?: string;
  publicProfileEnabled?: boolean;
  contactVisibility?: "members" | "public";
  notifyEmail?: boolean;
  notifySms?: boolean;
  notifyInApp?: boolean;
  weeklyDigest?: boolean;
};

/** Membership of the caller inside the tenant, as resolved by the backend. */
export type BusinessProfileViewer = {
  userId: string;
  /** Present on reads; omitted on the update response, which is always owner-only. */
  businessRole?: "owner" | "billing_admin" | "employee" | "guest" | null;
  membershipStatus?: "active" | "invited" | "suspended" | null;
  /** `true` only for the `owner` role — mirrors `requireManagerRole` server-side. */
  canEdit: boolean;
};

export type BusinessProfileResponse = {
  business: BusinessProfile;
  viewer: BusinessProfileViewer;
};

/**
 * Body of `PATCH /businesses/:businessId/profile`.
 *
 * An absent key leaves the column untouched; `null` clears it. `slug` is not
 * accepted (fixed tenant identity) and `settings` is merged over the stored
 * JSONB rather than replaced.
 */
export type BusinessProfileUpdateInput = Partial<{
  name: string;
  customDomain: string | null;
  nationalId: string | null;
  legalType: BusinessLegalType | null;
  registrationNumber: string | null;
  economicCode: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  tagline: string | null;
  description: string | null;
  industry: BusinessIndustry | null;
  companySize: BusinessCompanySize | null;
  foundedYear: number | null;
  website: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  contactPerson: string | null;
  status: BusinessStatus;
  settings: BusinessProfileSettings;
}>;

export function getBusinessProfile(businessId: string) {
  return getJson<BusinessProfileResponse>(`/businesses/${businessId}/profile`);
}

/**
 * Resolves a public tenant `slug` to its profile.
 *
 * The profile endpoint is keyed by `business_id`, and there is no by-slug route
 * yet, so the slug is mapped through `GET /businesses` — the caller's own
 * membership list, which the database already filters via the
 * `ns_business_members_self_read` RLS policy.
 *
 * This is *resolution*, not authorization: the subsequent profile read still
 * goes through `requireMembership` server-side, so a slug the caller does not
 * belong to yields `null` here and would be rejected there too.
 *
 * Returns `null` when the slug is not among the caller's memberships.
 */
export async function getBusinessProfileBySlug(slug: string) {
  const list = await listMyBusinesses();
  const match = list.find((item) => item.slug === slug);
  if (!match) return null;
  return getBusinessProfile(match.businessId);
}

export function updateBusinessProfile(businessId: string, body: BusinessProfileUpdateInput) {
  return patchJson<BusinessProfileResponse>(`/businesses/${businessId}/profile`, body);
}

/** Summary row of `GET /businesses` — every business the caller belongs to. */
export type BusinessSummary = {
  businessId: string;
  name: string;
  slug: string;
  status: BusinessStatus;
  logoUrl: string | null;
  /** The caller's role inside this tenant (from `ns_business_members`). */
  businessRole: "owner" | "billing_admin" | "employee" | "guest" | null;
  membershipStatus: "active" | "invited" | "suspended" | null;
};

/** Cross-tenant read: relies on the `ns_business_members_self_read` RLS policy. */
export function listMyBusinesses() {
  return getJson<BusinessSummary[]>("/businesses");
}

/**
 * Body of `POST /businesses`.
 *
 * Mirrors `CreateBusinessDto` + `parseCreateBusinessDto` on the backend, which
 * uses `rejectUnknownKeys` — sending any additional field is a 400. Every other
 * profile column is filled in afterwards through `PATCH .../profile`.
 */
export type CreateBusinessInput = {
  name: string;
  /** Lowercase latin, digits and hyphens, 2–100 chars (`requireSlug`). */
  slug: string;
  industry?: BusinessIndustry | null;
  companySize?: BusinessCompanySize | null;
};

/** Slug shape enforced by `requireSlug` in `business.dto.ts`. */
export const BUSINESS_SLUG_PATTERN = /^[a-z0-9-]{2,100}$/;

/**
 * Creates a tenant. The caller becomes its `owner` and receives the default
 * workspace, so the new business is immediately usable.
 *
 * Returns the raw `ns_businesses` row — unlike the profile read, this endpoint
 * has no `viewer` envelope.
 */
export function createBusiness(body: CreateBusinessInput) {
  return postJson<BusinessProfile>("/businesses", body);
}

/**
 * Derives a valid slug candidate from a free-text business name.
 *
 * Persian names have no latin form here, so anything non-ASCII is dropped; the
 * dialog treats the result as a *suggestion* the user can edit, and the backend
 * is the final authority on uniqueness.
 */
export function slugifyBusinessName(name: string): string {
  return name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\s_.]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}

/** Human-readable labels for the enum vocabularies above (used by the profile form). */
export const businessStatusLabels: Record<BusinessStatus, string> = {
  active: "فعال",
  trial: "دوره آزمایشی",
  suspended: "معلق",
};

export const businessLegalTypeLabels: Record<BusinessLegalType, string> = {
  sole_proprietorship: "شخص حقیقی / کسب‌وکار انفرادی",
  llc: "شرکت با مسئولیت محدود",
  public_joint_stock: "سهامی عام",
  private_joint_stock: "سهامی خاص",
  cooperative: "تعاونی",
  other: "سایر",
};

export const businessIndustryLabels: Record<BusinessIndustry, string> = {
  technology: "فناوری اطلاعات",
  retail: "خرده‌فروشی و تجارت",
  manufacturing: "تولید و صنعت",
  services: "خدمات",
  healthcare: "بهداشت و درمان",
  education: "آموزش",
  finance: "مالی و بیمه",
  construction: "ساختمان و عمران",
  logistics: "حمل‌ونقل و لجستیک",
  media: "رسانه و تبلیغات",
  agriculture: "کشاورزی",
  other: "سایر",
};

export const businessCompanySizeLabels: Record<BusinessCompanySize, string> = {
  "1-9": "۱ تا ۹ نفر",
  "10-49": "۱۰ تا ۴۹ نفر",
  "50-199": "۵۰ تا ۱۹۹ نفر",
  "200-499": "۲۰۰ تا ۴۹۹ نفر",
  "500-999": "۵۰۰ تا ۹۹۹ نفر",
  "1000+": "بیش از ۱۰۰۰ نفر",
};

export const businessRoleLabels: Record<string, string> = {
  owner: "مالک",
  billing_admin: "مدیر مالی",
  employee: "کارمند",
  guest: "مهمان",
};