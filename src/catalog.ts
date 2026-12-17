/**
 * The approved evidence shelf.
 *
 * Every endpoint, price and payment fact below was read from the official
 * Blockchain IQ x402 catalog on 16 December 2026:
 * https://www.blockchainiq.co/api/x402/v1
 *
 * Claimia only ever buys from this list. Anything else is refused before
 * a wallet is asked to sign.
 */

export const API_BASE = "https://www.blockchainiq.co";

/** Base mainnet in CAIP form, as named in the catalog payment rails. */
export const PAYMENT_NETWORK = "eip155:8453";
export const PAYMENT_NETWORK_NAME = "Base";
export const PAYMENT_ASSET_NAME = "USDC";
/** USDC contract on Base, as published in the catalog stablecoin snapshot. */
export const PAYMENT_ASSET =
  "0x833589fCd6eDb6E08f4c7C32D4f71b54bda02913";
/** Blockchain IQ receiving address on Base, from the catalog payment rails. */
export const PAY_TO = "0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e";
/** USDC uses six decimal places, so one cent is 10000 atomic units. */
export const ATOMIC_UNITS_PER_CENT = 10_000n;

export interface CatalogEntry {
  id: string;
  title: string;
  /** Path template. {chain} and {coin} are filled by the router. */
  pathTemplate: string;
  priceCents: number;
  /** Evidence older than this many hours counts as stale. */
  staleAfterHours: number;
}

export const CATALOG: Record<string, CatalogEntry> = {
  brief: {
    id: "brief",
    title: "Market brief",
    pathTemplate: "/api/x402/v1/brief",
    priceCents: 1,
    staleAfterHours: 48,
  },
  network: {
    id: "network",
    title: "Network activity",
    pathTemplate: "/api/x402/v1/network/{chain}",
    priceCents: 3,
    staleAfterHours: 24 * 10,
  },
  "event-risk": {
    id: "event-risk",
    title: "Event risk",
    pathTemplate: "/api/x402/v1/event-risk?days=7&minImportance=2",
    priceCents: 5,
    staleAfterHours: 48,
  },
  stablecoins: {
    id: "stablecoins",
    title: "Circle stablecoin snapshot",
    pathTemplate: "/api/x402/v1/stablecoins",
    priceCents: 2,
    staleAfterHours: 36,
  },
  "stablecoin-events": {
    id: "stablecoin-events",
    title: "Circle stablecoin control events",
    pathTemplate: "/api/x402/v1/stablecoins/events",
    priceCents: 2,
    staleAfterHours: 72,
  },
  research: {
    id: "research",
    title: "Coin research brief",
    pathTemplate: "/api/x402/v1/research/{coin}",
    priceCents: 5,
    staleAfterHours: 24 * 45,
  },
};

/** Chains the network activity endpoint accepts, by slug and symbol. */
export const CHAINS: Record<string, { slug: string; symbol: string; name: string }> = {
  bitcoin: { slug: "bitcoin-network", symbol: "btc", name: "Bitcoin" },
  ethereum: { slug: "ethereum-network", symbol: "eth", name: "Ethereum" },
  solana: { slug: "solana-network", symbol: "sol", name: "Solana" },
  xrp: { slug: "xrp-ledger", symbol: "xrp", name: "XRP Ledger" },
  arbitrum: { slug: "arbitrum-network", symbol: "arb", name: "Arbitrum" },
  polygon: { slug: "polygon-network", symbol: "pol", name: "Polygon" },
  avalanche: { slug: "avalanche-network", symbol: "avax", name: "Avalanche" },
  bnb: { slug: "bnb-network", symbol: "bnb", name: "BNB Chain" },
  ton: { slug: "ton-network", symbol: "ton", name: "TON" },
  near: { slug: "near-network", symbol: "near", name: "NEAR" },
  stellar: { slug: "stellar-network", symbol: "xlm", name: "Stellar" },
  sui: { slug: "sui-network", symbol: "sui", name: "Sui" },
  aptos: { slug: "aptos-network", symbol: "apt", name: "Aptos" },
  tron: { slug: "tron-network", symbol: "trx", name: "Tron" },
  cronos: { slug: "cronos-network", symbol: "cro", name: "Cronos" },
  fantom: { slug: "fantom-network", symbol: "ftm", name: "Fantom" },
  injective: { slug: "injective-network", symbol: "inj", name: "Injective" },
  mantle: { slug: "mantle-network", symbol: "mnt", name: "Mantle" },
  optimism: { slug: "optimism-network", symbol: "op", name: "Optimism" },
  provenance: { slug: "provenance-network", symbol: "hash", name: "Provenance" },
  tezos: { slug: "tezos-network", symbol: "xtz", name: "Tezos" },
};

/**
 * Research brief slugs, verified against the free research index at
 * https://www.blockchainiq.co/api/x402/v1/research on 16 December 2026.
 * The endpoint also accepts CoinGecko ids, but slugs are exact.
 */
export const RESEARCH_SLUGS: Record<string, string> = {
  bitcoin: "btc",
  ethereum: "eth",
  solana: "sol",
  xrp: "xrp",
  arbitrum: "arb",
  polygon: "pol",
  avalanche: "avax",
  bnb: "bnb",
  near: "near",
  stellar: "xlm",
  sui: "sui",
  aptos: "apt",
  tron: "trx",
  cronos: "cro",
  injective: "inj",
  optimism: "op",
  tezos: "xtz",
  provenance: "hash",
  "bitcoin-cash": "bch",
  cardano: "ada",
  dogecoin: "doge",
  polkadot: "dot",
  chainlink: "link",
  litecoin: "ltc",
  cosmos: "atom",
  aave: "aave",
  uniswap: "uni",
  "shiba-inu": "shib",
  pepe: "pepe",
};

/** Coins the market brief prices directly. */
export const BRIEF_COINS: Record<string, { symbol: string; name: string }> = {
  bitcoin: { symbol: "btc", name: "Bitcoin" },
  ethereum: { symbol: "eth", name: "Ethereum" },
  solana: { symbol: "sol", name: "Solana" },
  xrp: { symbol: "xrp", name: "XRP" },
};

export function buildPath(entry: CatalogEntry, params: Record<string, string>): string {
  let path = entry.pathTemplate;
  for (const [key, value] of Object.entries(params)) {
    path = path.replace(`{${key}}`, encodeURIComponent(value));
  }
  return path;
}

/**
 * True only for paths on the approved shelf. Parameter values must be
 * known catalog slugs, so the gate never approves a purchase the seller
 * cannot fulfil, such as a network name that is neither slug nor symbol.
 */
export function isApprovedPath(path: string): CatalogEntry | null {
  const chainValues = Object.values(CHAINS).flatMap((c) => [c.slug, c.symbol]);
  const coinValues = Object.values(RESEARCH_SLUGS);
  for (const entry of Object.values(CATALOG)) {
    const pattern = entry.pathTemplate
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace("\\{chain\\}", `(?:${chainValues.join("|")})`)
      .replace("\\{coin\\}", `(?:${coinValues.join("|")})`);
    if (new RegExp(`^${pattern}$`).test(path)) return entry;
  }
  return null;
}
