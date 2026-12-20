import { analyseClaim } from "../src/claims.js";
import { DEFAULT_POLICY, planEvidence, type Policy } from "../src/policy.js";
import type { ShoppingList, SubClaim } from "../src/types.js";
import {
  parseInvestigationRequest,
  type InvestigationRequest,
} from "./investigate.js";

/**
 * Public evidence plan endpoint.
 *
 * The browser must not split or route claims itself. This endpoint runs
 * the same analyseClaim and planEvidence functions the investigation
 * engine uses, so the workspace and evidence previews show the exact
 * shopping list, refusals and total the mock investigation will use.
 * It buys nothing, holds no wallet and accepts mock mode only.
 */

export interface PlanBreakdownEntry {
  claimId: string;
  text: string;
  status: "Planned" | "Shared" | "Held back" | "Refused";
  evidenceTitle: string | null;
  evidenceId: string | null;
  priceCents: number;
  note: string;
}

export interface PlanResponse {
  mode: "mock";
  claim: string;
  budgetCents: number;
  claims: SubClaim[];
  shoppingList: ShoppingList;
  breakdown: PlanBreakdownEntry[];
}

export function buildMockPlan(input: InvestigationRequest): PlanResponse {
  const policy: Policy = {
    budgetCents: input.budgetCents,
    maxPurchases: DEFAULT_POLICY.maxPurchases,
  };
  const claims = analyseClaim(input.claim);
  const shoppingList = planEvidence(claims, policy);
  const breakdown = claims.map((claim): PlanBreakdownEntry => {
    const item = shoppingList.items.find((candidate) =>
      candidate.servesClaims.includes(claim.id),
    );
    if (item) {
      const shared = item.servesClaims[0] !== claim.id;
      return {
        claimId: claim.id,
        text: claim.text,
        status: shared ? "Shared" : "Planned",
        evidenceTitle: item.title,
        evidenceId: item.id,
        priceCents: shared ? 0 : item.priceCents,
        note: shared
          ? "Shared evidence. Claimia would buy it once for this run."
          : item.reason,
      };
    }
    const refusal = shoppingList.refusals.find((candidate) =>
      candidate.claimIds?.includes(claim.id),
    );
    const heldBack = Boolean(refusal?.evidenceTitle);
    return {
      claimId: claim.id,
      text: claim.text,
      status: heldBack ? "Held back" : "Refused",
      evidenceTitle: refusal?.evidenceTitle ?? null,
      evidenceId: null,
      priceCents: 0,
      note: refusal?.reason ?? claim.testability,
    };
  });
  return {
    mode: "mock",
    claim: input.claim,
    budgetCents: input.budgetCents,
    claims,
    shoppingList,
    breakdown,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function GET(): Promise<Response> {
  return json({ error: "Use POST to build a mock evidence plan." }, 405);
}

export async function POST(request: Request): Promise<Response> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return json({ error: "Send the evidence plan request as JSON." }, 400);
  }
  try {
    return json(buildMockPlan(parseInvestigationRequest(value)));
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : "The evidence plan failed." },
      400,
    );
  }
}
