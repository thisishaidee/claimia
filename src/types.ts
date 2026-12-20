export type Stamp =
  | "supported"
  | "contradicted"
  | "mixed"
  | "not enough evidence";

export type ClaimFamily =
  | "market movement"
  | "network activity"
  | "scheduled events"
  | "stablecoin control"
  | "coin research"
  | "unsupported";

export type Direction = "down" | "up" | "flat" | "unknown";

export interface SubClaim {
  id: string;
  text: string;
  family: ClaimFamily;
  /** Coin symbol such as BTC, or chain slug such as solana. */
  subject: string | null;
  direction: Direction;
  /** True when the wording denies the move, such as "not crashing". */
  negated: boolean;
  /** A stated size such as "down 10 percent", when the claim gives one. */
  claimedPercent: number | null;
  /** True when the wording predicts the future or states an opinion. */
  predictive: boolean;
  /** Why this claim can or cannot be tested with available evidence. */
  testability: string;
}

export interface EvidenceItem {
  /** Catalog id, for example "brief". */
  id: string;
  title: string;
  /** Full URL that will be called. */
  url: string;
  /** Path shown on the receipt. */
  path: string;
  priceCents: number;
  reason: string;
  /** Sub claim ids this evidence serves. */
  servesClaims: string[];
}

export interface Refusal {
  text: string;
  reason: string;
  /** Sub claim ids this refusal belongs to, when known. */
  claimIds?: string[];
  /** Evidence that was held back, when a candidate existed. */
  evidenceTitle?: string;
}

export interface ShoppingList {
  items: EvidenceItem[];
  refusals: Refusal[];
  totalCents: number;
  budgetCents: number;
  withinBudget: boolean;
}

export interface PurchaseRecord {
  evidenceId: string;
  title: string;
  path: string;
  priceCents: number;
  mode: "mock" | "live";
  /** Settlement transaction hash in live mode, null in mock mode. */
  transaction: string | null;
  network: string;
  payer: string | null;
}

export interface EvidenceResult {
  item: EvidenceItem;
  purchase: PurchaseRecord;
  /** Parsed response body. Shape depends on the endpoint. */
  data: unknown;
  /** When the evidence itself says it was produced, if known. */
  asOf: string | null;
  stale: boolean;
  staleNote: string | null;
}

export interface Verdict {
  claim: SubClaim;
  stamp: Stamp;
  /** 0 to 100. Drops when evidence is missing or stale. */
  confidence: number;
  /** Plain words. Every sentence names its evidence. */
  explanation: string;
  evidenceTitles: string[];
}

export interface Receipt {
  originalClaim: string;
  createdAt: string;
  mode: "mock" | "live";
  shoppingList: ShoppingList;
  purchases: PurchaseRecord[];
  verdicts: Verdict[];
  totalSpentCents: number;
  budgetCents: number;
}
