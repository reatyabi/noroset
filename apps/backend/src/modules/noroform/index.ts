/**
 * NoroForm — Spoke 1: dynamic JSONB form engine, voice/vision capture.
 *
 * Emits `form.submitted` (in-process, same ACID tx) for the closed loop with
 * NoroData (record creation) and NoroFlow (instance + review task).
 */
export { NoroFormModule } from "./noroform.module";
export { NoroFormService } from "./noroform.service";

