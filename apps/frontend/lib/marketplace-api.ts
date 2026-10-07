import { getJson, postJson } from "@/lib/auth-client";

export type OfferingType =
  | "STANDALONE_TOOL"
  | "ADVISORY_AGENT"
  | "TASK_AGENT"
  | "MANAGEMENT_SYSTEM";

export type Offering = {
  offeringType: OfferingType;
  creditMultiplier: number;
  minCreditRequired: number;
  trialRuns: number;
};

/** A catalog blueprint summary as returned by `GET /marketplace/blueprints`. */
export type BlueprintSummary = {
  id: string;
  slug: string;
  title: string;
  category: string;
  requiredModules: string[];
  allowedTools: string[];
  version: string;
  createdAt: string;
  offering: Offering;
};

export type BlueprintsResponse = {
  items: BlueprintSummary[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

/** Result of `POST /marketplace/hire/:slug`. */
export type HireResult = {
  membershipId: string;
  provisioned: {
    goals: number;
    tables: number;
    flows: number;
    forms: number;
    triggers: number;
  };
  activatedModules: string[];
  shadowModules: string[];
};

export function listBlueprints(params?: { category?: string; page?: number; limit?: number }) {
  const q = new URLSearchParams();
  if (params?.category) q.set("category", params.category);
  if (params?.page) q.set("page", String(params.page));
  if (params?.limit) q.set("limit", String(params.limit));
  const qs = q.toString();
  return getJson<BlueprintsResponse>(`/marketplace/blueprints${qs ? `?${qs}` : ""}`);
}

export function hireAgent(slug: string) {
  return postJson<HireResult>(`/marketplace/hire/${slug}`, {});
}

// ---------------------------------------------------------------------------
// Marketplace & 1-Click Templates (Vertical Slice 13)
// ---------------------------------------------------------------------------

/** A storefront-facing global template (ACTIVE only) with its included counts. */
export type StorefrontTemplate = {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  includes: { tables: number; forms: number; flows: number };
};

/** Result of `POST /marketplace/templates/:id/install` (the Deployment Engine). */
export type InstallTemplateResult = {
  templateId: string;
  installed: { tables: number; forms: number; flows: number };
  tableIds: string[];
};

export function listWorkspaceTemplates() {
  return getJson<StorefrontTemplate[]>("/marketplace/templates");
}

export function installTemplate(id: string) {
  return postJson<InstallTemplateResult>(`/marketplace/templates/${id}/install`, {});
}
