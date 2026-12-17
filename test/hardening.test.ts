import { describe, expect, it } from "vitest";
import { analyseClaim, splitClaim } from "../src/claims.js";
import { runClaimia } from "../src/engine.js";
import { MockPaymentClient } from "../src/payments.js";
import { planEvidence, PolicyRefusal, PurchaseGate } from "../src/policy.js";
import type { EvidenceItem } from "../src/types.js";

function item(overrides: Partial<EvidenceItem>): EvidenceItem {
  return {
    id: "brief",
    title: "Market brief",
    url: "https://www.blockchainiq.co/api/x402/v1/brief",
    path: "/api/x402/v1/brief",
    priceCents: 1,
    reason: "test",
    servesClaims: ["claim-1"],
    ...overrides,
  };
}

describe("natural phrasing routing", () => {
  it("splits lowercase claims joined by and", () => {
    const parts = splitClaim("btc is crashing and eth is dumping");
    expect(parts).toHaveLength(2);
    expect(analyseClaim("btc is crashing and eth is dumping").map((c) => c.family)).toEqual([
      "market movement",
      "market movement",
    ]);
  });

  it("keeps a research question in one part", () => {
    expect(splitClaim("What is Solana and who built it")).toHaveLength(1);
  });

  it("routes slang market claims", () => {
    expect(analyseClaim("ETH is pumping hard today")[0].family).toBe("market movement");
    expect(analyseClaim("BTC just dumped")[0].family).toBe("market movement");
    expect(analyseClaim("Is Bitcoin crashing?")[0].family).toBe("market movement");
  });

  it("routes activity claims for the full chain list", () => {
    expect(analyseClaim("Optimism transactions are falling")[0].family).toBe("network activity");
    expect(analyseClaim("Tezos active addresses are rising")[0].family).toBe("network activity");
    const list = planEvidence(analyseClaim("Solana activity is collapsing"));
    expect(list.items[0].path).toBe("/api/x402/v1/network/solana-network");
  });

  it("refuses future moves and opinions before buying", () => {
    expect(analyseClaim("Solana activity will collapse")[0].family).toBe("unsupported");
    expect(analyseClaim("Bitcoin will crash tomorrow")[0].family).toBe("unsupported");
    expect(analyseClaim("USDC is a scam")[0].family).toBe("unsupported");
    expect(analyseClaim("Solana is the best chain")[0].family).toBe("unsupported");
    expect(planEvidence(analyseClaim("USDC is a scam")).items).toHaveLength(0);
  });

  it("refuses price claims the brief cannot price, with the reason", () => {
    const claim = analyseClaim("Arbitrum is crashing")[0];
    expect(claim.family).toBe("unsupported");
    expect(claim.testability).toMatch(/only prices Bitcoin/);
  });

  it("routes research for verified slugs only", () => {
    const list = planEvidence(analyseClaim("Tell me about Chainlink"));
    expect(list.items[0].path).toBe("/api/x402/v1/research/link");
  });

  it("captures negation and stated size", () => {
    const negated = analyseClaim("Bitcoin is not crashing")[0];
    expect(negated.negated).toBe(true);
    const sized = analyseClaim("Bitcoin is down 10 percent today")[0];
    expect(sized.claimedPercent).toBe(10);
  });
});

describe("verdict honesty", () => {
  it("reads a negated claim in reverse", async () => {
    const receipt = await runClaimia(
      "Bitcoin is not crashing",
      new MockPaymentClient(new PurchaseGate()),
    );
    // Mock brief has Bitcoin down 6.4 percent, so "not crashing" fails.
    expect(receipt.verdicts[0].stamp).toBe("contradicted");
    expect(receipt.verdicts[0].explanation).toMatch(/read in reverse/);
  });

  it("judges a stated size against the actual size", async () => {
    const close = await runClaimia(
      "Bitcoin is down 6 percent today",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(close.verdicts[0].stamp).toBe("supported");
    const overstated = await runClaimia(
      "Bitcoin is down 40 percent today",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(overstated.verdicts[0].stamp).toBe("mixed");
    expect(overstated.verdicts[0].explanation).toMatch(/well short/);
  });

  it("judges a named event against that event", async () => {
    const cpi = await runClaimia(
      "CPI is coming this week",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(cpi.verdicts[0].stamp).toBe("supported");
    const jobs = await runClaimia(
      "The jobs report lands this week",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(jobs.verdicts[0].stamp).toBe("contradicted");
  });

  it("settles stablecoin supply direction", async () => {
    const receipt = await runClaimia(
      "USDC supply is shrinking",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(receipt.verdicts[0].stamp).toBe("supported");
  });

  it("quotes research excerpts without faking a stamp", async () => {
    const receipt = await runClaimia(
      "Who founded Solana",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(receipt.verdicts[0].stamp).toBe("not enough evidence");
    expect(receipt.verdicts[0].explanation).toMatch(/Anatoly Yakovenko/);
  });

  it("does not stamp directionless activity claims", async () => {
    const receipt = await runClaimia(
      "Solana activity changed this week",
      new MockPaymentClient(new PurchaseGate()),
    );
    expect(receipt.verdicts[0].stamp).toBe("not enough evidence");
  });
});

describe("gate hardening", () => {
  it("refuses a purchase address on another host", () => {
    const gate = new PurchaseGate();
    expect(() =>
      gate.approve(item({ url: "https://example.com/api/x402/v1/brief" })),
    ).toThrow(/only pays the catalog host/);
  });

  it("refuses a name that does not match the path", () => {
    const gate = new PurchaseGate();
    expect(() => gate.approve(item({ id: "research" }))).toThrow(/Names must match/);
  });

  it("refuses unknown network parameters", () => {
    const gate = new PurchaseGate();
    expect(() =>
      gate.approve(
        item({
          id: "network",
          title: "Solana network activity",
          url: "https://www.blockchainiq.co/api/x402/v1/network/solana",
          path: "/api/x402/v1/network/solana",
          priceCents: 3,
        }),
      ),
    ).toThrow(PolicyRefusal);
  });

  it("refuses impossible policies", () => {
    expect(() => new PurchaseGate({ budgetCents: 0, maxPurchases: 3 })).toThrow(PolicyRefusal);
    expect(() => new PurchaseGate({ budgetCents: 10, maxPurchases: 9 })).toThrow(PolicyRefusal);
  });
});
