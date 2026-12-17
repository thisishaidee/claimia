import {
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from "@x402/core/http";
import { describe, expect, it } from "vitest";
import { PAYMENT_ASSET, PAYMENT_NETWORK, PAY_TO } from "../src/catalog.js";
import { LiveX402PaymentClient, PaymentFailure } from "../src/payments.js";
import { PolicyRefusal, PurchaseGate } from "../src/policy.js";
import type { EvidenceItem } from "../src/types.js";

// A throwaway key built in code for offline signing tests only.
// It holds nothing and must never be funded or reused.
const TEST_KEY = `0x${"11".repeat(32)}`;

const briefItem: EvidenceItem = {
  id: "brief",
  title: "Market brief",
  url: "https://www.blockchainiq.co/api/x402/v1/brief",
  path: "/api/x402/v1/brief",
  priceCents: 1,
  reason: "test",
  servesClaims: ["claim-1"],
};

function paymentRequired(amount: string, payTo: string = PAY_TO): Response {
  const header = encodePaymentRequiredHeader({
    x402Version: 2,
    resource: { url: briefItem.url, description: "Market brief", mimeType: "application/json" },
    accepts: [
      {
        scheme: "exact",
        network: PAYMENT_NETWORK,
        asset: PAYMENT_ASSET,
        amount,
        payTo,
        maxTimeoutSeconds: 60,
        extra: { name: "USD Coin", version: "2" },
      },
    ],
  } as Parameters<typeof encodePaymentRequiredHeader>[0]);
  return new Response(JSON.stringify({ error: "payment required" }), {
    status: 402,
    headers: { "PAYMENT-REQUIRED": header, "content-type": "application/json" },
  });
}

describe("live x402 client safety", () => {
  it("refuses before signing when the price does not match the catalog", async () => {
    let calls = 0;
    const fakeFetch = (async () => {
      calls += 1;
      return paymentRequired("50000"); // five cents, not the approved one cent
    }) as typeof fetch;
    const client = new LiveX402PaymentClient(new PurchaseGate(), TEST_KEY, fakeFetch);
    await expect(client.buy(briefItem)).rejects.toThrow(PolicyRefusal);
    expect(calls).toBe(1); // preflight only, the wallet never signed
  });

  it("refuses before signing when the receiving address is wrong", async () => {
    const fakeFetch = (async () =>
      paymentRequired("10000", "0x000000000000000000000000000000000000dEaD")) as typeof fetch;
    const client = new LiveX402PaymentClient(new PurchaseGate(), TEST_KEY, fakeFetch);
    await expect(client.buy(briefItem)).rejects.toThrow(/Refused before signing/);
  });

  it("completes the full paid flow against a simulated seller", async () => {
    let calls = 0;
    const fakeFetch = (async (input: string | Request, init?: RequestInit) => {
      calls += 1;
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      const signature =
        headers.get("PAYMENT-SIGNATURE") ?? headers.get("X-PAYMENT");
      if (!signature) return paymentRequired("10000");
      const settlement = encodePaymentResponseHeader({
        success: true,
        transaction: `0x${"ab".repeat(32)}`,
        network: PAYMENT_NETWORK,
        payer: "0x1111111111111111111111111111111111111111",
      } as Parameters<typeof encodePaymentResponseHeader>[0]);
      return new Response(
        JSON.stringify({ source: "Blockchain IQ", data: { asOf: new Date().toISOString(), coins: [] } }),
        {
          status: 200,
          headers: { "PAYMENT-RESPONSE": settlement, "content-type": "application/json" },
        },
      );
    }) as typeof fetch;
    const gate = new PurchaseGate();
    const client = new LiveX402PaymentClient(gate, TEST_KEY, fakeFetch);
    const outcome = await client.buy(briefItem);
    expect(outcome.purchase.mode).toBe("live");
    expect(outcome.purchase.transaction).toBe(`0x${"ab".repeat(32)}`);
    expect(gate.spent).toBe(1);
    expect(calls).toBeGreaterThanOrEqual(3); // preflight, price ask, paid retry
  });

  it("stops plainly when the seller does not ask for payment", async () => {
    const fakeFetch = (async () =>
      new Response("{}", { status: 200 })) as typeof fetch;
    const client = new LiveX402PaymentClient(new PurchaseGate(), TEST_KEY, fakeFetch);
    await expect(client.buy(briefItem)).rejects.toThrow(PaymentFailure);
  });

  it("rejects a malformed wallet key with a clear message", () => {
    expect(
      () => new LiveX402PaymentClient(new PurchaseGate(), "not a key"),
    ).toThrow(/dedicated wallet/);
  });
});
