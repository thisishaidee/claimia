import { describe, expect, it } from "vitest";
import { analyseClaim, splitClaim } from "../src/claims.js";
import { runClaimia } from "../src/engine.js";
import { MockPaymentClient } from "../src/payments.js";
import {
  planEvidence,
  PolicyRefusal,
  PurchaseGate,
} from "../src/policy.js";
import { renderHtmlReceipt, renderTerminalReceipt } from "../src/receipt.js";
import type { EvidenceItem } from "../src/types.js";

const DEMO =
  "Solana activity is collapsing, Bitcoin is already crashing, and a major event will shake the market this week.";

function item(overrides: Partial<EvidenceItem>): EvidenceItem {
  const path = overrides.path ?? "/api/x402/v1/brief";
  return {
    id: "brief",
    title: "Market brief",
    path,
    url: `https://www.blockchainiq.co${path}`,
    priceCents: 1,
    reason: "test",
    servesClaims: ["claim-1"],
    ...overrides,
  };
}

describe("claim splitting and routing", () => {
  it("splits the demo claim into three parts", () => {
    expect(splitClaim(DEMO)).toHaveLength(3);
  });

  it("routes each demo part to its family", () => {
    const claims = analyseClaim(DEMO);
    expect(claims.map((c) => c.family)).toEqual([
      "network activity",
      "market movement",
      "scheduled events",
    ]);
  });

  it("marks predictions and opinions as unsupported", () => {
    const claims = analyseClaim("Bitcoin will reach one million dollars next year");
    expect(claims[0].family).toBe("unsupported");
    expect(claims[0].predictive).toBe(true);
  });

  it("routes stablecoin control claims", () => {
    const claims = analyseClaim("Circle has paused USDC");
    expect(claims[0].family).toBe("stablecoin control");
  });

  it("routes research questions", () => {
    const claims = analyseClaim("What is Solana and who built it");
    expect(claims[0].family).toBe("coin research");
  });
});

describe("shopping list", () => {
  it("plans the demo evidence for nine cents inside the budget", () => {
    const list = planEvidence(analyseClaim(DEMO));
    expect(list.items.map((i) => i.id)).toEqual([
      "network",
      "brief",
      "event-risk",
    ]);
    expect(list.totalCents).toBe(9);
    expect(list.withinBudget).toBe(true);
  });

  it("refuses to buy evidence for a prediction", () => {
    const list = planEvidence(
      analyseClaim("Bitcoin will reach one million dollars next year"),
    );
    expect(list.items).toHaveLength(0);
    expect(list.refusals).toHaveLength(1);
  });

  it("buys shared evidence only once", () => {
    const list = planEvidence(
      analyseClaim("Bitcoin is crashing, Ethereum is dumping"),
    );
    expect(list.items).toHaveLength(1);
    expect(list.items[0].servesClaims).toHaveLength(2);
  });

  it("refuses what breaks the budget at plan time", () => {
    const list = planEvidence(analyseClaim(DEMO), {
      budgetCents: 5,
      maxPurchases: 3,
    });
    expect(list.totalCents).toBeLessThanOrEqual(5);
    expect(list.refusals.length).toBeGreaterThan(0);
  });
});

describe("purchase gate", () => {
  it("approves an approved purchase", () => {
    const gate = new PurchaseGate();
    expect(() => gate.approve(item({}))).not.toThrow();
  });

  it("refuses an unapproved endpoint", () => {
    const gate = new PurchaseGate();
    expect(() =>
      gate.approve(item({ path: "/api/x402/v1/brief-pro", priceCents: 50 })),
    ).toThrow(PolicyRefusal);
  });

  it("refuses a price that does not match the catalog", () => {
    const gate = new PurchaseGate();
    expect(() => gate.approve(item({ priceCents: 2 }))).toThrow(/Prices must match/);
  });

  it("refuses a duplicate purchase", () => {
    const gate = new PurchaseGate();
    gate.record(item({}));
    expect(() => gate.approve(item({}))).toThrow(/already bought/);
  });

  it("refuses purchases over budget", () => {
    const gate = new PurchaseGate({ budgetCents: 4, maxPurchases: 3 });
    gate.record(
      item({
        id: "network",
        title: "Solana network activity",
        path: "/api/x402/v1/network/solana-network",
        priceCents: 3,
      }),
    );
    expect(() =>
      gate.approve(
        item({
          id: "stablecoins",
          title: "Circle stablecoin snapshot",
          path: "/api/x402/v1/stablecoins",
          priceCents: 2,
        }),
      ),
    ).toThrow(/budget remains/);
  });

  it("refuses purchases past the purchase limit", () => {
    const gate = new PurchaseGate({ budgetCents: 100, maxPurchases: 1 });
    gate.record(item({}));
    expect(() =>
      gate.approve(
        item({
          id: "stablecoins",
          title: "Circle stablecoin snapshot",
          path: "/api/x402/v1/stablecoins",
          priceCents: 2,
        }),
      ),
    ).toThrow(/limit of 1 purchases/);
  });
});

