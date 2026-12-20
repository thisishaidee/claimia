import {
  API_BASE,
  buildPath,
  CATALOG,
  CHAINS,
  isApprovedPath,
  RESEARCH_SLUGS,
} from "./catalog.js";
import type { EvidenceItem, Refusal, ShoppingList, SubClaim } from "./types.js";

/**
 * Hard guardrails. These run before any wallet is asked to sign, and the
 * live payment client repeats the price check at the protocol layer.
 */

export interface Policy {
  budgetCents: number;
  maxPurchases: number;
}

export const DEFAULT_POLICY: Policy = { budgetCents: 10, maxPurchases: 3 };

export class PolicyRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PolicyRefusal";
  }
}

/** Stateful gate that every purchase must pass, in order. */
export class PurchaseGate {
  private spentCents = 0;
  private count = 0;
  private boughtPaths = new Set<string>();

  constructor(private readonly policy: Policy = DEFAULT_POLICY) {
    if (
      !Number.isInteger(policy.budgetCents) ||
      policy.budgetCents < 1 ||
      policy.budgetCents > 100 ||
      !Number.isInteger(policy.maxPurchases) ||
      policy.maxPurchases < 1 ||
      policy.maxPurchases > 3
    ) {
      throw new PolicyRefusal(
        "Refused. The budget must be a whole number of cents from 1 to 100 and one claim may buy at most three pieces of evidence.",
      );
    }
  }

  get spent(): number {
    return this.spentCents;
  }

  get purchases(): number {
    return this.count;
  }

  /** Throws PolicyRefusal when the purchase breaks any rule. */
  approve(item: EvidenceItem): void {
    const entry = isApprovedPath(item.path);
    if (!entry) {
      throw new PolicyRefusal(
        `Refused. ${item.path} is not on the approved evidence shelf.`,
      );
    }
    if (entry.id !== item.id) {
      throw new PolicyRefusal(
        `Refused. The plan calls this evidence ${item.id} but the path belongs to ${entry.id}. Names must match the catalog before signing.`,
      );
    }
    if (item.url !== `${API_BASE}${item.path}`) {
      throw new PolicyRefusal(
        `Refused. The purchase address does not match the approved Blockchain IQ address for ${entry.title}. Claimia only pays the catalog host.`,
      );
    }
    if (item.priceCents !== entry.priceCents) {
      throw new PolicyRefusal(
        `Refused. ${entry.title} is listed at ${entry.priceCents} cents but the plan says ${item.priceCents} cents. Prices must match the catalog before signing.`,
      );
    }
    if (this.boughtPaths.has(item.path)) {
      throw new PolicyRefusal(
        `Refused. ${entry.title} was already bought in this run. Claimia never pays twice for the same evidence.`,
      );
    }
    if (this.count >= this.policy.maxPurchases) {
      throw new PolicyRefusal(
        `Refused. The limit of ${this.policy.maxPurchases} purchases for one claim has been reached.`,
      );
    }
    if (this.spentCents + item.priceCents > this.policy.budgetCents) {
      throw new PolicyRefusal(
        `Refused. ${entry.title} costs ${item.priceCents} cents and only ${this.policy.budgetCents - this.spentCents} cents of the ${this.policy.budgetCents} cent budget remains.`,
      );
    }
  }

  record(item: EvidenceItem): void {
    this.boughtPaths.add(item.path);
    this.spentCents += item.priceCents;
    this.count += 1;
  }
}

function item(
  entryId: string,
  params: Record<string, string>,
  reason: string,
  claimId: string,
  titleOverride?: string,
): EvidenceItem {
  const entry = CATALOG[entryId];
  const path = buildPath(entry, params);
  return {
    id: entry.id,
    title: titleOverride ?? entry.title,
    url: `${API_BASE}${path}`,
    path,
    priceCents: entry.priceCents,
    reason,
    servesClaims: [claimId],
  };
}

/**
 * Build the shopping list shown to the user before any payment.
 * Shared evidence is bought once. Untestable parts become refusals,
 * which are part of the product: the agent shows what it will not buy.
 */
export function planEvidence(
  claims: SubClaim[],
  policy: Policy = DEFAULT_POLICY,
): ShoppingList {
  const items: EvidenceItem[] = [];
  const refusals: Refusal[] = [];
  const byPath = new Map<string, EvidenceItem>();

  const add = (candidate: EvidenceItem) => {
    const existing = byPath.get(candidate.path);
    if (existing) {
      existing.servesClaims.push(...candidate.servesClaims);
      return;
    }
    byPath.set(candidate.path, candidate);
    items.push(candidate);
  };

  for (const claim of claims) {
    switch (claim.family) {
      case "market movement":
        add(
          item(
            "brief",
            {},
            `Price movement for the market claim: ${claim.text}`,
            claim.id,
          ),
        );
        break;
      case "network activity": {
        const chain = claim.subject ? CHAINS[claim.subject] : undefined;
        if (!chain) {
          refusals.push({ text: claim.text, reason: claim.testability, claimIds: [claim.id] });
          break;
        }
        add(
          item(
            "network",
            { chain: chain.slug },
            `Weekly activity metrics for the network claim: ${claim.text}`,
            claim.id,
            `${chain.name} network activity`,
          ),
        );
        break;
      }
      case "scheduled events":
        add(
          item(
            "event-risk",
            {},
            `Scheduled events for the next seven days, to test: ${claim.text}`,
            claim.id,
          ),
        );
        break;
      case "stablecoin control": {
        const lower = claim.text.toLowerCase();
        const wantsHistory =
          lower.includes("blacklist") || lower.includes("frozen") || lower.includes("freeze");
        add(
          item(
            wantsHistory ? "stablecoin-events" : "stablecoins",
            {},
            `Circle control facts for the stablecoin claim: ${claim.text}`,
            claim.id,
          ),
        );
        break;
      }
      case "coin research": {
        const coin = claim.subject ? RESEARCH_SLUGS[claim.subject] : undefined;
        if (!coin) {
          refusals.push({ text: claim.text, reason: claim.testability, claimIds: [claim.id] });
          break;
        }
        add(
          item(
            "research",
            { coin },
            `Sourced research brief for the coin claim: ${claim.text}`,
            claim.id,
          ),
        );
        break;
      }
      default:
        refusals.push({ text: claim.text, reason: claim.testability, claimIds: [claim.id] });
    }
  }

  // Respect the purchase limit and budget at plan time, cheapest proof
  // first is wrong here: keep claim order, refuse what does not fit.
  const kept: EvidenceItem[] = [];
  let total = 0;
  for (const candidate of items) {
    if (kept.length >= policy.maxPurchases) {
      refusals.push({
        text: candidate.title,
        reason: `Not bought. One claim may buy at most ${policy.maxPurchases} pieces of evidence.`,
        claimIds: [...candidate.servesClaims],
        evidenceTitle: candidate.title,
      });
      continue;
    }
    if (total + candidate.priceCents > policy.budgetCents) {
      refusals.push({
        text: candidate.title,
        reason: `Not bought. It costs ${candidate.priceCents} cents and would break the ${policy.budgetCents} cent budget.`,
        claimIds: [...candidate.servesClaims],
        evidenceTitle: candidate.title,
      });
      continue;
    }
    kept.push(candidate);
    total += candidate.priceCents;
  }

  return {
    items: kept,
    refusals,
    totalCents: total,
    budgetCents: policy.budgetCents,
    withinBudget: total <= policy.budgetCents,
  };
}
