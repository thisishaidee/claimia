import { analyseClaim } from "./claims.js";
import { toEvidenceResult } from "./evidence.js";
import { PaymentFailure, type PaymentClient } from "./payments.js";
import { DEFAULT_POLICY, planEvidence, type Policy } from "./policy.js";
import type { EvidenceResult, Receipt } from "./types.js";
import { judgeClaim } from "./verdicts.js";

export interface RunOptions {
  policy?: Policy;
  now?: Date;
  /** Called with the shopping list before any payment is attempted. */
  onShoppingList?: (receipt: Pick<Receipt, "shoppingList" | "mode">) => void;
}

/**
 * One full run: split the claim, show the shopping list, buy only what
 * the policy allows, stamp each part, and hand back the receipt.
 * A failed purchase never becomes a guessed verdict. It becomes a plain
 * not enough evidence stamp with the reason on the receipt.
 */
export async function runClaimia(
  rawClaim: string,
  client: PaymentClient,
  options: RunOptions = {},
): Promise<Receipt> {
  const policy = options.policy ?? DEFAULT_POLICY;
  const now = options.now ?? new Date();
  const claims = analyseClaim(rawClaim);
  const shoppingList = planEvidence(claims, policy);

  options.onShoppingList?.({ shoppingList, mode: client.mode });

  const evidenceByClaim = new Map<string, EvidenceResult>();
  const failureByClaim = new Map<string, string>();
  const purchases: Receipt["purchases"] = [];

  for (const item of shoppingList.items) {
    try {
      const outcome = await client.buy(item);
      purchases.push(outcome.purchase);
      const result = toEvidenceResult(item, outcome.data, outcome.purchase, now);
      for (const claimId of item.servesClaims) {
        evidenceByClaim.set(claimId, result);
      }
    } catch (error) {
      // If money may have moved, the purchase still belongs on the
      // receipt with its proof, even though the evidence is unusable.
      if (error instanceof PaymentFailure && error.purchase) {
        purchases.push(error.purchase);
      }
      const message =
        error instanceof Error ? error.message : "The purchase failed.";
      for (const claimId of item.servesClaims) {
        failureByClaim.set(claimId, message);
      }
    }
  }

  const verdicts = claims.map((claim) => {
    const verdict = judgeClaim(claim, evidenceByClaim);
    const failure = failureByClaim.get(claim.id);
    if (failure && verdict.stamp === "not enough evidence") {
      return {
        ...verdict,
        explanation: `Evidence for this part could not be bought. ${failure} Claimia leaves the stamp at not enough evidence rather than guessing.`,
      };
    }
    return verdict;
  });

  return {
    originalClaim: rawClaim,
    createdAt: now.toISOString(),
    mode: client.mode,
    shoppingList,
    purchases,
    verdicts,
    totalSpentCents: purchases.reduce((sum, p) => sum + p.priceCents, 0),
    budgetCents: policy.budgetCents,
  };
}