describe("full mock run", () => {
  it("stamps the demo claim and spends nine simulated cents", async () => {
    const receipt = await runClaimia(DEMO, new MockPaymentClient(new PurchaseGate()));
    expect(receipt.mode).toBe("mock");
    expect(receipt.totalSpentCents).toBe(9);
    expect(receipt.purchases).toHaveLength(3);
    expect(receipt.verdicts.map((v) => v.stamp)).toEqual([
      "mixed",
      "supported",
      "mixed",
    ]);
    for (const verdict of receipt.verdicts) {
      expect(verdict.evidenceTitles.length).toBeGreaterThan(0);
      expect(verdict.confidence).toBeGreaterThan(0);
    }
  });

  it("turns a payment failure into not enough evidence, never a guess", async () => {
    const client = new MockPaymentClient(new PurchaseGate(), {}, new Set(["brief"]));
    const receipt = await runClaimia("Bitcoin is crashing", client);
    expect(receipt.purchases).toHaveLength(0);
    expect(receipt.verdicts[0].stamp).toBe("not enough evidence");
    expect(receipt.verdicts[0].explanation).toMatch(/could not be bought/);
  });

  it("drops confidence when evidence is stale", async () => {
    const fresh = await runClaimia(
      "Bitcoin is crashing",
      new MockPaymentClient(new PurchaseGate()),
    );
    const stale = await runClaimia(
      "Bitcoin is crashing",
      new MockPaymentClient(new PurchaseGate(), { stale: true }),
    );
    expect(stale.verdicts[0].confidence).toBeLessThan(fresh.verdicts[0].confidence);
    expect(stale.verdicts[0].explanation).toMatch(/confidence is reduced/);
  });

  it("contradicts a pause claim when the snapshot says not paused", async () => {
    const receipt = await runClaimia(
      "Circle has paused USDC",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(receipt.verdicts[0].stamp).toBe("contradicted");
  });

  it("supports a blacklist claim when control events list one", async () => {
    const receipt = await runClaimia(
      "Circle blacklisted more USDC wallets this month",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(receipt.verdicts[0].stamp).toBe("supported");
  });

  it("leaves research claims honestly unstamped", async () => {
    const receipt = await runClaimia(
      "What is Solana and who built it",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(receipt.verdicts[0].stamp).toBe("not enough evidence");
    expect(receipt.verdicts[0].explanation).toMatch(/Coin research brief/);
  });

  it("renders terminal and HTML receipts with stamps and total", async () => {
    const receipt = await runClaimia(DEMO, new MockPaymentClient(new PurchaseGate()));
    const terminal = renderTerminalReceipt(receipt);
    expect(terminal).toContain("CLAIMIA");
    expect(terminal).toContain("SUPPORTED");
    expect(terminal).toContain("$0.09");
    const html = renderHtmlReceipt(receipt);
    expect(html).toContain("CLAIMIA");
    expect(html).toContain("MIXED");
    expect(html).toContain("$0.09");
    expect(html).not.toContain("undefined");
  });

  it("shows the shopping list and budget in the HTML receipt", async () => {
    const receipt = await runClaimia(DEMO, new MockPaymentClient(new PurchaseGate()));
    const html = renderHtmlReceipt(receipt);
    expect(html).toContain("THE SHOPPING LIST");
    expect(html).toContain("THE STAMPS");
    expect(html).toContain("PAYMENT PROOF");
    expect(html).toContain("planned of $0.10 budget");
    expect(html).toContain("1 cent held back");
    expect(html).toContain("TOTAL SPENT");
  });

  it("keeps the HTML receipt self contained with no external assets", async () => {
    const receipt = await runClaimia(DEMO, new MockPaymentClient(new PurchaseGate()));
    const html = renderHtmlReceipt(receipt);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link/i);
    expect(html).not.toMatch(/src\s*=/i);
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).toContain('name="viewport"');
  });

  it("escapes claim text in the HTML receipt", async () => {
    const receipt = await runClaimia(
      "Bitcoin is crashing <script>alert(1)</script>",
      new MockPaymentClient(new PurchaseGate()),
    );
    const html = renderHtmlReceipt(receipt);
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
