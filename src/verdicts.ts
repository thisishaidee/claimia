import { BRIEF_COINS, CHAINS } from "./catalog.js";
import type { EvidenceResult, Stamp, SubClaim, Verdict } from "./types.js";

/**
 * Deterministic verdicts. Thresholds are written down here so a judge can
 * read exactly why a stamp was given. The model never overrides these.
 */

function pct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)} percent`;
}

function clampConfidence(value: number): number {
  return Math.max(5, Math.min(95, Math.round(value)));
}

function missing(claim: SubClaim, reason: string): Verdict {
  return {
    claim,
    stamp: "not enough evidence",
    confidence: 15,
    explanation: reason,
    evidenceTitles: [],
  };
}

function judgeMarket(claim: SubClaim, evidence: EvidenceResult): Verdict {
  const body = (evidence.data as { data?: { coins?: Array<Record<string, unknown>> } })?.data;
  const symbol = claim.subject ? BRIEF_COINS[claim.subject]?.symbol : null;
  const coin = body?.coins?.find((c) => c.symbol === symbol);
  const name = claim.subject ? BRIEF_COINS[claim.subject]?.name : "The coin";
  if (!coin || typeof coin.change24h !== "number") {
    return missing(
      claim,
      `The Market brief was bought, but it carried no readable daily move for ${name}, so this part cannot be stamped.`,
    );
  }
  const day = coin.change24h;
  const week = typeof coin.change7d === "number" ? coin.change7d : null;
  const strong = /crash|collaps|plung|dump|tank|soar|explod|moon/i.test(claim.text);
  let stamp: Stamp;
  if (claim.claimedPercent !== null && claim.direction !== "unknown") {
    // The claim named a size, so judge the size, not just the direction.
    // Within a quarter of the stated size counts as matching. Half or
    // less of the stated size is an overstatement.
    const signed =
      claim.direction === "down" ? -claim.claimedPercent : claim.claimedPercent;
    const ratio = signed === 0 ? 0 : day / signed;
    if (ratio >= 0.75) stamp = "supported";
    else if (ratio > 0.25) stamp = "mixed";
    else if (ratio > 0) stamp = "mixed";
    else stamp = "contradicted";
    const weekText =
      week !== null ? ` The Market brief also shows ${pct(week)} over seven days.` : "";
    const reading =
      stamp === "supported"
        ? `That is close to the ${claim.claimedPercent} percent move the claim states.`
        : stamp === "mixed"
          ? `The direction matches, but the size is well short of the ${claim.claimedPercent} percent move the claim states.`
          : `That goes against the ${claim.claimedPercent} percent move the claim states.`;
    return {
      claim,
      stamp,
      confidence: clampConfidence((stamp === "mixed" ? 66 : 86) - (evidence.stale ? 25 : 0)),
      explanation: `The Market brief shows ${name} at ${pct(day)} over the last day.${weekText} ${reading}${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
      evidenceTitles: [evidence.item.title],
    };
  }
  if (claim.direction === "flat") {
    stamp = Math.abs(day) < 1 ? "supported" : Math.abs(day) < 3 ? "mixed" : "contradicted";
    const weekText =
      week !== null ? ` The Market brief also shows ${pct(week)} over seven days.` : "";
    return {
      claim,
      stamp,
      confidence: clampConfidence((stamp === "mixed" ? 60 : 82) - (evidence.stale ? 25 : 0)),
      explanation: `The Market brief shows ${name} at ${pct(day)} over the last day.${weekText} ${stamp === "supported" ? "That is flat enough to match the claim." : stamp === "mixed" ? "That is a real move, but not a violent one." : "That is far from flat."}${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
      evidenceTitles: [evidence.item.title],
    };
  }
  if (claim.direction === "down") {
    if (strong ? day <= -5 : day < 0) stamp = "supported";
    else if (day < 0) stamp = "mixed";
    else stamp = "contradicted";
  } else {
    if (strong ? day >= 5 : day > 0) stamp = "supported";
    else if (day > 0) stamp = "mixed";
    else stamp = "contradicted";
  }
  if (week !== null && Math.sign(week) !== Math.sign(day) && stamp === "supported") {
    stamp = "mixed";
  }
  const weekText = week !== null ? ` The Market brief also shows ${pct(week)} over seven days.` : "";
  const reading =
    stamp === "supported"
      ? `That move matches the claim.`
      : stamp === "mixed"
        ? `That move points the claimed way, but it is smaller than the loud wording suggests, or the week disagrees with the day.`
        : `That move goes against the claim.`;
  return {
    claim,
    stamp,
    confidence: clampConfidence((stamp === "mixed" ? 62 : 84) - (evidence.stale ? 25 : 0)),
    explanation: `The Market brief shows ${name} at ${pct(day)} over the last day.${weekText} ${reading}${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
    evidenceTitles: [evidence.item.title],
  };
}

function judgeNetwork(claim: SubClaim, evidence: EvidenceResult): Verdict {
  const body = (evidence.data as { data?: { metrics?: Array<Record<string, unknown>> } })?.data;
  const metrics = (body?.metrics ?? []).filter(
    (m) => typeof m.change7dPct === "number",
  ) as Array<{ title: string; change7dPct: number }>;
  const name = claim.subject ? CHAINS[claim.subject]?.name : "The network";
  if (metrics.length === 0) {
    return missing(
      claim,
      `The ${evidence.item.title} evidence was bought, but it carried no readable weekly changes, so this part cannot be stamped.`,
    );
  }
  // If the claim names one metric, judge that metric first. A claim
  // about fees should not be settled by transaction counts.
  const lower = claim.text.toLowerCase();
  const named = metrics.filter((m) => {
    const title = m.title.toLowerCase();
    return (
      (lower.includes("fee") && title.includes("fee")) ||
      (lower.includes("transaction") && title.includes("transaction")) ||
      ((lower.includes("active") || lower.includes("users") || lower.includes("addresses")) &&
        (title.includes("active") || title.includes("addresses") || title.includes("senders"))) ||
      (lower.includes("block") && title.includes("block"))
    );
  });
  const headline = named.length > 0 ? named.slice(0, 2) : metrics.slice(0, 3);
  const average =
    headline.reduce((sum, m) => sum + m.change7dPct, 0) / headline.length;
  const strong = /collaps|dying|dead|boom|explod/i.test(claim.text);
  let stamp: Stamp;
  if (claim.direction === "down") {
    if (strong ? average <= -10 : average < -1) stamp = "supported";
    else if (average < 0) stamp = "mixed";
    else stamp = "contradicted";
  } else if (claim.direction === "up") {
    if (strong ? average >= 10 : average > 1) stamp = "supported";
    else if (average > 0) stamp = "mixed";
    else stamp = "contradicted";
  } else {
    const detail = headline
      .map((m) => `${m.title.toLowerCase()} ${pct(m.change7dPct)}`)
      .join(", ");
    return {
      claim,
      stamp: "not enough evidence",
      confidence: clampConfidence(38 - (evidence.stale ? 15 : 0)),
      explanation: `The ${evidence.item.title} evidence shows ${name} over the last week: ${detail}. The claim names no direction, so there is nothing precise to stamp. Claimia quotes the numbers and refuses to dress them up as a verdict.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
      evidenceTitles: [evidence.item.title],
    };
  }
  const detail = headline
    .map((m) => `${m.title.toLowerCase()} ${pct(m.change7dPct)}`)
    .join(", ");
  const reading =
    stamp === "supported"
      ? `The weekly numbers match the claim.`
      : stamp === "mixed"
        ? `The numbers lean the claimed way, but a move of this size is a drift, not the collapse or boom the wording claims.`
        : `The weekly numbers go against the claim.`;
  return {
    claim,
    stamp,
    confidence: clampConfidence((stamp === "mixed" ? 60 : 80) - (evidence.stale ? 25 : 0)),
    explanation: `The ${evidence.item.title} evidence shows ${name} over the last week: ${detail}. ${reading}${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
    evidenceTitles: [evidence.item.title],
  };
}

function judgeEvents(claim: SubClaim, evidence: EvidenceResult): Verdict {
  const body = (evidence.data as { data?: { events?: Array<Record<string, unknown>> } })?.data;
  const events = (body?.events ?? []) as Array<{
    title: string;
    date: string;
    importance: number;
  }>;
  const major = events.filter((e) => e.importance >= 3);
  // A claim naming one release is judged against that release, not
  // against whatever else happens to be on the calendar.
  const lower = claim.text.toLowerCase();
  const namedPatterns: Array<[RegExp, RegExp, string]> = [
    [/\bcpi\b|inflation/, /cpi|consumer price|inflation/i, "CPI"],
    [/\bppi\b/, /ppi|producer price/i, "PPI"],
    [/\bpce\b/, /pce|personal consumption/i, "PCE"],
    [/fomc|fed|federal reserve|rate decision|rate cut|rate hike|powell/, /fomc|federal reserve|fed|rate/i, "Federal Reserve"],
    [/jobs|nonfarm/, /jobs|nonfarm|employment|payroll/i, "jobs"],
    [/auction/, /auction/i, "Treasury auction"],
    [/\bgdp\b/, /gdp|gross domestic/i, "GDP"],
    [/ecb/, /ecb|european central/i, "ECB"],
  ];
  const named = namedPatterns.find(([claimPattern]) => claimPattern.test(lower));
  if (named) {
    const [, eventPattern, label] = named;
    const match = events.find((e) => eventPattern.test(e.title));
    if (!match) {
      return {
        claim,
        stamp: "contradicted",
        confidence: clampConfidence(72 - (evidence.stale ? 25 : 0)),
        explanation: `The Event risk evidence lists no ${label} event in the next seven days, so the claim does not hold for this week.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
        evidenceTitles: [evidence.item.title],
      };
    }
    return {
      claim,
      stamp: match.importance >= 3 ? "supported" : "mixed",
      confidence: clampConfidence((match.importance >= 3 ? 80 : 60) - (evidence.stale ? 25 : 0)),
      explanation: `The Event risk evidence confirms ${match.title} on ${match.date}, at importance ${match.importance} of 3. The scheduled part of the claim holds. What the market does about it remains unproven.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
      evidenceTitles: [evidence.item.title],
    };
  }
  if (events.length === 0) {
    return {
      claim,
      stamp: "contradicted",
      confidence: clampConfidence(70 - (evidence.stale ? 25 : 0)),
      explanation: `The Event risk evidence lists no scheduled events of importance two or three in the next seven days, so the claim of a major scheduled event does not hold.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
      evidenceTitles: [evidence.item.title],
    };
  }
  if (major.length === 0) {
    return {
      claim,
      stamp: "mixed",
      confidence: clampConfidence(55 - (evidence.stale ? 25 : 0)),
      explanation: `The Event risk evidence lists ${events.length} scheduled event${events.length === 1 ? "" : "s"} in the next seven days, but none at the highest importance level, so calling one major overstates the calendar.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
      evidenceTitles: [evidence.item.title],
    };
  }
  const first = major[0];
  return {
    claim,
    stamp: "mixed",
    confidence: clampConfidence(64 - (evidence.stale ? 25 : 0)),
    explanation: `The Event risk evidence confirms a major scheduled event: ${first.title} on ${first.date}, at the highest importance level. Whether it will shake the market is a prediction no calendar can prove, so the stamp stays mixed.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
    evidenceTitles: [evidence.item.title],
  };
}

function judgeStablecoin(claim: SubClaim, evidence: EvidenceResult): Verdict {
  const lower = claim.text.toLowerCase();
  if (evidence.item.id === "stablecoin-events") {
    const body = (evidence.data as { data?: { events?: Array<Record<string, unknown>> } })?.data;
    const events = (body?.events ?? []) as Array<{ event: string; type: string; day: string }>;
    const blacklist = events.filter((e) => e.type === "blacklist");
    const wantsBlacklist = lower.includes("blacklist") || lower.includes("frozen") || lower.includes("freeze");
    if (wantsBlacklist) {
      const stamp: Stamp = blacklist.length > 0 ? "supported" : "contradicted";
      return {
        claim,
        stamp,
        confidence: clampConfidence(78 - (evidence.stale ? 25 : 0)),
        explanation:
          blacklist.length > 0
            ? `The Circle stablecoin control events evidence lists ${blacklist.length} blacklist event${blacklist.length === 1 ? "" : "s"} in the window, most recently on ${blacklist[0].day}. That matches the claim.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`
            : `The Circle stablecoin control events evidence lists no blacklist events in the window, so the claim does not hold.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
        evidenceTitles: [evidence.item.title],
      };
    }
  }
  const rows = (evidence.data as { data?: Array<Record<string, unknown>> })?.data ?? [];
  const wantedToken = lower.includes("eurc") ? "EURC" : "USDC";
  const row = Array.isArray(rows)
    ? rows.find((r) => String(r.token ?? "").toUpperCase() === wantedToken) ??
      (wantedToken === "USDC" ? rows[0] : undefined)
    : undefined;
  if (!row) {
    return missing(
      claim,
      `The Circle stablecoin snapshot was bought, but it carried no readable ${wantedToken} row, so this part cannot be stamped from another token row.`,
    );
  }
  if (lower.includes("paused") || lower.includes("pause")) {
    const paused = row.paused === true;
    return {
      claim,
      stamp: paused ? "supported" : "contradicted",
      confidence: clampConfidence(88 - (evidence.stale ? 25 : 0)),
      explanation: paused
        ? `The Circle stablecoin snapshot shows the contract paused flag set to true. That matches the claim.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`
        : `The Circle stablecoin snapshot shows the contract paused flag set to false. The claim does not hold.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
      evidenceTitles: [evidence.item.title],
    };
  }
  const supply = row.supplyChange as { d7?: number; d30?: number } | undefined;
  const blacklist = row.blacklist as { adds30d?: number } | undefined;
  const supplyText =
    supply?.d7 !== undefined
      ? Math.round(supply.d7).toLocaleString("en-US")
      : "an unreadable figure";
  // Supply direction claims can be settled by the seven day supply change.
  if (
    (lower.includes("supply") || lower.includes("mint") || lower.includes("burn")) &&
    (claim.direction !== "unknown" || lower.includes("mint") || lower.includes("burn")) &&
    typeof supply?.d7 === "number"
  ) {
    const growing = supply.d7 > 0;
    const wantsGrowth =
      claim.direction === "up" || lower.includes("mint");
    const stamp: Stamp =
      growing === wantsGrowth ? "supported" : "contradicted";
    return {
      claim,
      stamp,
      confidence: clampConfidence(80 - (evidence.stale ? 25 : 0)),
      explanation: `The Circle stablecoin snapshot shows ${wantedToken} supply change over seven days of ${supplyText} tokens on the ${String(row.chain ?? "reported")} row, which means supply ${growing ? "grew" : "shrank"}. ${stamp === "supported" ? "That matches the claim." : "That goes against the claim."}${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
      evidenceTitles: [evidence.item.title],
    };
  }
  return {
    claim,
    stamp: "mixed",
    confidence: clampConfidence(58 - (evidence.stale ? 25 : 0)),
    explanation: `The Circle stablecoin snapshot shows ${wantedToken} supply change over seven days of ${supplyText} tokens and ${blacklist?.adds30d ?? "an unreadable number of"} blacklist additions in thirty days. Those facts inform the claim but do not settle its wording by themselves.${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`,
    evidenceTitles: [evidence.item.title],
  };
}

function judgeResearch(claim: SubClaim, evidence: EvidenceResult): Verdict {
  const body = (evidence.data as { data?: Record<string, unknown> })?.data;
  const lede = typeof body?.lede === "string" ? body.lede : null;
  const title = typeof body?.title === "string" ? body.title : evidence.item.title;
  const url = typeof body?.url === "string" ? body.url : null;
  const markdown = typeof body?.markdown === "string" ? body.markdown : "";
  // Pull the brief lines that speak to the words in the question, so the
  // receipt answers with sourced excerpts instead of a bare refusal.
  const stop = new Set([
    "what", "does", "who", "when", "how", "the", "and", "about", "tell",
    "explain", "research", "behind", "built", "founded", "history",
    "background", "fundamentals", "is", "was", "were", "are",
  ]);
  const keywords = claim.text
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stop.has(w));
  const claimLower = claim.text.toLowerCase();
  const intentTerms =
    claimLower.includes("found") || claimLower.includes("built") || claimLower.includes("who")
      ? ["founded", "founder", "launched", "created", "built by"]
      : claimLower.includes("history") || claimLower.includes("when")
        ? ["launched", "history", "founded", "in 20"]
        : [];
  const excerpts = markdown
    .split(/\n+/)
    .map((line) => line.replace(/^#+\s*/, "").trim())
    .filter((line) => line.length > 40 && line.length < 320)
    .map((line) => {
      const lowerLine = line.toLowerCase();
      const score =
        keywords.filter((w) => lowerLine.includes(w)).length +
        intentTerms.filter((w) => lowerLine.includes(w)).length * 2;
      return { line, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((entry) => entry.line);
  const excerptText =
    excerpts.length > 0
      ? ` Lines from the brief that speak to the question: ${excerpts.map((e) => `"${e}"`).join(" ")}`
      : "";
  const sourceText = url ? ` Full brief: ${url}.` : "";
  return {
    claim,
    stamp: "not enough evidence",
    confidence: clampConfidence(44 - (evidence.stale ? 15 : 0)),
    explanation: lede
      ? `The Coin research brief, ${title}, opens with this sourced summary: ${lede}${excerptText} A research brief informs a claim. It does not settle one, so Claimia leaves this part unstamped rather than pretending.${sourceText}${evidence.staleNote ? ` ${evidence.staleNote}` : ""}`
      : `The Coin research brief was bought, but it carried no readable summary, so this part cannot be stamped.`,
    evidenceTitles: [evidence.item.title],
  };
}

export function judgeClaim(
  claim: SubClaim,
  evidenceByClaim: Map<string, EvidenceResult>,
): Verdict {
  if (claim.family === "unsupported") {
    return {
      claim,
      stamp: "not enough evidence",
      confidence: 20,
      explanation: claim.testability,
      evidenceTitles: [],
    };
  }
  const evidence = evidenceByClaim.get(claim.id);
  if (!evidence) {
    return missing(
      claim,
      `No evidence was bought for this part, because it fell outside the budget or the purchase limit. Claimia says so instead of guessing.`,
    );
  }
  let verdict: Verdict;
  switch (claim.family) {
    case "market movement":
      verdict = judgeMarket(claim, evidence);
      break;
    case "network activity":
      verdict = judgeNetwork(claim, evidence);
      break;
    case "scheduled events":
      verdict = judgeEvents(claim, evidence);
      break;
    case "stablecoin control":
      verdict = judgeStablecoin(claim, evidence);
      break;
    case "coin research":
      verdict = judgeResearch(claim, evidence);
      break;
    default:
      return missing(claim, claim.testability);
  }
  // "Bitcoin is not crashing" is judged against the same numbers, read
  // in reverse. Mixed and not enough evidence stay as they are.
  if (claim.negated && claim.family !== "coin research") {
    if (verdict.stamp === "supported" || verdict.stamp === "contradicted") {
      verdict = {
        ...verdict,
        stamp: verdict.stamp === "supported" ? "contradicted" : "supported",
        explanation: `${verdict.explanation} The claim denies this move, so the stamp is read in reverse against the same evidence.`,
      };
    }
  }
  return verdict;
}
