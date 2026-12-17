import { BRIEF_COINS, CHAINS, RESEARCH_SLUGS } from "./catalog.js";
import type { ClaimFamily, Direction, SubClaim } from "./types.js";

/**
 * Splitting and routing are deterministic on purpose. The model may help
 * explain a receipt, but it never decides what counts as testable and it
 * never invents a verdict.
 */

const DOWN_WORDS = [
  "collapsing", "collapse", "collapsed", "crashing", "crash", "crashed",
  "dumping", "dump", "dumped", "falling", "fall", "fell", "dropping",
  "drop", "dropped", "plunging", "plunge", "plunged", "sinking", "sank",
  "declining", "decline", "declined", "shrinking", "shrank", "dying",
  "dead", "bleeding", "tanking", "tanked", "slumping", "slumped", "down",
  "lower", "weakening", "weakened", "selling off", "selloff", "sell off",
  "in freefall", "freefall", "cratering", "cratered", "nosediving",
  "getting wrecked", "wrecked", "down bad", "red day", "in the red",
  "losing steam", "fading", "faded", "cooling off", "drying up",
  "falling off", "trailing off", "slowing down", "slowdown",
];
const UP_WORDS = [
  "surging", "surge", "surged", "pumping", "pump", "pumped", "rising",
  "rise", "rose", "soaring", "soar", "soared", "rallying", "rally",
  "rallied", "climbing", "climb", "climbed", "growing", "growth", "grew",
  "booming", "boom", "boomed", "exploding", "exploded", "moon", "mooning",
  "up", "higher", "strengthening", "strengthened", "recovering",
  "recovery", "recovered", "breaking out", "breakout", "ripping",
  "ripped", "flying", "heating up", "picking up", "accelerating",
  "green day", "in the green", "all time high", "record high", "spiking",
  "spiked", "jumping", "jumped", "gaining", "gained", "bouncing back",
];
const FLAT_WORDS = [
  "flat", "sideways", "unchanged", "stable", "holding steady",
  "going nowhere", "range bound", "stuck",
];
const ACTIVITY_WORDS = [
  "activity", "transactions", "transaction", "txs", "active addresses",
  "active users", "daily active", "users", "usage", "fees", "blocks",
  "senders", "network", "onchain", "on chain", "throughput", "tps",
  "new accounts", "new addresses", "value moved", "volume on chain",
  "congestion", "congested", "traffic",
];
const EVENT_WORDS = [
  "event", "fomc", "cpi", "ppi", "pce", "jobs report", "nonfarm",
  "rate decision", "rate cut", "rate hike", "fed", "federal reserve",
  "ecb", "bank of japan", "auction", "release", "calendar", "scheduled",
  "unlock", "hearing", "ruling", "gdp", "inflation print", "inflation data",
  "jobs data", "treasury auction", "powell",
];
const STABLECOIN_WORDS = [
  "usdc", "eurc", "stablecoin", "circle", "paused", "pause", "blacklist",
  "blacklisted", "blacklisting", "frozen", "freeze", "freezes", "froze",
  "mint", "minted", "minting", "burn", "burned", "burning", "supply",
  "issuer", "control", "depeg", "depegged", "unblacklisted", "unfrozen",
];
const RESEARCH_WORDS = [
  "what is", "what does", "research", "fundamentals", "who is behind",
  "who built", "who founded", "founded by", "explain", "tell me about",
  "background", "history of", "how does", "when was", "launched in",
  "created by", "developed by",
];
const PREDICTION_WORDS = [
  "will reach", "will hit", "will be worth", "price target", "guaranteed",
  "guarantee", "to the moon", "next year", "by 2027", "by 2028",
  "by 2029", "by 2030", "will double", "will triple", "will 10x",
  "will 100x", "prediction", "predict", "forecast", "going to reach",
  "going to hit", "about to crash", "about to pump", "about to collapse",
  "about to explode", "set to surge", "set to crash", "will crash",
  "will collapse", "will pump", "will surge", "will dump", "will soar",
  "will fall", "will rise", "will drop", "will moon", "end of year",
];
const OPINION_WORDS = [
  "best", "worst", "should buy", "should sell", "buy now", "sell now",
  "undervalued", "overvalued", "scam", "useless", "amazing", "terrible",
  "i think", "i feel", "in my opinion", "overhyped", "underrated",
  "overrated", "worth buying", "good investment", "bad investment",
  "is fast", "is slow", "is better", "is worse",
];
const NEGATION_PATTERN =
  /\b(not|never|no longer|isnt|isn't|arent|aren't|wasnt|wasn't|doesnt|doesn't|dont|don't|cannot|can't|cant)\b|\bno\s+(major|big|important|scheduled|real|sign of)\b/;

