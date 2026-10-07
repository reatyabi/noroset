/**
 * Public Form Gateway — deterministic form slug (Vertical Slice 11, Pillar 2).
 *
 * `noroform_schemas` has NO slug column and the 27-table schema is frozen, so
 * the public `/f/<slug>` address is DERIVED from the immutable schema UUID —
 * exactly like `deriveTrackingCode` derives the digital receipt code. The same
 * schema therefore always resolves to the same slug across processes, with zero
 * schema drift and no lookup table.
 *
 * Lives in `modules/core` (Zone 2) so `NoroLink`'s public gateway and `NoroForm`
 *'s builder can both compute it WITHOUT a cross-spoke import.
 */

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";

/** FNV-1a (32-bit) over the UUID — cheap, stable, dependency-free. */
function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function toBase36(value: number, length: number): string {
  let remaining = value;
  let out = "";
  while (remaining > 0 && out.length < length) {
    out = BASE36[remaining % 36] + out;
    remaining = Math.floor(remaining / 36);
  }
  return out.padStart(length, "0");
}

/**
 * `f-<10 chars>` — deterministic public slug for a form schema.
 * The leading `f-` keeps derived slugs visually distinct from tenant slugs.
 */
export function deriveFormSlug(schemaId: string): string {
  const normalized = schemaId.trim().toLowerCase().replace(/-/g, "");
  if (!normalized) return "f-0000000000";
  const head = fnv1a(normalized);
  const tail = fnv1a(`noroset:${normalized}`);
  return `f-${toBase36(head, 5)}${toBase36(tail, 5)}`;
}

/** Validates the shape of a derived slug (used to reject junk path segments). */
export function isValidFormSlug(slug: string): boolean {
  return /^f-[0-9a-z]{10}$/.test(slug);
}

/** Public submission URL for a form schema, given the workspace host. */
export function publicFormUrl(schemaId: string, baseUrl = "https://app.noroset.com"): string {
  return `${baseUrl.replace(/\/$/, "")}/f/${deriveFormSlug(schemaId)}`;
}
