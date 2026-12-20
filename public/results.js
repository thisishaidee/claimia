/*
  Results page data rule.

  This page renders only a fresh Receipt object produced by the
  investigation engine. Every render, including refresh, reruns
  POST /api/investigate with the confirmed claim and budget. Browser
  storage holds no receipt contents, only that investigation reference.

  There is no claim splitting, evidence routing, verdict or payment logic
  in this file, and no hardcoded live or mock findings. Legacy stored
  receipt contents are cleared and never rendered, so tampering with a
  verdict, price, total or transaction reference cannot create proof.
  The historical live proof stays on its own separate labelled page.
*/

const LEGACY_RECEIPT_STORAGE_KEY = "claimiaReceipt";
const RECEIPT_REFERENCE_STORAGE_KEY = "claimiaReceiptReference";
const INVESTIGATION_STORAGE_KEY = "claimiaInvestigation";
const CONFIRMED_STORAGE_KEY = "claimiaMockConfirmed";
const STAMPS = new Set(["supported", "contradicted", "mixed", "not enough evidence"]);
const STAMP_LABEL = {
  supported: "Supported",
  contradicted: "Contradicted",
  mixed: "Mixed",
  "not enough evidence": "Not enough evidence",
};
const STAMP_CLASS = {
  supported: "supported",
  contradicted: "contradicted",
  mixed: "mixed",
  "not enough evidence": "none",
};

