import { describe, expect, it } from "vitest";
import handler, {
  parseInvestigationRequest,
  runMockInvestigation,
} from "../api/investigate.js";

const DEMO =
  "Solana activity is collapsing, Bitcoin is already crashing, and a major event will shake the market this week.";

describe("public mock investigation API", () => {
  it("returns the actual engine Receipt object in mock mode", async () => {
    const result = await runMockInvestigation(
      { claim: DEMO, budgetCents: 10, mode: "mock" },
      new Date("2026-12-20T00:00:00.000Z"),
    );
    expect(result.receiptId).toMatch(/^RCP 20261220 [0-9A-F]{4}$/);
    expect(result.receipt.originalClaim).toBe(DEMO);
    expect(result.receipt.mode).toBe("mock");
    expect(result.receipt.shoppingList.items).toHaveLength(3);
    expect(result.receipt.purchases).toHaveLength(3);
    expect(result.receipt.totalSpentCents).toBe(9);
    expect(result.receipt.budgetCents).toBe(10);
    for (const purchase of result.receipt.purchases) {
      expect(purchase.mode).toBe("mock");
      expect(purchase.transaction).toBeNull();
      expect(purchase.payer).toBeNull();
    }
    expect(result.receipt.verdicts.map((verdict) => verdict.stamp)).toEqual([
      "mixed",
      "supported",
      "mixed",
    ]);
  });

  it("keeps refusals and missing evidence in the generated receipt", async () => {
    const result = await runMockInvestigation({
      claim: "Bitcoin will reach one million dollars next year",
      budgetCents: 10,
      mode: "mock",
    });
    expect(result.receipt.shoppingList.items).toHaveLength(0);
    expect(result.receipt.shoppingList.refusals).toHaveLength(1);
    expect(result.receipt.purchases).toHaveLength(0);
    expect(result.receipt.totalSpentCents).toBe(0);
    expect(result.receipt.verdicts[0].stamp).toBe("not enough evidence");
  });

  it("rejects live mode and client supplied payment proof", () => {
    expect(() =>
      parseInvestigationRequest({ claim: DEMO, budgetCents: 10, mode: "live" }),
    ).toThrow(/Live investigations are locked/);
    expect(() =>
      parseInvestigationRequest({
        claim: DEMO,
        budgetCents: 10,
        mode: "mock",
        transaction: `0x${"a".repeat(64)}`,
      }),
    ).toThrow(/Unexpected field: transaction/);
    expect(() =>
      parseInvestigationRequest({ claim: DEMO, budgetCents: 101, mode: "mock" }),
    ).toThrow(/between 1 and 100/);
  });

  it("serves POST only and returns JSON receipts", async () => {
    const get = await handler(new Request("https://claimia.test/api/investigate"));
    expect(get.status).toBe(405);

    const post = await handler(
      new Request("https://claimia.test/api/investigate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ claim: "Bitcoin is crashing", budgetCents: 10, mode: "mock" }),
      }),
    );
    expect(post.status).toBe(200);
    const body = (await post.json()) as {
      receipt: { mode: string; purchases: Array<{ transaction: string | null }> };
    };
    expect(body.receipt.mode).toBe("mock");
    expect(body.receipt.purchases[0].transaction).toBeNull();
  });
});
