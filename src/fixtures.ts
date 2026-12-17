/**
 * Mock evidence for free testing. Shapes mirror the example responses in
 * the official Blockchain IQ x402 catalog, read on 16 December 2026.
 * Dates are generated relative to now so freshness checks behave the
 * same way they will with live data.
 */

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function dateDaysFromNow(days: number): string {
  return isoDaysFromNow(days).slice(0, 10);
}

export interface FixtureOptions {
  /** Make every timestamp old, to exercise stale handling. */
  stale?: boolean;
}

export function mockEvidence(
  evidenceId: string,
  path: string,
  options: FixtureOptions = {},
): unknown {
  const age = options.stale ? -30 : 0;
  switch (evidenceId) {
    case "brief":
      return {
        source: "Blockchain IQ",
        disclaimer: "Market data and analysis, not investment advice.",
        flagCount: 1,
        eventCount: 1,
        data: {
          asOf: isoDaysFromNow(age),
          coins: [
            { coinId: "bitcoin", symbol: "btc", price: 82655, change24h: -6.4, change7d: -9.8, change30d: -12.1, marketCapRank: 1, priceSource: "biq" },
            { coinId: "ethereum", symbol: "eth", price: 2910, change24h: -4.2, change7d: -6.1, change30d: -8.4, marketCapRank: 2, priceSource: "biq" },
            { coinId: "solana", symbol: "sol", price: 132.4, change24h: -3.1, change7d: -5.5, change30d: -7.9, marketCapRank: 6, priceSource: "biq" },
            { coinId: "ripple", symbol: "xrp", price: 1.92, change24h: -2.4, change7d: -3.3, change30d: -4.0, marketCapRank: 4, priceSource: "biq" },
          ],
          events: [
            { date: dateDaysFromNow(3), time: "08:30", title: "Consumer Price Index (CPI)", category: "Macro", importance: 3 },
          ],
          flags: ["1 high importance event in the next 48h window was not found in mock data"],
        },
      };
    case "network": {
      const chain = path.split("/").pop() ?? "solana";
      return {
        source: "Blockchain IQ",
        disclaimer: "Market data and analysis, not investment advice.",
        metricCount: 3,
        data: {
          dashboardSlug: `${chain}-network`,
          title: `${chain} network`,
          chain,
          metrics: [
            { panelSlug: "weekly-transactions", title: "Transactions per week", unit: "count", latest: { t: isoDaysFromNow(age - 2), v: 284_000_000 }, prior: { t: isoDaysFromNow(age - 9), v: 296_000_000 }, change7dPct: -4.1 },
            { panelSlug: "active-addresses", title: "Active addresses", unit: "count", latest: { t: isoDaysFromNow(age - 2), v: 3_910_000 }, prior: { t: isoDaysFromNow(age - 9), v: 4_002_000 }, change7dPct: -2.3 },
            { panelSlug: "fees", title: "Fees per week", unit: "SOL", latest: { t: isoDaysFromNow(age - 2), v: 41_200 }, prior: { t: isoDaysFromNow(age - 9), v: 44_900 }, change7dPct: -8.2 },
          ],
          rankings: [],
          analystReads: {
            "weekly-transactions": "Weekly transactions eased again this week, a drift lower rather than a sudden break.",
          },
          refreshedAt: isoDaysFromNow(age),
        },
      };
    }
    case "event-risk":
      return {
        source: "Blockchain IQ",
        disclaimer: "Market data and analysis, not investment advice.",
        count: 2,
        data: {
          from: dateDaysFromNow(age),
          days: 7,
          events: [
            { id: "fred:cpi", date: dateDaysFromNow(3), time: "08:30", category: "Macro", region: "US", title: "Consumer Price Index (CPI)", importance: 3, firm: true, source: "FRED", sourceUrl: "https://fred.stlouisfed.org/releases/calendar" },
            { id: "treasury:auction", date: dateDaysFromNow(5), time: "13:00", category: "Treasury", region: "US", title: "US Treasury coupon auction", importance: 2, firm: true, source: "US Treasury", sourceUrl: "https://www.treasurydirect.gov" },
          ],
          highImportance: 1,
        },
      };
    case "stablecoins":
      return {
        source: "Blockchain IQ",
        disclaimer: "Market data and analysis, not investment advice.",
        count: 1,
        data: [
          {
            chain: "base",
            token: "USDC",
            contract: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
            asOfDay: dateDaysFromNow(age),
            asOfTime: isoDaysFromNow(age),
            totalSupply: 4_404_196_677.18,
            supplyChange: { d1: 12_780_680.9, d7: -1_642_516.69, d30: 165_950_306.26 },
            paused: false,
            blacklist: { current: 503, complete: true, adds30d: 11, removes30d: 0 },
            lastControlEvent: { type: "MinterConfigured", time: isoDaysFromNow(age - 1) },
            refreshedAt: isoDaysFromNow(age),
          },
        ],
      };
    case "stablecoin-events":
      return {
        source: "Blockchain IQ",
        disclaimer: "Market data and analysis, not investment advice.",
        count: 2,
        gapCount: 0,
        data: {
          since: dateDaysFromNow(age - 30),
          until: dateDaysFromNow(age),
          filters: { chain: null, token: null, type: null },
          events: [
            { chain: "base", token: "USDC", type: "blacklist", event: "Blacklisted", time: isoDaysFromNow(age - 4), day: dateDaysFromNow(age - 4) },
            { chain: "ethereum", token: "USDC", type: "minter", event: "MinterConfigured", time: isoDaysFromNow(age - 9), day: dateDaysFromNow(age - 9) },
          ],
          nextCursor: null,
          gaps: [],
        },
      };
    case "research": {
      const coin = path.split("/").pop() ?? "btc";
      return {
        source: "Blockchain IQ",
        disclaimer: "Market data and analysis, not investment advice.",
        data: {
          slug: coin,
          title: `${coin.toUpperCase()} research brief`,
          url: `https://www.blockchainiq.co/research/${coin}`,
          publishedAt: dateDaysFromNow(age - 20),
          ledeUpdatedAt: dateDaysFromNow(age - 6),
          figuresAsOf: dateDaysFromNow(age - 6),
          lede: "A sourced overview of what this coin is, how it has traded and who is behind it, with every claim carrying its source.",
          markdown:
            "# Research brief\n\nSolana is a high throughput blockchain built for fast and cheap transactions, with a proof of stake validator set.\n\nThe network was founded by Anatoly Yakovenko and launched in 2020, and its history includes several major outage episodes that the brief documents with sources.\n\nMock research content for free testing.",
          blocks: [],
          footnotes: ["General circulation research and market commentary. Not investment advice."],
        },
      };
    }
    default:
      return { source: "Blockchain IQ", data: null };
  }
}