const COIN_ALIASES: Record<string, string> = {
  "bitcoin cash": "bitcoin-cash",
  bch: "bitcoin-cash",
  btc: "bitcoin",
  bitcoin: "bitcoin",
  eth: "ethereum",
  ethereum: "ethereum",
  ether: "ethereum",
  sol: "solana",
  solana: "solana",
  xrp: "xrp",
  ripple: "xrp",
  arb: "arbitrum",
  arbitrum: "arbitrum",
  pol: "polygon",
  matic: "polygon",
  polygon: "polygon",
  avax: "avalanche",
  avalanche: "avalanche",
  bnb: "bnb",
  ton: "ton",
  near: "near",
  xlm: "stellar",
  stellar: "stellar",
  sui: "sui",
  apt: "aptos",
  aptos: "aptos",
  trx: "tron",
  tron: "tron",
  cro: "cronos",
  cronos: "cronos",
  ftm: "fantom",
  fantom: "fantom",
  inj: "injective",
  injective: "injective",
  mnt: "mantle",
  mantle: "mantle",
  op: "optimism",
  optimism: "optimism",
  xtz: "tezos",
  tezos: "tezos",
  provenance: "provenance",
  ada: "cardano",
  cardano: "cardano",
  doge: "dogecoin",
  dogecoin: "dogecoin",
  dot: "polkadot",
  polkadot: "polkadot",
  link: "chainlink",
  chainlink: "chainlink",
  ltc: "litecoin",
  litecoin: "litecoin",
  atom: "cosmos",
  cosmos: "cosmos",
  aave: "aave",
  uni: "uniswap",
  uniswap: "uniswap",
  shib: "shiba-inu",
  pepe: "pepe",
};

function hasWord(text: string, words: string[]): boolean {
  return words.some((w) =>
    new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(text),
  );
}

function findSubject(text: string): string | null {
  // Longest alias first, so "bitcoin cash" wins over "bitcoin".
  const aliases = Object.entries(COIN_ALIASES).sort(
    (a, b) => b[0].length - a[0].length,
  );
  for (const [alias, key] of aliases) {
    if (new RegExp(`(^|[^a-z])${alias.replace(/ /g, "\\s+")}([^a-z]|$)`).test(text)) {
      return key;
    }
  }
  return null;
}

function directionOf(text: string): Direction {
  const down = hasWord(text, DOWN_WORDS);
  const up = hasWord(text, UP_WORDS);
  if (down && !up) return "down";
  if (up && !down) return "up";
  if (!down && !up && hasWord(text, FLAT_WORDS)) return "flat";
  return "unknown";
}

/** A stated size such as "down 10 percent" or "up 5%", if present. */
function claimedPercentOf(text: string): number | null {
  const match = text.match(
    /(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/,
  );
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 && value <= 1000 ? value : null;
}

function looksLikeClaimPart(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    findSubject(lower) !== null ||
    hasWord(lower, EVENT_WORDS) ||
    hasWord(lower, STABLECOIN_WORDS) ||
    directionOf(lower) !== "unknown"
  );
}

