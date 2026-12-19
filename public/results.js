const demoClaim =
  "Solana activity is collapsing, Bitcoin is already crashing, and a major event will shake the market this week.";

/*
  Truth rule for this screen. The public site buys no evidence, so a
  verdict is only shown for the real live proof run of 17 Dec 2026.
  Any claim from the workspace mock flow shows Not enough evidence,
  with planned evidence marked as not examined.
*/

const liveFindings = [
  {
    part: "Solana activity is collapsing",
    verdict: "Mixed",
    cls: "mixed",
    confidence: 60,
    why: "Over the last week, Solana transactions per week are down 19.9 percent, the transaction success rate is up 3.4 percent and block time is up 11.4 percent. The numbers lean the claimed way, but a move of this size is a drift, not the collapse the wording claims.",
    figures: [
      ["Transactions per week", "down 19.9 percent"],
      ["Success rate", "up 3.4 percent"],
      ["Block time", "up 11.4 percent"],
    ],
    evidence: "Network activity",
  },
  {
    part: "Bitcoin is already crashing",
    verdict: "Contradicted",
    cls: "contradicted",
    confidence: 84,
    why: "The market brief shows Bitcoin up 8.4 percent over the last day and down 2.7 percent over seven days. That move goes against the claim.",
    figures: [
      ["Last day", "up 8.4 percent"],
      ["Seven days", "down 2.7 percent"],
    ],
    evidence: "Market brief",
  },
  {
    part: "a major event will shake the market this week",
    verdict: "Mixed",
    cls: "mixed",
    confidence: 64,
    why: "The event risk evidence confirms a major scheduled event: the ECB rate decision on 17 Dec 2026, at the highest importance level. Whether it will shake the market is a prediction no calendar can prove, so the stamp stays mixed.",
    figures: [
      ["Event", "ECB rate decision"],
      ["Date", "17 Dec 2026"],
      ["Importance", "highest level"],
    ],
    evidence: "Event risk",
  },
];

const liveEvidence = [
  {
    title: "Network activity",
    purpose: "Chain activity behind the Solana part of the claim.",
    price: "$0.03",
    part: "For claim part 1",
    tx: "0x47e8db9b994cd16021bc3cbc4e7642c0d9cd03047b221014dc0f4ec9c23d0cf3",
    short: "0x47e8db9b…3d0cf3",
  },
  {
    title: "Market brief",
    purpose: "Price movement behind the Bitcoin part of the claim.",
    price: "$0.01",
    part: "For claim part 2",
    tx: "0x0d816f0c134dff66ecb0c0a8b4e0e9810b50e3862e2887b111315cc78d02b04e",
    short: "0x0d816f0c…02b04e",
  },
  {
    title: "Event risk",
    purpose: "Scheduled events in the week of the claim.",
    price: "$0.05",
    part: "For claim part 3",
    tx: "0x1b264894a7a147e84b2174a3e6d4c359ddae12928a98cbbacaf0eb6aaff7ca45",
    short: "0x1b264894…f7ca45",
  },
];

/* Planned evidence routing mirrors the evidence screen shelf. */
const shelf = {
  market: { title: "Market brief", priceCents: 1 },
  network: { title: "Network activity", priceCents: 3 },
  event: { title: "Event risk", priceCents: 5 },
  stablecoins: { title: "Stablecoin snapshot", priceCents: 2 },
  stablecoinEvents: { title: "Stablecoin control events", priceCents: 2 },
  research: { title: "Coin research brief", priceCents: 5 },
};

function splitClaim(text) {
  return text
    .replace(/\s+/g, " ")
    .split(/,|\band\b/i)
    .map((part) => part.trim().replace(/[.?!]+$/, ""))
    .filter(Boolean)
    .slice(0, 6);
}