function money(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function setText(selector, text) {
  document.querySelector(selector).textContent = text;
}
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function isText(value) {
  return typeof value === "string" && value.length > 0;
}
function isCents(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100;
}
function prettyDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/*
  Structural validation of the fresh mock API response before rendering,
  mirroring the receipt page. Totals must agree with purchases and only
  a mock receipt with no transaction and no payer is accepted.
*/
function validateReceipt(value) {
  if (!isRecord(value)) return null;
  const receipt = value;
  if (!isText(receipt.originalClaim) || receipt.originalClaim.length > 600) return null;
  if (!isText(receipt.createdAt) || Number.isNaN(new Date(receipt.createdAt).getTime())) return null;
  if (receipt.mode !== "mock") return null;
  if (!isCents(receipt.totalSpentCents) || !isCents(receipt.budgetCents)) return null;
  if (receipt.budgetCents < 1 || receipt.totalSpentCents > receipt.budgetCents) return null;
  if (!isRecord(receipt.shoppingList)) return null;
  const list = receipt.shoppingList;
  if (!Array.isArray(list.items) || !Array.isArray(list.refusals)) return null;
  if (!isCents(list.totalCents) || list.budgetCents !== receipt.budgetCents) return null;
  if (typeof list.withinBudget !== "boolean") return null;
  if (!Array.isArray(receipt.purchases) || !Array.isArray(receipt.verdicts)) return null;
  if (receipt.verdicts.length === 0 || receipt.purchases.length > 3) return null;

  let plannedCents = 0;
  for (const item of list.items) {
    if (!isRecord(item) || !isText(item.id) || !isText(item.title)) return null;
    if (!isText(item.url) || !isText(item.path) || !isText(item.reason)) return null;
    if (!isCents(item.priceCents) || !Array.isArray(item.servesClaims)) return null;
    if (!item.servesClaims.every(isText)) return null;
    plannedCents += item.priceCents;
  }
  if (plannedCents !== list.totalCents) return null;
  for (const refusal of list.refusals) {
    if (!isRecord(refusal) || !isText(refusal.text) || !isText(refusal.reason)) return null;
  }

  let spentCents = 0;
  for (const purchase of receipt.purchases) {
    if (!isRecord(purchase) || !isText(purchase.evidenceId) || !isText(purchase.title)) return null;
    if (!isText(purchase.path) || !isCents(purchase.priceCents)) return null;
    if (purchase.mode !== "mock" || !isText(purchase.network)) return null;
    if (purchase.transaction !== null || purchase.payer !== null) return null;
    spentCents += purchase.priceCents;
  }
  if (spentCents !== receipt.totalSpentCents) return null;

  for (const verdict of receipt.verdicts) {
    if (!isRecord(verdict) || !isRecord(verdict.claim)) return null;
    if (!isText(verdict.claim.id) || !isText(verdict.claim.text)) return null;
    if (!STAMPS.has(verdict.stamp)) return null;
    if (!Number.isInteger(verdict.confidence) || verdict.confidence < 0 || verdict.confidence > 100) return null;
    if (!isText(verdict.explanation) || !Array.isArray(verdict.evidenceTitles)) return null;
    if (!verdict.evidenceTitles.every(isText)) return null;
  }
  return receipt;
}

function validateEnvelope(value) {
  if (!isRecord(value) || !isText(value.receiptId)) return null;
  const receipt = validateReceipt(value.receipt);
  if (!receipt) return null;
  return { receiptId: value.receiptId, receipt };
}


function expectedReceiptId(receipt) {
  const issued = new Date(receipt.createdAt);
  const stamp = Number.isNaN(issued.getTime())
    ? "UNDATED"
    : `${issued.getUTCFullYear()}${String(issued.getUTCMonth() + 1).padStart(2, "0")}${String(issued.getUTCDate()).padStart(2, "0")}`;
  let hash = 0;
  for (const character of `${receipt.createdAt}:${receipt.originalClaim}`) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return `RCP ${stamp} ${hash.toString(16).toUpperCase().padStart(8, "0").slice(-4)}`;
}

function receiptMatchesInvestigation(envelope, investigation) {
  return Boolean(envelope && investigation) &&
    envelope.receipt.mode === "mock" &&
    envelope.receipt.originalClaim === investigation.claim &&
    envelope.receipt.budgetCents === investigation.budgetCents &&
    envelope.receiptId === expectedReceiptId(envelope.receipt);
}

function storeReceiptReference(envelope, investigation) {
  try {
    sessionStorage.setItem(RECEIPT_REFERENCE_STORAGE_KEY, JSON.stringify({
      receiptId: envelope.receiptId,
      claim: investigation.claim,
      budgetCents: investigation.budgetCents,
      mode: "mock",
    }));
  } catch { /* The reference is a hint only; server data is authoritative. */ }
}

function clearStoredReceipt() {
  try { sessionStorage.removeItem(LEGACY_RECEIPT_STORAGE_KEY); } catch { /* Storage unavailable. */ }
}


function readInvestigation() {
  try {
    const raw = sessionStorage.getItem(INVESTIGATION_STORAGE_KEY);
    const confirmed = sessionStorage.getItem(CONFIRMED_STORAGE_KEY) === "1";
    if (!raw || !confirmed) return null;
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed) || typeof parsed.claim !== "string") return null;
    const claim = parsed.claim.trim();
    if (claim.length < 12 || claim.length > 600) return null;
    if (!Number.isInteger(parsed.budgetCents) || parsed.budgetCents < 1 || parsed.budgetCents > 100) return null;
    return { claim, budgetCents: parsed.budgetCents, mode: "mock" };
  } catch {
    return null;
  }
}

async function requestMockReceipt(investigation) {
  const response = await fetch("/api/investigate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(investigation),
  });
  const value = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(value && isText(value.error) ? value.error : "The mock investigation could not be run.");
  }
  const envelope = validateEnvelope(value);
  if (!envelope || !receiptMatchesInvestigation(envelope, investigation)) {
    throw new Error("The investigation returned a receipt this page cannot verify.");
  }
  return envelope;
}

/*
  Presentation summary only. The stamps themselves come from the engine
  verdicts; this counts them for the headline and invents no new verdict.
*/
function overallSummary(receipt) {
  const stamps = receipt.verdicts.map((verdict) => verdict.stamp);
  const counts = new Map();
  for (const stamp of stamps) counts.set(stamp, (counts.get(stamp) || 0) + 1);
  const parts = [...counts.entries()].map(
    ([stamp, count]) => `${count} ${STAMP_LABEL[stamp].toLowerCase()}`,
  );
  let title;
  let stamp;
  if (counts.size === 1) {
    stamp = stamps[0];
    title = stamp === "not enough evidence" ? "Not enough evidence." : `${STAMP_LABEL[stamp]} overall.`;
  } else {
    stamp = "mixed";
    title = "Mixed overall.";
  }
  return {
    title,
    stamp,
    label: title.replace(/\.$/, ""),
    why: `The engine stamped ${receipt.verdicts.length} ${receipt.verdicts.length === 1 ? "part" : "parts"}: ${parts.join(", ")}. Each stamp below names the evidence behind it.`,
  };
}

