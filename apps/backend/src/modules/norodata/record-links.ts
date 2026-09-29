/**
 * NoroData — cross-table record links.
 *
 * The 27-table schema is frozen and `norodata_record_links` does NOT exist in
 * the database, so links live inside the existing `norodata_records.data`
 * JSONB payload under the reserved `__links` key:
 *
 *   data.__links = [{ linkId, linkType, targetTableId, targetRecordId,
 *                     label, createdAt }]
 *
 * `__links` is reserved and filtered out of every user-facing projection
 * (`readRecordValues`) so records still render cleanly.
 */
export const RECORD_LINK_TYPES = ["RELATES_TO", "PARENT_OF", "DEPENDS_ON"] as const;

export type RecordLinkType = (typeof RECORD_LINK_TYPES)[number];

export const RESERVED_LINKS_KEY = "__links";

export interface RecordLink {
  linkId: string;
  linkType: RecordLinkType;
  targetTableId: string;
  targetRecordId: string;
  label: string;
  createdAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isRecordLinkType(value: unknown): value is RecordLinkType {
  return typeof value === "string" && (RECORD_LINK_TYPES as readonly string[]).includes(value);
}

/** Reads the reserved `__links` array off a record payload. */
export function readRecordLinks(data: unknown): RecordLink[] {
  if (!isRecord(data)) return [];
  const raw = data[RESERVED_LINKS_KEY];
  if (!Array.isArray(raw)) return [];

  return raw.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const linkType = isRecordLinkType(entry.linkType) ? entry.linkType : null;
    if (!linkType) return [];
    if (typeof entry.targetRecordId !== "string" || typeof entry.targetTableId !== "string") {
      return [];
    }
    return [
      {
        linkId: typeof entry.linkId === "string" ? entry.linkId : entry.targetRecordId,
        linkType,
        targetTableId: entry.targetTableId,
        targetRecordId: entry.targetRecordId,
        label: typeof entry.label === "string" ? entry.label : "",
        createdAt: typeof entry.createdAt === "string" ? entry.createdAt : "",
      },
    ];
  });
}

/** Writes links back, preserving every non-reserved business field. */
export function withRecordLinks(
  data: Record<string, unknown>,
  links: RecordLink[],
): Record<string, unknown> {
  if (links.length === 0) {
    const clone = { ...data };
    delete clone[RESERVED_LINKS_KEY];
    return clone;
  }
  return { ...data, [RESERVED_LINKS_KEY]: links };
}

/** Strips the reserved `__links` key for display / CSV / AI serialization. */
export function readRecordValues(data: unknown): Record<string, unknown> {
  if (!isRecord(data)) return {};
  const clone = { ...data };
  delete clone[RESERVED_LINKS_KEY];
  return clone;
}
