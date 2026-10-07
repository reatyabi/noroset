/**
 * NoroData — table column schema + organizational classification metadata.
 *
 * RE-EXPORT SHIM: the implementation now lives in
 * `modules/core/column-schema.ts` (Zone 2) so `NoroForm`, `NoroFlow` and the
 * AI Fabric bootstrap can read/write `norodata_tables.columns_schema` WITHOUT
 * a cross-spoke import. Every existing `./schema` path keeps working unchanged.
 *
 * The 27-table PostgreSQL schema is frozen, so the table-level classification
 * does NOT get its own columns. Instead `norodata_tables.columns_schema` is
 * written as a backward-compatible WRAPPER:
 *
 *   { "__classification": { sensitivityLevel, domainCategory, aiIndexEnabled,
 *                           aiContextNote },
 *     "columns": [ ...column definitions... ] }
 *
 * `readColumnsSchema()` transparently accepts the LEGACY BARE ARRAY shape so
 * nothing needs a data migration.
 *
 * `findStatusColumn` (added by Vertical Slice 6C) resolves the entity's
 * state/status column used by `NoroFlow`'s entity-driven stage transitions.
 */
export {
  DEFAULT_CLASSIFICATION,
  NORODATA_COLUMN_TYPES,
  classificationOf,
  explicitClassification,
  findStatusColumn,
  isAiIndexEnabled,
  isNoroDataColumnType,
  normalizeColumnKey,
  parseClassification,
  parseColumns,
  readColumnsSchema,
  writeColumnsSchema,
  type ColumnsSchemaWrapper,
  type NoroDataColumn,
  type NoroDataColumnType,
  type TableClassification,
} from "../core/column-schema";