function claimNumbers(receipt, claimIds) {
  const numbers = claimIds
    .map((id) => receipt.verdicts.findIndex((verdict) => verdict.claim.id === id) + 1)
    .filter((number) => number > 0);
  if (numbers.length === 0) return "For this claim";
  if (numbers.length === 1) return `For claim part ${numbers[0]}`;
  return `For claim parts ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

function renderStats(cards) {
  const grid = document.querySelector("#stats-grid");
  grid.replaceChildren();
  cards.forEach(([label, value, sub]) => {
    const stat = element("div", "stat");
    stat.append(element("span", "stat-label", label), element("strong", "", value), element("span", "stat-sub", sub));
    grid.append(stat);
  });
}

const EVIDENCE_CATEGORY = {
  brief: "Market movement",
  network: "Network activity",
  "event-risk": "Scheduled events",
  stablecoins: "Stablecoin control information",
  "stablecoin-events": "Blacklist and freeze history",
  research: "Coin research",
};
const VERDICT_MEANING = {
  supported: "Why: the examined evidence supports this part as worded. Limit: it does not prove anything beyond the evidence shown.",
  contradicted: "Why: the examined evidence goes against this part as worded. Limit: a differently worded claim could need different evidence.",
  mixed: "Why: the evidence fits only part of this claim, points in different directions, or leaves a prediction unresolved. Limit: Claimia does not turn that uncertainty into a clear yes or no.",
  "not enough evidence": "Why: the approved evidence available does not settle this part. Limit: Claimia will not guess, and missing evidence is not proof either way.",
};

function renderFindings(receipt) {
  const list = document.querySelector("#findings-list");
  list.replaceChildren();
  receipt.verdicts.forEach((verdict, index) => {
    const row = element("article", "finding");
    row.append(element("span", "part-num", String(index + 1)));
    const body = element("div");
    body.append(element("h3", "", verdict.claim.text));
    body.append(element("p", "why", verdict.explanation));
    body.append(element("p", "verdict-meaning", VERDICT_MEANING[verdict.stamp]));
    const conf = element("div", "conf");
    const label = element("p", "conf-label");
    label.append(element("span", "", "Confidence guide, not a guarantee of truth"), element("strong", "", `${verdict.confidence} of 100`));
    const bar = element("div", "conf-bar");
    const fill = element("span", STAMP_CLASS[verdict.stamp]);
    fill.style.width = `${verdict.confidence}%`;
    bar.append(fill);
    conf.append(label, bar);
    body.append(conf);
    const evidenceLine = element("p", "evidence-line");
    evidenceLine.append(
      document.createTextNode("Evidence examined: "),
      element("strong", "", verdict.evidenceTitles.length ? verdict.evidenceTitles.join(", ") : "none"),
    );
    body.append(evidenceLine);
    row.append(body);
    row.append(element("span", `stamp ${STAMP_CLASS[verdict.stamp]}`, STAMP_LABEL[verdict.stamp]));
    list.append(row);
  });
}

function ledgerRows(receipt) {
  const rows = [];
  const relationFor = (claimIds) => {
    const related = receipt.verdicts.filter((verdict) => claimIds.includes(verdict.claim.id));
    if (!related.length) return "Context for this investigation";
    const stamps = [...new Set(related.map((verdict) => verdict.stamp))];
    if (stamps.length === 1 && stamps[0] === "supported") return "Supports the related claim part";
    if (stamps.length === 1 && stamps[0] === "contradicted") return "Contradicts the related claim part";
    if (stamps.length === 1 && stamps[0] === "not enough evidence") return "Missing or insufficient evidence for the related claim part";
    return "Context: the related verdict is mixed or differs by claim part";
  };
  const subjectsFor = (claimIds) => {
    const subjects = receipt.verdicts
      .filter((verdict) => claimIds.includes(verdict.claim.id))
      .map((verdict) => verdict.claim.subject)
      .filter(Boolean);
    return subjects.length ? [...new Set(subjects)].join(", ") : null;
  };
  const findingFor = (claimIds) => receipt.verdicts
    .filter((verdict) => claimIds.includes(verdict.claim.id))
    .map((verdict) => verdict.explanation)
    .join(" ");
  for (const item of receipt.shoppingList.items) {
    const purchase = receipt.purchases.find(
      (candidate) => candidate.evidenceId === item.id && candidate.path === item.path,
    );
    rows.push({
      category: EVIDENCE_CATEGORY[item.id] || "Approved evidence",
      title: item.title,
      purpose: item.reason,
      finding: findingFor(item.servesClaims),
      relation: relationFor(item.servesClaims),
      subject: subjectsFor(item.servesClaims),
      provider: "Blockchain IQ approved catalog",
      sourcePath: item.path,
      investigatedAt: receipt.createdAt,
      part: claimNumbers(receipt, item.servesClaims),
      price: money(item.priceCents),
      priceLabel: purchase ? "Simulated price" : "Planned price, not purchased",
      status: purchase ? "Simulated purchase" : "Not purchased",
      pillCls: purchase ? "mock" : "planned",
      simulated: Boolean(purchase),
    });
  }
  for (const purchase of receipt.purchases) {
    const planned = receipt.shoppingList.items.some(
      (item) => item.id === purchase.evidenceId && item.path === purchase.path,
    );
    if (!planned) {
      rows.push({
        category: EVIDENCE_CATEGORY[purchase.evidenceId] || "Approved evidence",
        title: purchase.title,
        purpose: "Purchased evidence recorded by the engine.",
        finding: "",
        relation: "Context for this investigation",
        subject: null,
        provider: "Blockchain IQ approved catalog",
        sourcePath: purchase.path,
        investigatedAt: receipt.createdAt,
        part: "For this claim",
        price: money(purchase.priceCents),
        priceLabel: "Simulated price",
        status: "Simulated purchase",
        pillCls: "mock",
        simulated: true,
      });
    }
  }
  for (const refusal of receipt.shoppingList.refusals) {
    rows.push({
      category: refusal.evidenceTitle ? "Approved evidence held back" : "Missing or unavailable evidence",
      title: refusal.evidenceTitle || "No evidence purchase",
      purpose: refusal.reason,
      finding: "No evidence finding was returned for this part.",
      relation: "Missing or unavailable evidence",
      subject: refusal.claimIds ? subjectsFor(refusal.claimIds) : null,
      provider: refusal.evidenceTitle ? "Blockchain IQ approved catalog" : "No approved source selected",
      sourcePath: null,
      investigatedAt: receipt.createdAt,
      part: refusal.text,
      price: money(0),
      priceLabel: "Nothing purchased",
      status: "Refused",
      pillCls: "refused",
      simulated: false,
    });
  }
  return rows;
}

function renderEvidence(receipt) {
  const list = document.querySelector("#evidence-list");
  list.replaceChildren();
  const head = element("div", "ev-head");
  head.setAttribute("aria-hidden", "true");
  head.append(element("span", "", "Evidence"), element("span", "", "Price"), element("span", "", "Status"));
  list.append(head);
  const rows = ledgerRows(receipt);
  if (rows.length === 0) {
    const item = element("article", "ev-row");
    const main = element("div", "ev-main");
    main.append(
      element("h3", "", "No evidence purchase"),
      element("p", "ev-purpose", "The shopping list was empty for this investigation."),
    );
    const meta = element("p", "ev-meta");
    meta.append(element("span", "", "Nothing was bought, simulated or otherwise."));
    main.append(meta);
    const status = element("div", "ev-status");
    status.append(element("span", "pill planned", "Nothing bought"));
    item.append(main, element("p", "ev-price", money(0)), status);
    list.append(item);
  } else {
    rows.forEach((row) => {
      const item = element("article", "ev-row");
      const main = element("div", "ev-main");
      main.append(element("p", "ev-category", row.category));
      main.append(element("h3", "", row.title));
      main.append(element("p", "ev-purpose", row.purpose));
      if (row.finding) main.append(element("p", "ev-finding", `Finding: ${row.finding}`));
      main.append(element("p", "ev-relation", row.relation));
      const meta = element("p", "ev-meta");
      meta.append(element("span", "", `Source: ${row.provider}`));
      if (row.sourcePath) meta.append(element("span", "", `Catalog path: ${row.sourcePath}`));
      if (row.subject) meta.append(element("span", "", `Asset or network: ${row.subject}`));
      meta.append(element("span", "", `Investigation date: ${prettyDate(row.investigatedAt)}`));
      meta.append(element("span", "", row.part));
      meta.append(element("span", "", `${row.priceLabel}: ${row.price}`));
      if (row.simulated) {
        meta.append(element("span", "", "Simulated payment. No transaction exists."));
      }
      main.append(meta);
      item.append(main);
      item.append(element("p", "ev-price", row.price));
      const status = element("div", "ev-status");
      status.append(element("span", `pill ${row.pillCls}`, row.status));
      item.append(status);
      list.append(item);
    });
  }
  const total = element("div", "ev-total");
  total.append(element("span", "", "Total simulated"), element("strong", "", money(receipt.totalSpentCents)));
  list.append(total);
  return rows;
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

function partsWithStamp(receipt, stamp) {
  return receipt.verdicts.filter((verdict) => verdict.stamp === stamp);
}
function describeParts(verdicts, emptyText) {
  if (verdicts.length === 0) return emptyText;
  return verdicts.map((verdict) => verdict.claim.text).join("; ") + ".";
}

function renderResults(envelope) {
  const { receipt, receiptId } = envelope;
  const overall = overallSummary(receipt);
  const remainingCents = receipt.budgetCents - receipt.totalSpentCents;
  const notPurchased = ledgerRows(receipt).filter((row) => row.status !== "Simulated purchase").length;

  setText(
    "#hero-support",
    "This report comes from the actual receipt your mock investigation generated. Purchases are simulated, so no real payment was made and no transaction exists.",
  );
  setText("#report-label", "Mock investigation report");
  setText("#original-claim", `“${receipt.originalClaim}”`);
  const meta = document.querySelector("#claim-meta");
  meta.replaceChildren();
  const spent = element("span");
  spent.append(document.createTextNode("Simulated evidence "));
  spent.append(element("strong", "", money(receipt.totalSpentCents)));
  meta.append(
    spent,
    element("span", "", `Budget ${money(receipt.budgetCents)}, remaining ${money(remainingCents)}`),
    element("span", "", `Mock run, ${prettyDate(receipt.createdAt)}`),
    element("span", "", `Receipt ${receiptId}`),
  );

  setText("#overall-title", overall.title);
  setText("#overall-why", overall.why);
  setText(
    "#overall-note",
    "Mock mode. Confidence is a guide to evidence strength, not a guarantee of truth and not a promise about what happens next.",
  );
  const stamp = document.querySelector("#overall-stamp");
  stamp.textContent = STAMP_LABEL[overall.stamp];
  stamp.className = `big-stamp ${STAMP_CLASS[overall.stamp]}`;

  renderStats([
    ["Claim parts", String(receipt.verdicts.length), "examined one by one"],
    ["Simulated evidence", money(receipt.totalSpentCents), `of a ${money(receipt.budgetCents)} budget`],
    ["Not purchased", String(notPurchased), "refused or left unbought"],
    ["Mode", "Mock", "simulated, nothing paid"],
  ]);

  setText("#findings-note", "Mock investigation. Each verdict explains why it was reached, its limit, and the simulated evidence behind it.");
  renderFindings(receipt);

  setText("#evidence-note", "Evidence is shown with its category, finding, source, relation to the claim and simulated price. No money moved and no transaction exists.");
  renderEvidence(receipt);

  setText("#summary-stamp", "Mock only");
  renderSummary([
    [
      "Examined",
      receipt.purchases.length
        ? receipt.purchases.map((purchase) => purchase.title).join(", ") + ", simulated."
        : "No evidence was purchased in this mock run.",
    ],
    ["Supported", describeParts(partsWithStamp(receipt, "supported"), "No part was stamped supported.")],
    ["Contradicted", describeParts(partsWithStamp(receipt, "contradicted"), "No part was stamped contradicted.")],
    [
      "Still uncertain",
      describeParts(
        receipt.verdicts.filter(
          (verdict) => verdict.stamp === "mixed" || verdict.stamp === "not enough evidence",
        ),
        "Nothing. Every part reached a clear stamp in this mock run.",
      ),
    ],
  ]);

  renderLimits([
    "Mock mode simulates purchases with fixture evidence. No real payment was made and no real blockchain transaction occurred.",
    "Confidence is not a guarantee of truth. Missing, mixed or unsupported evidence stays visible instead of being guessed.",
    "The public site holds no wallet. Never enter a private key here.",
    "Live paid runs happen from the repository with a dedicated wallet. The historical live proof is kept separate and labelled.",
  ]);

  setText(
    "#cta-copy",
    `Receipt ${receiptId} holds this same investigation: every simulated purchase, refusal, price and stamp.`,
  );
  setText("#cta-label", "View investigation receipt");
  document.querySelector("#cta-link").href = "/receipt.html";
}

function renderEmpty(message) {
  setText(
    "#hero-support",
    "No investigation has run in this session yet, so there are no results to show. Claimia will not invent a verdict.",
  );
  setText("#report-label", "No investigation yet");
  setText("#original-claim", "No investigation results are available yet.");
  const meta = document.querySelector("#claim-meta");
  meta.replaceChildren(
    element("span", "", "Complete a mock investigation first. This page will then show its actual results."),
  );

  setText("#overall-title", "Start an investigation.");
  setText(
    "#overall-why",
    message || "Results appear here after a mock investigation is completed. Nothing has been examined in this session.",
  );
  setText("#overall-note", "No payment, transaction or wallet is shown, because none exists for this session.");
  const stamp = document.querySelector("#overall-stamp");
  stamp.textContent = "No results";
  stamp.className = "big-stamp none";

  renderStats([
    ["Claim parts", "0", "nothing examined yet"],
    ["Simulated evidence", money(0), "no investigation has run"],
    ["Not purchased", "0", "nothing planned yet"],
    ["Mode", "None", "no run in this session"],
  ]);

  setText("#findings-note", "Nothing has been examined in this session.");
  const findings = document.querySelector("#findings-list");
  findings.replaceChildren(
    element("p", "empty-note", "No findings yet. Findings appear after an investigation is completed."),
  );

  setText("#evidence-note", "Nothing has been bought in this session.");
  const evidence = document.querySelector("#evidence-list");
  evidence.replaceChildren(
    element("p", "empty-note", "No evidence ledger yet. No payment is being claimed here."),
  );

  setText("#summary-stamp", "Empty");
  renderSummary([
    ["Examined", "Nothing yet."],
    ["Supported", "Nothing. Support needs examined evidence."],
    ["Contradicted", "Nothing. Contradiction needs examined evidence too."],
    ["Still uncertain", "Everything, until an investigation runs."],
  ]);

  renderLimits([
    "Mock mode simulates purchases and spends no real money, by design.",
    "The public site holds no wallet. Never enter a private key here.",
    "The historical live proof is kept separate and labelled, so it is never confused with your investigation.",
  ]);

  setText("#cta-copy", "Start with a claim. The receipt will hold whatever the investigation actually does.");
  setText("#cta-label", "Start an investigation");
  document.querySelector("#cta-link").href = "/workspace.html";
}

async function initialiseResults() {
  renderEmpty("Loading the results for this session.");
  try {
    const investigation = readInvestigation();
    clearStoredReceipt();
    if (!investigation) {
      renderEmpty();
      return;
    }
    const envelope = await requestMockReceipt(investigation);
    storeReceiptReference(envelope, investigation);
    renderResults(envelope);
  } catch (error) {
    renderEmpty(
      error instanceof Error
        ? `${error.message} No results are shown rather than inventing them.`
        : "The results could not be loaded. No results are shown rather than inventing them.",
    );
  }
}

initialiseResults();
