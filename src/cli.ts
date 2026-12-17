#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runClaimia } from "./engine.js";
import {
  LiveX402PaymentClient,
  MockPaymentClient,
  type PaymentClient,
} from "./payments.js";
import { DEFAULT_POLICY, PurchaseGate, type Policy } from "./policy.js";
import {
  renderHtmlReceipt,
  renderShoppingList,
  renderTerminalReceipt,
} from "./receipt.js";

export const DEMO_CLAIM =
  "Solana activity is collapsing, Bitcoin is already crashing, and a major event will shake the market this week.";

const HELP = `Claimia. Paste the claim. Watch the agent buy the evidence. Keep the receipt.

Commands:
  npm run demo                 Run the prepared demo claim in mock mode.
  npm run demo -- --live       Run the demo with real USDC on Base.
  npm run check -- "claim"     Test your own claim in mock mode.
  npm run check -- "claim" --live
  npm run agent -- "claim"     Vercel AI SDK agent path. Needs a model key.

Options:
  --live            Spend real USDC. Needs CLAIMIA_WALLET_PRIVATE_KEY.
  --budget <cents>  Budget cap in cents. Default 10, hard maximum 100.
  --out <folder>    Where receipt.html and receipt.txt are written.

Mock mode is the default and never moves money. Live mode is always an
explicit choice, never an accident of configuration.`;

interface Args {
  command: string;
  claim: string;
  live: boolean;
  budgetCents: number;
  outDir: string;
}

function parseArgs(argv: string[]): Args {
  const [command = "help", ...rest] = argv;
  let claim = "";
  let live = false;
  let budgetCents = DEFAULT_POLICY.budgetCents;
  let outDir = ".";
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--live") live = true;
    else if (arg === "--budget") {
      const value = rest[++i];
      if (value === undefined) throw new Error("--budget needs a value in cents, for example --budget 10.");
      budgetCents = Number(value);
    } else if (arg === "--out") {
      const value = rest[++i];
      if (value === undefined) throw new Error("--out needs a folder, for example --out claimia-out.");
      outDir = value;
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown option: ${arg}. Run npm run demo -- --help for the options Claimia understands.`);
    } else claim = claim ? `${claim} ${arg}` : arg;
  }
  if (!Number.isInteger(budgetCents) || budgetCents < 1 || budgetCents > 100) {
    throw new Error("Budget must be a whole number of cents between 1 and 100.");
  }
  return { command, claim, live, budgetCents, outDir };
}

function makeClient(live: boolean, policy: Policy): PaymentClient {
  const gate = new PurchaseGate(policy);
  if (!live) return new MockPaymentClient(gate);
  const key = process.env.CLAIMIA_WALLET_PRIVATE_KEY ?? process.env.RECEIPTS_WALLET_PRIVATE_KEY;
  if (!key) {
    throw new Error(
      "Live mode needs CLAIMIA_WALLET_PRIVATE_KEY set in your environment. Use a dedicated wallet holding a tiny amount of USDC on Base. Never commit the key and never paste it into chat.",
    );
  }
  return new LiveX402PaymentClient(gate, key);
}

async function writeReceiptFiles(
  outDir: string,
  receipt: Awaited<ReturnType<typeof runClaimia>>,
): Promise<void> {
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, "receipt.html"), renderHtmlReceipt(receipt));
  await writeFile(join(outDir, "receipt.txt"), renderTerminalReceipt(receipt) + "\n");
}

async function main(): Promise<void> {
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  if (!Number.isFinite(nodeMajor) || nodeMajor < 22) {
    console.error(
      `Claimia needs Node 22 or newer. You are running Node ${process.versions.node}. Install a current Node from https://nodejs.org and run the command again.`,
    );
    process.exitCode = 1;
    return;
  }
  const args = parseArgs(process.argv.slice(2));
  if (args.command === "help" || args.command === "--help") {
    console.log(HELP);
    return;
  }

  const policy: Policy = {
    budgetCents: args.budgetCents,
    maxPurchases: DEFAULT_POLICY.maxPurchases,
  };
  const client = makeClient(args.live, policy);

  if (args.command === "agent") {
    const claim = args.claim || DEMO_CLAIM;
    const { runAgent } = await import("./agent.js");
    const { summary, receipt } = await runAgent(claim, client, policy);
    console.log(summary.headline);
    for (const stamp of summary.stamps) {
      console.log(`  [${stamp.stamp.toUpperCase()}] ${stamp.claim} (confidence ${stamp.confidence} of 100, evidence: ${stamp.evidence})`);
    }
    console.log(`Total spent: ${summary.totalSpentCents} cents.`);
    for (const refusal of summary.refusals) console.log(`Refused: ${refusal}`);
    if (receipt) {
      await writeReceiptFiles(args.outDir, receipt);
      console.log(`Receipt written to ${join(args.outDir, "receipt.html")}`);
    }
    return;
  }

  if (args.command !== "demo" && args.command !== "check") {
    console.error(`Unknown command: ${args.command}\n\n${HELP}`);
    process.exitCode = 1;
    return;
  }

  const claim = args.command === "demo" ? DEMO_CLAIM : args.claim;
  if (!claim) {
    console.error('Give Claimia a claim, for example: npm run check -- "Bitcoin is crashing"');
    process.exitCode = 1;
    return;
  }

  const receipt = await runClaimia(claim, client, {
    policy,
    onShoppingList: ({ shoppingList, mode }) => {
      console.log(renderShoppingList(shoppingList, mode));
      console.log("");
    },
  });
  console.log(renderTerminalReceipt(receipt));
  await writeReceiptFiles(args.outDir, receipt);
  console.log("");
  console.log(`Shareable receipt written to ${join(args.outDir, "receipt.html")}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
