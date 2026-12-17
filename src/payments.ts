import { wrapFetchWithPayment, x402Client, decodePaymentResponseHeader } from "@x402/fetch";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";
import {
  ATOMIC_UNITS_PER_CENT,
  PAYMENT_ASSET,
  PAYMENT_NETWORK,
  PAYMENT_NETWORK_NAME,
  PAY_TO,
} from "./catalog.js";
import { mockEvidence, type FixtureOptions } from "./fixtures.js";
import { PolicyRefusal, PurchaseGate } from "./policy.js";
import type { EvidenceItem, PurchaseRecord } from "./types.js";

export interface PaymentOutcome {
  data: unknown;
  purchase: PurchaseRecord;
}

export interface PaymentClient {
  readonly mode: "mock" | "live";
  buy(item: EvidenceItem): Promise<PaymentOutcome>;
}

export class PaymentFailure extends Error {
  /**
   * Set when money may already have moved, so the receipt can still show
   * the purchase and its proof instead of hiding the spend.
   */
  purchase: PurchaseRecord | null = null;

  constructor(message: string) {
    super(message);
    this.name = "PaymentFailure";
  }
}

const PREFLIGHT_TIMEOUT_MS = 15_000;
const PAID_TIMEOUT_MS = 180_000;

/** Free simulated payments for development, tests and the judge preview. */
export class MockPaymentClient implements PaymentClient {
  readonly mode = "mock" as const;

  constructor(
    private readonly gate: PurchaseGate,
    private readonly fixtureOptions: FixtureOptions = {},
    private readonly failFor: Set<string> = new Set(),
  ) {}

  async buy(item: EvidenceItem): Promise<PaymentOutcome> {
    this.gate.approve(item);
    if (this.failFor.has(item.id)) {
      throw new PaymentFailure(
        `Simulated payment failure for ${item.title}. No money moved.`,
      );
    }
    this.gate.record(item);
    return {
      data: mockEvidence(item.id, item.path, this.fixtureOptions),
      purchase: {
        evidenceId: item.id,
        title: item.title,
        path: item.path,
        priceCents: item.priceCents,
        mode: "mock",
        transaction: null,
        network: PAYMENT_NETWORK_NAME,
        payer: null,
      },
    };
  }
}

/**
 * Live x402 payments in USDC on Base.
 *
 * Safety is layered:
 * 1. The purchase gate checks the allowlist, price, budget, purchase
 *    limit and duplicates before anything else happens.
 * 2. An unpaid preflight request reads the PAYMENT-REQUIRED header and
 *    verifies network, asset, receiving address and exact amount.
 * 3. A payment policy inside the x402 client filters out any payment
 *    requirement that does not match the verified terms, so the wallet
 *    can only sign the exact purchase that was approved.
 */
export class LiveX402PaymentClient implements PaymentClient {
  readonly mode = "live" as const;
  private readonly account;