function routePart(part) {
  const text = part.toLowerCase();
  if (
    /\b(will|going to|tomorrow|next week|soon|predict|forecast|moon|scam|best|worst|should)\b/.test(text) &&
    !/\b(event|rate decision|calendar|scheduled)\b/.test(text)
  ) {
    return { refusal: "Predictions and opinions cannot be settled by the evidence shelf." };
  }
  if (/\b(usdc|usdt|stablecoin|reserve|control|freeze|mint|burn)\b/.test(text)) {
    return {
      evidence: /\b(control|freeze|mint|burn|event|events)\b/.test(text)
        ? shelf.stablecoinEvents
        : shelf.stablecoins,
    };
  }
  if (/\b(event|rate decision|cpi|jobs report|calendar|scheduled|shake the market)\b/.test(text)) {
    return { evidence: shelf.event };
  }
  if (
    /\b(activity|network|transactions|fees|blocks|addresses|senders|throughput|collapsing|rising)\b/.test(text) &&
    /\b(solana|ethereum|bitcoin|arbitrum|polygon|avalanche|bnb|ton|near|stellar|sui|aptos|tron|cronos|fantom|injective|mantle|optimism|provenance|tezos)\b/.test(text)
  ) {
    return { evidence: shelf.network };
  }
  if (/\b(bitcoin|btc|ethereum|eth|solana|sol|xrp|price|crashing|crash|pumping|dumped|fell|rising|falling|market)\b/.test(text)) {
    return { evidence: shelf.market };
  }
  if (/\b(research|brief|token|coin|protocol)\b/.test(text)) {
    return { evidence: shelf.research };
  }
  return { refusal: "No approved evidence source clearly matches this part, so Claimia would not guess." };
}

function money(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function readSession() {
  try {
    const raw = sessionStorage.getItem("claimiaInvestigation");
    const confirmed = sessionStorage.getItem("claimiaMockConfirmed") === "1";
    if (!raw) return { claim: null, confirmed };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.claim !== "string") return { claim: null, confirmed };
    const claim = parsed.claim.trim();
    if (claim.length < 12 || claim.length > 600) return { claim: null, confirmed };
    return { claim, confirmed };
  } catch {
    return { claim: null, confirmed: false };
  }
}

function setText(selector, text) {
  document.querySelector(selector).textContent = text;
}

function renderFindings(findings) {
  const list = document.querySelector("#findings-list");
  list.replaceChildren();
  findings.forEach((finding, index) => {
    const row = element("article", "finding");
    row.append(element("span", "part-num", String(index + 1)));
    const body = element("div");
    body.append(element("h3", "", finding.part));
    body.append(element("p", "why", finding.why));
    if (finding.figures && finding.figures.length) {
      const figures = element("div", "figures");
      finding.figures.forEach(([label, value]) => {
        const chip = element("span", "figure");
        chip.append(document.createTextNode(`${label}: `));
        chip.append(element("strong", "", value));
        figures.append(chip);
      });
      body.append(figures);
    }
    if (typeof finding.confidence === "number") {
      const conf = element("div", "conf");
      const label = element("p", "conf-label");
      label.append(element("span", "", "Confidence"));
      label.append(element("strong", "", `${finding.confidence} of 100`));
      const bar = element("div", "conf-bar");
      const fill = element("span", finding.cls);
      fill.style.width = `${finding.confidence}%`;
      bar.append(fill);
      conf.append(label, bar);
      body.append(conf);
    } else {
      const conf = element("div", "conf");
      const label = element("p", "conf-label");
      label.append(element("span", "", "Confidence"));
      label.append(element("strong", "", "Unavailable"));
      conf.append(label);
      body.append(conf);
    }
    const evidenceLine = element("p", "evidence-line");
    evidenceLine.append(document.createTextNode(finding.evidenceLabel || "Evidence examined: "));
    evidenceLine.append(element("strong", "", finding.evidence));
    body.append(evidenceLine);
    row.append(body);
    row.append(element("span", `stamp ${finding.cls}`, finding.verdict));
    list.append(row);
  });
}