/** Split one loud claim into smaller claims a judge can follow. */
export function splitClaim(raw: string): string[] {
  const cleaned = raw.trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "");
  if (!cleaned) return [];
  const coarse = cleaned
    .split(/\s*;\s*|\s*,\s+(?:and\s+)?|\s+but\s+|\s+while\s+/i)
    .map((p) => p.trim().replace(/^(and|but)\s+/i, ""))
    .filter((p) => p.length > 2);
  const parts: string[] = [];
  for (const part of coarse) {
    // Split "btc is crashing and eth is dumping" only when both sides
    // look like claims of their own, so "what is solana and who built
    // it" stays one research question.
    const andParts = part.split(/\s+and\s+/i);
    if (
      andParts.length > 1 &&
      andParts.every((p) => p.trim().length > 2 && looksLikeClaimPart(p)) &&
      andParts.some((p) => findSubject(p.toLowerCase()) !== null) &&
      new Set(andParts.map((p) => findSubject(p.toLowerCase()))).size > 1
    ) {
      parts.push(...andParts.map((p) => p.trim()));
    } else {
      parts.push(part);
    }
  }
  return parts.length > 0 ? parts : [cleaned];
}

export function routeClaim(text: string, index: number): SubClaim {
  const lower = text.toLowerCase();
  const subject = findSubject(lower);
  const direction = directionOf(lower);
  const negated = NEGATION_PATTERN.test(lower);
  const claimedPercent = claimedPercentOf(lower);
  const isEventClaim = hasWord(lower, EVENT_WORDS);
  const isStablecoinClaim =
    hasWord(lower, STABLECOIN_WORDS) &&
    (lower.includes("usdc") ||
      lower.includes("eurc") ||
      lower.includes("stablecoin") ||
      lower.includes("circle"));
  const opinion = hasWord(lower, OPINION_WORDS);
  const prediction =
    hasWord(lower, PREDICTION_WORDS) ||
    (/\bwill\b/.test(lower) && !isEventClaim && direction !== "unknown");
  const predictive = prediction || opinion;
  const base = {
    id: `claim-${index + 1}`,
    text,
    subject,
    direction,
    negated,
    claimedPercent,
  };

  // Opinions and predictions are refused before any shelf is consulted,
  // except a scheduled event claim, where the calendar part is testable
  // even when the market impact part is a prediction.
  if ((opinion || prediction) && !isEventClaim) {
    return {
      ...base,
      family: "unsupported",
      predictive: true,
      testability:
        "This reads as a prediction or an opinion. No evidence on the shelf can prove it today, so Claimia refuses to buy.",
    };
  }

  if (isStablecoinClaim) {
    return {
      ...base,
      family: "stablecoin control",
      predictive: false,
      testability:
        "Circle control facts such as pauses, blacklist changes and supply can be checked against the stablecoin snapshot.",
    };
  }

  if (hasWord(lower, ACTIVITY_WORDS) && subject && CHAINS[subject]) {
    return {
      ...base,
      family: "network activity",
      predictive: false,
      testability: `Weekly ${CHAINS[subject].name} activity metrics can be checked against the network activity evidence.`,
    };
  }

  if (isEventClaim) {
    return {
      ...base,
      family: "scheduled events",
      predictive,
      testability:
        "Whether a major event is scheduled can be checked. What the market will do about it cannot be proven in advance.",
    };
  }

  if (subject && BRIEF_COINS[subject] && direction !== "unknown") {
    return {
      ...base,
      family: "market movement",
      predictive: false,
      testability: `${BRIEF_COINS[subject].name} price movement over the last day and week can be checked against the market brief.`,
    };
  }

  if (subject && RESEARCH_SLUGS[subject] && hasWord(lower, RESEARCH_WORDS)) {
    return {
      ...base,
      family: "coin research",
      predictive,
      testability:
        "A sourced research brief exists for this coin. It can inform the claim but it cannot settle a loud claim by itself.",
    };
  }

  const family: ClaimFamily = "unsupported";
  return {
    ...base,
    family,
    predictive,
    testability:
      subject && direction !== "unknown" && !BRIEF_COINS[subject]
        ? "The market brief only prices Bitcoin, Ethereum, Solana and XRP, so this price claim has no evidence on the approved shelf. Claimia refuses to buy rather than dressing up a research brief as price proof."
        : "No evidence on the approved shelf can test this part, so Claimia refuses to buy and says so plainly.",
  };
}

export function analyseClaim(raw: string): SubClaim[] {
  return splitClaim(raw).map((part, i) => routeClaim(part, i));
}
