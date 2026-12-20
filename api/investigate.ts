import { runClaimia } from "../src/engine.js";
import { MockPaymentClient } from "../src/payments.js";
import { DEFAULT_POLICY, PurchaseGate, type Policy } from "../src/policy.js";
import { receiptId } from "../src/receipt.js";
import type { Receipt } from "../src/types.js";

/**
 * Public web investigation endpoint.
 *
 * This is deliberately mock only. The public site holds no wallet, reads
 * no private key from the environment, and cannot be asked by a browser
 * to spend real money. Live x402 runs stay in the CLI, where the wallet
 * owner explicitly passes --live with their own dedicated wallet.
 *
 * The browser sends only a claim and a budget. It never sends verdicts,
 * purchases, transaction hashes or wallet details, and this handler
 * rejects those fields instead of trusting them as payment proof.
 */

export interface InvestigationRequest {
  claim: string;
  budgetCents: number;
  mode: "mock";
}

export interface InvestigationResponse {
  receiptId: string;
  receipt: Receipt;
}

const ALLOWED_FIELDS = new Set(["claim", "budgetCents", "mode"]);

export function parseInvestigationRequest(value: unknown): InvestigationRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Send a JSON object with claim, budgetCents and mode.");
  }
  const body = value as Record<string, unknown>;
  for (const field of Object.keys(body)) {
    if (!ALLOWED_FIELDS.has(field)) {
      throw new Error(
        `Unexpected field: ${field}. The browser may send only a claim, a budget and mock mode.`,
      );
    }
  }
  if (body.mode !== undefined && body.mode !== "mock") {
    throw new Error(
      "Live investigations are locked on the public site. Run live mode from the repository with your own dedicated wallet.",
    );
  }
  if (typeof body.claim !== "string") {
    throw new Error("Give Claimia a claim to investigate.");
  }
  const claim = body.claim.trim();
  if (claim.length < 12 || claim.length > 600) {
    throw new Error("Claims need between 12 and 600 characters.");
  }
  const budgetCents = body.budgetCents ?? DEFAULT_POLICY.budgetCents;
  if (
    !Number.isInteger(budgetCents) ||
    (budgetCents as number) < 1 ||
    (budgetCents as number) > 100
  ) {
    throw new Error("Budget must be a whole number of cents between 1 and 100.");
  }
  return { claim, budgetCents: budgetCents as number, mode: "mock" };
}

export async function runMockInvestigation(
  input: InvestigationRequest,
  now: Date = new Date(),
): Promise<InvestigationResponse> {
  const policy: Policy = {
    budgetCents: input.budgetCents,
    maxPurchases: DEFAULT_POLICY.maxPurchases,
  };
  const receipt = await runClaimia(
    input.claim,
    new MockPaymentClient(new PurchaseGate(policy)),
    { policy, now },
  );
  return { receiptId: receiptId(receipt), receipt };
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
  return json({ error: "Use POST to run a mock investigation." }, 405);
}

export async function POST(request: Request): Promise<Response> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return json({ error: "Send the investigation as JSON." }, 400);
  }
  try {
    const input = parseInvestigationRequest(value);
    return json(await runMockInvestigation(input));
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : "The investigation failed." },
      400,
    );
  }
}
