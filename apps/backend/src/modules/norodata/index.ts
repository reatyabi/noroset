/**
 * NoroData — Spoke 2: hybrid SQL+JSONB entity storage (active & shadow tables).
 *
 * Reacts to `form.submitted` (record creation) and exposes active-table CRUD,
 * read-only shadow views, and the live shadow→active `activate` upgrade.
 */
export { NoroDataModule } from "./norodata.module";
export { NoroDataService } from "./norodata.service";