  constructor(
    private readonly gate: PurchaseGate,
    privateKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    const cleaned = privateKey.trim();
    const normalized = /^[0-9a-fA-F]{64}$/.test(cleaned)
      ? `0x${cleaned}`
      : cleaned;
    if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) {
      throw new PaymentFailure(
        "The wallet key in CLAIMIA_WALLET_PRIVATE_KEY does not look like a private key. Use a dedicated wallet with a tiny USDC balance, never a main wallet.",
      );
    }
    this.account = privateKeyToAccount(normalized as `0x${string}`);
  }

  get payerAddress(): string {
    return this.account.address;
  }

  private expectedAtomic(item: EvidenceItem): bigint {
    return BigInt(item.priceCents) * ATOMIC_UNITS_PER_CENT;
  }

  private termsMatch(
    req: { scheme: string; network: string; asset: string; amount: string; payTo: string },
    item: EvidenceItem,
  ): boolean {
    let amount: bigint;
    try {
      amount = BigInt(req.amount);
    } catch {
      return false;
    }
    return (
      req.scheme === "exact" &&
      req.network === PAYMENT_NETWORK &&
      req.asset.toLowerCase() === PAYMENT_ASSET.toLowerCase() &&
      req.payTo.toLowerCase() === PAY_TO.toLowerCase() &&
      amount === this.expectedAtomic(item)
    );
  }

  async buy(item: EvidenceItem): Promise<PaymentOutcome> {
    this.gate.approve(item);

    // Preflight: ask the price without paying, and verify every term.
    let preflight: Response;
    try {
      preflight = await this.fetchImpl(item.url, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(PREFLIGHT_TIMEOUT_MS),
      });
    } catch (error) {
      throw new PaymentFailure(
        `Could not reach ${item.title} for a price check. No money moved. Check your connection and try again. ${error instanceof Error ? error.message : ""}`,
      );
    }
    if (preflight.status !== 402) {
      throw new PaymentFailure(
        `${item.title} answered ${preflight.status} instead of asking for payment. Claimia stops rather than guessing. No money moved.`,
      );
    }
    const requiredHeader = preflight.headers.get("PAYMENT-REQUIRED");
    if (!requiredHeader) {
      throw new PaymentFailure(
        `${item.title} asked for payment without naming its terms. Claimia refuses to sign blind. No money moved.`,
      );
    }
    let required: ReturnType<typeof decodePaymentRequiredHeader>;
    try {
      required = decodePaymentRequiredHeader(requiredHeader);
    } catch {
      throw new PaymentFailure(
        `${item.title} sent payment terms Claimia could not read. Claimia refuses to sign blind. No money moved.`,
      );
    }
    const accepted = required.accepts.find((req) => this.termsMatch(req, item));
    if (!accepted) {
      const seen = required.accepts
        .map((r) => `${r.scheme} on ${r.network} for ${r.amount} atomic units to ${r.payTo}`)
        .join("; ");
      throw new PolicyRefusal(
        `Refused before signing. ${item.title} was approved at ${item.priceCents} cents in USDC on Base to the catalog address, but the payment terms offered were: ${seen || "none"}. No money moved.`,
      );
    }

    // Paid request. The policy filter repeats the term check inside the
    // x402 client, so a price change between preflight and signing is
    // still refused before the wallet signs.
    const client = new x402Client()
      .register(PAYMENT_NETWORK, new ExactEvmScheme(this.account))
      .registerPolicy((_version, requirements) =>
        requirements.filter((req) => this.termsMatch(req, item)),
      )
      .setSpendControls({
        maxAmountPerPayment: `$${(item.priceCents / 100).toFixed(2)}`,
      });
    const fetchWithPay = wrapFetchWithPayment(this.fetchImpl, client);

    const recordFor = (
      transaction: string | null,
      payer: string | null,
    ): PurchaseRecord => ({
      evidenceId: item.id,
      title: item.title,
      path: item.path,
      priceCents: item.priceCents,
      mode: "live",
      transaction,
      network: PAYMENT_NETWORK_NAME,
      payer,
    });

    let response: Response;
    try {
      response = await fetchWithPay(item.url, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(PAID_TIMEOUT_MS),
      });
    } catch (error) {
      // A timeout here is ambiguous: the authorisation may already have
      // settled. Say so plainly and never retry automatically.
      const failure = new PaymentFailure(
        `Payment for ${item.title} did not complete cleanly. Do not retry yet. First check the dedicated wallet on Base: if ${item.priceCents} cents in USDC left the wallet, the payment settled and a retry would pay twice. ${error instanceof Error ? error.message : ""}`,
      );
      failure.purchase = recordFor(null, this.account.address);
      this.gate.record(item);
      throw failure;
    }

    let transaction: string | null = null;
    let payer: string | null = this.account.address;
    let settlementFailed: string | null = null;
    const responseHeader = response.headers.get("PAYMENT-RESPONSE");
    if (responseHeader) {
      try {
        const settlement = decodePaymentResponseHeader(responseHeader);
        transaction = settlement.transaction || null;
        payer = settlement.payer ?? payer;
        if (!settlement.success) {
          settlementFailed = settlement.errorReason ?? "unknown reason";
        }
      } catch {
        // A malformed settlement header should not hide good evidence,
        // but the receipt will show that proof is missing.
        transaction = null;
      }
    }

    if (!response.ok || settlementFailed) {
      const failure = new PaymentFailure(
        settlementFailed
          ? `Settlement for ${item.title} reported failure: ${settlementFailed}. Check the dedicated wallet before retrying.`
          : `${item.title} answered ${response.status} after the payment step. The catalog says unavailable data is not charged. ${transaction ? `A transaction hash was issued: ${transaction}. ` : ""}Check the dedicated wallet before retrying.`,
      );
      if (transaction) {
        failure.purchase = recordFor(transaction, payer);
        this.gate.record(item);
      }
      throw failure;
    }

    const data: unknown = await response.json().catch(() => null);
    this.gate.record(item);
    if (data === null) {
      const failure = new PaymentFailure(
        `${item.title} was paid for, but the reply could not be read as data. The purchase is on the receipt with its proof. Do not pay again for the same evidence.`,
      );
      failure.purchase = recordFor(transaction, payer);
      throw failure;
    }
    return { data, purchase: recordFor(transaction, payer) };
  }
}