function renderEvidence(rows, totalLabel, totalValue) {
  const list = document.querySelector("#evidence-list");
  list.replaceChildren();
  const head = element("div", "ev-head");
  head.setAttribute("aria-hidden", "true");
  head.append(element("span", "", "Evidence"), element("span", "", "Price"), element("span", "", "Status"));
  list.append(head);
  rows.forEach((row) => {
    const item = element("article", "ev-row");
    const main = element("div", "ev-main");
    main.append(element("h3", "", row.title));
    main.append(element("p", "ev-purpose", row.purpose));
    const meta = element("p", "ev-meta");
    meta.append(element("span", "", row.provider));
    meta.append(element("span", "", row.part));
    if (row.tx) {
      const txLine = element("span");
      txLine.append(document.createTextNode("Transaction "));
      const link = element("a", "", row.short);
      link.href = `https://basescan.org/tx/${row.tx}`;
      link.target = "_blank";
      link.rel = "noopener";
      link.title = row.tx;
      txLine.append(link);
      meta.append(txLine);
    }
    main.append(meta);
    item.append(main);
    item.append(element("p", "ev-price", row.price));
    const status = element("div", "ev-status");
    status.append(element("span", `pill ${row.pillCls}`, row.status));
    item.append(status);
    list.append(item);
  });
  const total = element("div", "ev-total");
  total.append(element("span", "", totalLabel), element("strong", "", totalValue));
  list.append(total);
}

function renderSummary(rows) {
  const body = document.querySelector("#summary-body");
  body.replaceChildren();
  rows.forEach(([label, text]) => {
    const row = element("div", "sum-row");
    row.append(element("p", "", label), element("p", "", text));
    body.append(row);
  });
}

function renderLimits(items) {
  const list = document.querySelector("#limits-list");
  list.replaceChildren();
  items.forEach((text) => {
    const item = element("li");
    item.append(element("span", "limit-dot", "!"));
    item.append(element("span", "", text));
    list.append(item);
  });
}

function renderLiveProof() {
  setText(
    "#hero-support",
    "This report is the real live proof investigation of 17 Dec 2026. Evidence was bought through the Blockchain IQ x402 API, and every verdict below traces back to it.",
  );
  setText("#report-label", "Live proof report");
  setText("#original-claim", `“${demoClaim}”`);
  const meta = document.querySelector("#claim-meta");
  meta.replaceChildren();
  const spent = element("span");
  spent.append(document.createTextNode("Evidence paid "));
  spent.append(element("strong", "", "$0.09"));
  meta.append(spent, element("span", "", "Live run, 17 Dec 2026"), element("span", "", "USDC on Base"));

  setText("#overall-title", "Mixed overall.");
  setText(
    "#overall-why",
    "One part is contradicted and two parts are mixed, so the whole claim does not hold as stated. The loudest wording is exactly where the evidence pushes back.",
  );
  setText(
    "#overall-note",
    "Confidence reflects evidence strength and freshness for each part. It is not a promise about what happens next.",
  );
  const stamp = document.querySelector("#overall-stamp");
  stamp.textContent = "Mixed";
  stamp.className = "big-stamp mixed";

  setText("#findings-note", "Each stamp names the evidence behind it.");
  renderFindings(liveFindings);

  setText("#evidence-note", "Bought live through x402. Prices paid, not estimates.");
  renderEvidence(
    liveEvidence.map((row) => ({
      ...row,
      provider: "Provider: Blockchain IQ x402 catalog",
      status: "Paid live",
      pillCls: "paid",
    })),
    "Total paid",
    "$0.09",
  );

  setText("#summary-stamp", "Live proof");
  renderSummary([
    ["Examined", "Solana network activity, Bitcoin price movement and scheduled market events."],
    ["Supported", "Nothing in full. Two parts lean partly the claimed way and stay mixed."],
    ["Contradicted", "Bitcoin crashing. The brief shows Bitcoin up over the last day."],
    ["Still uncertain", "Whether the ECB rate decision shakes the market. A calendar cannot prove that."],
  ]);

  renderLimits([
    "Evidence is a snapshot from 17 Dec 2026. Markets move after the receipt is written.",
    "Collapse and crash are wording claims. Claimia judges the numbers against that wording.",
    "A scheduled event can be confirmed. Its market effect stays a prediction.",
  ]);

  setText(
    "#cta-copy",
    "The receipt holds every purchase, price and transaction behind this report.",
  );
  setText("#cta-label", "View investigation receipt");
}

