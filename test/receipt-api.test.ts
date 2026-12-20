import { describe, expect, it } from "vitest";
import {
  GET,
  POST,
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
    const get = await GET();
    expect(get.status).toBe(405);

    const post = await POST(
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

import { buildMockPlan, GET as planGET, POST as planPOST } from "../api/plan.js";

describe("public mock evidence plan API", () => {
  it("uses the engine plan exactly, including former browser divergence cases", async () => {
    const cases = [
      "USDT reserves are being frozen by the issuer",
      "Solana activity is collapsing and Ethereum activity is collapsing",
      "This token protocol is interesting and worth checking today",
      DEMO,
    ];
    for (const claim of cases) {
      const input = { claim, budgetCents: 10, mode: "mock" as const };
      const plan = buildMockPlan(input);
      const investigation = await runMockInvestigation(input, new Date("2026-12-20T00:00:00.000Z"));
      expect(plan.shoppingList).toEqual(investigation.receipt.shoppingList);
      expect(plan.breakdown).toHaveLength(plan.claims.length);
      expect(plan.breakdown.reduce((sum, entry) => sum + entry.priceCents, 0)).toBe(plan.shoppingList.totalCents);
    }
    const twoChains = buildMockPlan({
      claim: "Solana activity is collapsing and Ethereum activity is collapsing",
      budgetCents: 10,
      mode: "mock",
    });
    expect(twoChains.shoppingList.items.map((item) => item.title)).toEqual([
      "Solana network activity",
      "Ethereum network activity",
    ]);
  });

  it("rejects invalid claims, budgets, modes and extra fields without a receipt", async () => {
    const invalid: unknown[] = [
      null,
      [],
      { budgetCents: 10, mode: "mock" },
      { claim: 42, budgetCents: 10, mode: "mock" },
      { claim: "short", budgetCents: 10, mode: "mock" },
      { claim: "x".repeat(601), budgetCents: 10, mode: "mock" },
      { claim: DEMO, mode: "mock" },
      { claim: DEMO, budgetCents: null, mode: "mock" },
      { claim: DEMO, budgetCents: 0, mode: "mock" },
      { claim: DEMO, budgetCents: -1, mode: "mock" },
      { claim: DEMO, budgetCents: 1.5, mode: "mock" },
      { claim: DEMO, budgetCents: "10", mode: "mock" },
      { claim: DEMO, budgetCents: 101, mode: "mock" },
      { claim: DEMO, budgetCents: 10 },
      { claim: DEMO, budgetCents: 10, mode: "live" },
      { claim: DEMO, budgetCents: 10, mode: "mock", payer: "0xabc" },
    ];
    for (const body of invalid) {
      expect(() => parseInvestigationRequest(body)).toThrow();
      const response = await POST(new Request("https://claimia.test/api/investigate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }));
      expect(response.status).toBe(400);
      const parsed = await response.json() as Record<string, unknown>;
      expect(parsed.error).toBeTypeOf("string");
      expect(parsed).not.toHaveProperty("receipt");
      expect(parsed).not.toHaveProperty("receiptId");
    }
  });

  it("rejects invalid JSON and serves plan POST only", async () => {
    for (const handler of [POST, planPOST]) {
      const response = await handler(new Request("https://claimia.test/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not json",
      }));
      expect(response.status).toBe(400);
      const parsed = await response.json() as Record<string, unknown>;
      expect(parsed).not.toHaveProperty("receipt");
      expect(parsed).not.toHaveProperty("shoppingList");
    }
    expect((await planGET()).status).toBe(405);
    const ok = await planPOST(new Request("https://claimia.test/api/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ claim: DEMO, budgetCents: 10, mode: "mock" }),
    }));
    expect(ok.status).toBe(200);
    const plan = await ok.json() as { shoppingList: { totalCents: number } };
    expect(plan.shoppingList.totalCents).toBe(9);
  });
});
