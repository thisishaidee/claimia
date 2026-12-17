import { CATALOG } from "./catalog.js";
import type { EvidenceItem, EvidenceResult, PurchaseRecord } from "./types.js";

/** Pull the evidence timestamp out of each known response shape. */
export function evidenceAsOf(evidenceId: string, data: unknown): string | null {
  const root = data as { data?: unknown } | null;
  const body = root?.data as Record<string, unknown> | unknown[] | undefined;
  if (!body) return null;
  switch (evidenceId) {
    case "brief":
      return typeof (body as Record<string, unknown>).asOf === "string"
        ? ((body as Record<string, unknown>).asOf as string)
        : null;
    case "network":
      return typeof (body as Record<string, unknown>).refreshedAt === "string"
        ? ((body as Record<string, unknown>).refreshedAt as string)
        : null;
    case "event-risk": {
      const from = (body as Record<string, unknown>).from;
      return typeof from === "string" ? `${from}T00:00:00.000Z` : null;
    }
    case "stablecoins": {
      const rows = body as Array<Record<string, unknown>>;
      const first = Array.isArray(rows) ? rows[0] : undefined;
      return typeof first?.refreshedAt === "string" ? first.refreshedAt : null;
    }
    case "stablecoin-events": {
      const until = (body as Record<string, unknown>).until;
      return typeof until === "string" ? `${until}T00:00:00.000Z` : null;
    }
    case "research": {
      const record = body as Record<string, unknown>;
      const stamp = record.ledeUpdatedAt ?? record.figuresAsOf ?? record.publishedAt;
      return typeof stamp === "string" ? `${stamp.slice(0, 10)}T00:00:00.000Z` : null;
    }
    default:
      return null;
  }
}

export function assessFreshness(
  item: EvidenceItem,
  data: unknown,
  now: Date = new Date(),
): { asOf: string | null; stale: boolean; staleNote: string | null } {
  const asOf = evidenceAsOf(item.id, data);
  if (!asOf) {
    return {
      asOf: null,
      stale: true,
      staleNote: `${item.title} carried no readable date, so confidence is reduced.`,
    };
  }
  const ageHours = (now.getTime() - new Date(asOf).getTime()) / 3_600_000;
  const limit = CATALOG[item.id]?.staleAfterHours ?? 48;
  if (ageHours > limit) {
    return {
      asOf,
      stale: true,
      staleNote: `${item.title} is dated ${asOf.slice(0, 10)}, older than the ${Math.round(limit / 24)} day freshness window for this evidence, so confidence is reduced.`,
    };
  }
  return { asOf, stale: false, staleNote: null };
}

export function toEvidenceResult(
  item: EvidenceItem,
  data: unknown,
  purchase: PurchaseRecord,
  now: Date = new Date(),
): EvidenceResult {
  const freshness = assessFreshness(item, data, now);
  return { item, purchase, data, ...freshness };
}