function renderMock(claim) {
  setText(
    "#hero-support",
    "Your claim ran through the mock flow, and mock mode buys no evidence. Claimia will not invent a verdict, so this report shows exactly what remains unproven.",
  );
  setText("#report-label", "Mock investigation");
  setText("#original-claim", `“${claim}”`);
  const meta = document.querySelector("#claim-meta");
  meta.replaceChildren();
  const spent = element("span");
  spent.append(document.createTextNode("Evidence paid "));
  spent.append(element("strong", "", "$0.00"));
  meta.append(spent, element("span", "", "Mock mode"), element("span", "", "Nothing examined yet"));

  setText("#overall-title", "Not enough evidence.");
  setText(
    "#overall-why",
    "No evidence was bought for this claim, so no part of it can be stamped yet. A plan is not proof.",
  );
  setText(
    "#overall-note",
    "Confidence is unavailable until real evidence is examined. Live paid runs happen from the repository with a dedicated wallet.",
  );
  const stamp = document.querySelector("#overall-stamp");
  stamp.textContent = "Not enough evidence";
  stamp.className = "big-stamp none";

  const parts = splitClaim(claim);
  const findings = [];
  const evidenceRows = [];
  const seen = new Set();
  parts.forEach((part, index) => {
    const routed = routePart(part);
    if (routed.refusal) {
      findings.push({
        part,
        verdict: "Not enough evidence",
        cls: "none",
        confidence: null,
        why: routed.refusal,
        evidence: "none approved",
        evidenceLabel: "Evidence planned: ",
      });
      return;
    }
    findings.push({
      part,
      verdict: "Not enough evidence",
      cls: "none",
      confidence: null,
      why: "Evidence was planned for this part, but mock mode bought nothing, so the part stays unexamined.",
      evidence: `${routed.evidence.title}, planned only`,
      evidenceLabel: "Evidence planned: ",
    });
    if (!seen.has(routed.evidence.title)) {
      seen.add(routed.evidence.title);
      evidenceRows.push({
        title: routed.evidence.title,
        purpose: "Planned on the evidence screen. Not bought and not examined.",
        provider: "Provider: Blockchain IQ x402 catalog",
        part: `For claim part ${index + 1}`,
        price: money(routed.evidence.priceCents),
        status: "Planned, not examined",
        pillCls: "planned",
      });
    }
  });

  setText("#findings-note", "Planned evidence is named. Nothing here was examined.");
  renderFindings(
    findings.length
      ? findings
      : [
          {
            part: claim,
            verdict: "Not enough evidence",
            cls: "none",
            confidence: null,
            why: "No testable parts were found, and mock mode bought nothing.",
            evidence: "none approved",
            evidenceLabel: "Evidence planned: ",
          },
        ],
  );

  setText("#evidence-note", "Planned prices from the approved shelf. Nothing paid.");
  renderEvidence(
    evidenceRows.length
      ? evidenceRows
      : [
          {
            title: "No evidence purchase",
            purpose: "Claimia will not guess where the shelf has no clear match.",
            provider: "No approved provider",
            part: "For this claim",
            price: "$0.00",
            status: "Refused",
            pillCls: "planned",
          },
        ],
    "Total paid",
    "$0.00",
  );

  setText("#summary-stamp", "Mock only");
  renderSummary([
    ["Examined", "Nothing yet. The mock flow priced the evidence and stopped there."],
    ["Supported", "Nothing. Support needs examined evidence."],
    ["Contradicted", "Nothing. Contradiction needs examined evidence too."],
    ["Still uncertain", "Every part of this claim, until a live paid run examines the evidence."],
  ]);

  renderLimits([
    "Mock mode spends no money and reads no evidence, by design.",
    "The public site holds no wallet. Never enter a private key here.",
    "The live proof report shows what a real paid run produces.",
  ]);

  setText(
    "#cta-copy",
    "See the real live proof receipt to know what a paid investigation leaves behind.",
  );
  setText("#cta-label", "View live proof receipt");
}

const session = readSession();
const isDemo = !session.claim || session.claim === demoClaim;
if (isDemo && !session.confirmed) {
  renderLiveProof();
} else {
  renderMock(session.claim || demoClaim);
}
