import { z } from "zod";

/**
 * Runtime (Zod) contract for a Marketplace Template (Vertical Slice 13).
 *
 * Validates the SuperAdmin-authored JSON `payload` at the module boundary so a
 * malformed global template can never corrupt the Deployment Engine. Every id
 * inside the payload is *symbolic* (`tpl_table_1`, `tpl_form_1`, `tpl_flow_1`)
 * and is resolved to a fresh UUID during installation — zero cross-spoke FKs.
 *
 * The template itself is persisted as a JSONB array entry on the reserved
 * system tenant's `tenants.branding_tokens.marketplaceTemplates` (no new tables).
 */

export const marketplaceTemplateStatusSchema = z.enum(["ACTIVE", "DRAFT"]);

export const marketplaceTemplateTableSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  columnsSchema: z.array(z.unknown()).default([]),
  viewsConfig: z.array(z.unknown()).default([]),
  isShadow: z.boolean().optional(),
  visibilityScope: z.string().optional(),
});

export const marketplaceTemplateFormSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  fieldsSchema: z.array(z.unknown()).default([]),
  validationRules: z.record(z.unknown()).default({}),
  multimodalConfig: z
    .record(z.unknown())
    .default({ voice_enabled: false, ocr_enabled: false }),
  linkedTableKey: z.string().optional(),
});

export const marketplaceTemplateFlowSchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  nodesConfig: z.array(z.unknown()).default([]),
  slaConfig: z.record(z.unknown()).default({}),
  linkedTableKey: z.string().optional(),
  stageFormKeys: z.array(z.string()).default([]),
});

export const marketplaceTemplatePayloadSchema = z.object({
  dataTables: z.array(marketplaceTemplateTableSchema).default([]),
  forms: z.array(marketplaceTemplateFormSchema).default([]),
  flows: z.array(marketplaceTemplateFlowSchema).default([]),
});

/** Server-side validator for create/update (ids/timestamps are assigned by the service). */
export const marketplaceTemplateInputSchema = z.object({
  title: z.string().min(1).max(150),
  description: z.string().max(600).default(""),
  category: z.string().min(1).max(50),
  icon: z.string().max(60).default("✨"),
  status: marketplaceTemplateStatusSchema.default("DRAFT"),
  payload: marketplaceTemplatePayloadSchema,
});

export type MarketplaceTemplateInputParsed = z.infer<typeof marketplaceTemplateInputSchema>;
