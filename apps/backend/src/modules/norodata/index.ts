/**
 * NoroData — Spoke 2: hybrid SQL+JSONB entity storage (active & shadow tables).
 *
 * Vertical Slice 6B adds organizational data classification
 * (`sensitivityLevel` / `domainCategory` / `aiIndexEnabled` / `aiContextNote`
 * inside `norodata_tables.columns_schema`), live AI knowledge grounding into
 * `ai_knowledge_chunks`, clearance-aware access, cross-table record links,
 * CSV import/export and the `1x` General AI Skills.
 */
export { NoroDataModule } from "./norodata.module";
export { NoroDataService } from "./norodata.service";
export { NoroDataAiService } from "./norodata-ai.service";
export {
  classificationOf,
  parseClassification,
  parseColumns,
  readColumnsSchema,
  writeColumnsSchema,
  DEFAULT_CLASSIFICATION,
  NORODATA_COLUMN_TYPES,
  type ColumnsSchemaWrapper,
  type NoroDataColumn,
  type NoroDataColumnType,
  type TableClassification,
} from "./schema";
export { TABLE_TEMPLATES, findTableTemplate, type TableTemplate } from "./table-templates";
export {
  readRecordLinks,
  readRecordValues,
  withRecordLinks,
  RECORD_LINK_TYPES,
  type RecordLink,
  type RecordLinkType,
} from "./record-links";


