import { createGateway, generateText, isStepCount, Output, tool } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import { analyseClaim } from "./claims.js";
import { runClaimia } from "./engine.js";
import type { PaymentClient } from "./payments.js";
import { DEFAULT_POLICY, planEvidence, type Policy } from "./policy.js";
import type { Receipt } from "./types.js";

/**
 * The Vercel AI SDK agent path.
 *
 * The model plans and explains. It does not decide verdicts and it cannot
 * widen the budget, the purchase limit or the evidence shelf. Those rules
 * live in the policy gate underneath the tools, so even a persuasive
 * model cannot spend outside them.
 */

const summarySchema = z.object({
  headline: z.string().describe("One plain sentence summary of the receipt"),
  stamps: z.array(
    z.object({
      claim: z.string(),
      stamp: z.enum(["supported", "contradicted", "mixed", "not enough evidence"]),
      confidence: z.number().min(0).max(100),
      evidence: z.string().describe("Named evidence behind the stamp"),
    }),
  ),
  totalSpentCents: z.number(),
  refusals: z.array(z.string()).describe("What the agent refused to buy and why"),
});

export type AgentSummary = z.infer<typeof summarySchema>;

export interface AgentResult {
  summary: AgentSummary;
  receipt: Receipt | null;
}

function resolveModel() {
  const modelId = process.env.CLAIMIA_MODEL ?? process.env.RECEIPTS_MODEL;
  if (process.env.AI_GATEWAY_API_KEY) {
    const gateway = createGateway({ apiKey: process.env.AI_GATEWAY_API_KEY });
    return gateway(modelId ?? "anthropic/claude-sonnet-5.5");
  }
  if (process.env.OPENAI_API_KEY) {
    const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
    return openai(modelId ?? "gpt-5");
  }
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return google(modelId ?? "gemini-3.5-flash-lite");
  }
  throw new Error(
    "The agent path needs model access. Set AI_GATEWAY_API_KEY for Vercel AI Gateway, OPENAI_API_KEY for OpenAI, or GOOGLE_GENERATIVE_AI_API_KEY for the Gemini free tier, and optionally CLAIMIA_MODEL. The demo command needs no model key at all.",
  );
}

export async function runAgent(
  rawClaim: string,
  client: PaymentClient,
  policy: Policy = DEFAULT_POLICY,
): Promise<AgentResult> {
  let receipt: Receipt | null = null;
  let bought = false;

  const tools = {
    planEvidence: tool({
      description:
        "Split the claim, route each part and return the evidence shopping list with prices, budget and refusals. Always call this before buying.",
      inputSchema: z.object({ claim: z.string() }),
      execute: async ({ claim }) => {
        const claims = analyseClaim(claim);
        const list = planEvidence(claims, policy);
        return {
          parts: claims.map((c) => ({
            text: c.text,
            family: c.family,
            testability: c.testability,
          })),
          shoppingList: list.items.map((i) => ({
            title: i.title,
            path: i.path,
            priceCents: i.priceCents,
            reason: i.reason,
          })),
          refusals: list.refusals,
          totalCents: list.totalCents,
          budgetCents: list.budgetCents,
        };
      },
    }),
    buyEvidenceAndJudge: tool({
      description:
        "Buy the planned evidence through x402 inside the hard budget and return deterministic stamps with named evidence. Call at most once.",
      inputSchema: z.object({ claim: z.string() }),
      execute: async ({ claim }) => {
        if (bought) {
          return { error: "Evidence was already bought for this claim. Claimia never pays twice." };
        }
        bought = true;
        receipt = await runClaimia(claim, client, { policy });
        return {
          mode: receipt.mode,
          purchases: receipt.purchases,
          verdicts: receipt.verdicts.map((v) => ({
            claim: v.claim.text,
            stamp: v.stamp,
            confidence: v.confidence,
            explanation: v.explanation,
            evidence: v.evidenceTitles,
          })),
          refusals: receipt.shoppingList.refusals,
          totalSpentCents: receipt.totalSpentCents,
        };
      },
    }),
  };

  const { output } = await generateText({
    model: resolveModel(),
    instructions: [
      "You are Claimia, an agent that tests loud crypto claims by buying evidence through x402.",
      "First call planEvidence. Then call buyEvidenceAndJudge once.",
      "Report the stamps exactly as the tools return them. Never upgrade a stamp, never invent evidence, and name the evidence behind every stamp.",
      "Predictions and opinions stay at not enough evidence. Say plainly what was refused and why.",
      "Write without dashes or hyphens. Use colons, commas and full stops.",
    ].join(" "),
    prompt: `Test this claim: ${rawClaim}`,
    tools,
    output: Output.object({ schema: summarySchema }),
    stopWhen: isStepCount(6),
  });

  return { summary: output, receipt };
}
