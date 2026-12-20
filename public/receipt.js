/*
  Receipt page data rule.

  This page renders only a Receipt object produced by the investigation
  engine. Every mock receipt render, including refresh, reruns
  POST /api/investigate, which runs runClaimia on the server with
  MockPaymentClient. Browser storage holds only the confirmed claim,
  budget and a non authoritative receipt reference, never receipt
  contents. The separate
  historical live proof page loads its recorded Receipt object from
  /live-proof-receipt.json.

  There is no claim splitting, evidence routing, verdict or payment logic
  in this file. Stored receipt contents are never trusted or rendered:
  any legacy claimiaReceipt value is cleared, and tampered verdicts,
  prices, totals or transaction references cannot become authentic by
  keeping a receipt ID. Only a fresh server response is rendered.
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

let currentReceipt = null;
let currentReceiptId = "";
let currentSource = "";
let receiptText = "";
let shareState = null;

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
function shortAddress(value) {
  return value && value.length > 12 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;
}
function shortHash(value) {
  return value && value.length > 18 ? `${value.slice(0, 10)}…${value.slice(-6)}` : value;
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
  Structural validation of the fresh server response before rendering.
  Totals must agree with purchases, the shopping list must agree with
  its items, and a mock receipt must carry no transaction or payer. A
  live receipt is accepted only from the server recorded historical
  proof file, never from browser storage.
*/
function validateReceipt(value, { allowLive = false } = {}) {
  if (!isRecord(value)) return null;
  const receipt = value;
  if (!isText(receipt.originalClaim) || receipt.originalClaim.length > 600) return null;
  if (!isText(receipt.createdAt) || Number.isNaN(new Date(receipt.createdAt).getTime())) return null;
  if (receipt.mode !== "mock" && receipt.mode !== "live") return null;
  if (receipt.mode === "live" && !allowLive) return null;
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
    if (purchase.mode !== receipt.mode || !isText(purchase.network)) return null;
    if (receipt.mode === "mock") {
      if (purchase.transaction !== null || purchase.payer !== null) return null;
    } else {
      if (
        purchase.transaction !== null &&
        !/^0x[0-9a-fA-F]{64}$/.test(purchase.transaction)
      ) return null;
      if (purchase.payer !== null && !/^0x[0-9a-fA-F]{40}$/.test(purchase.payer)) return null;
    }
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

function validateEnvelope(value, options) {
  if (!isRecord(value) || !isText(value.receiptId)) return null;
  const receipt = validateReceipt(value.receipt, options);
  if (!receipt) return null;
  return { receiptId: value.receiptId, receipt, source: isText(value.source) ? value.source : "" };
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
  const envelope = validateEnvelope(value, { allowLive: false });
  if (!envelope || !receiptMatchesInvestigation(envelope, investigation)) {
    throw new Error("The investigation returned a receipt this page cannot verify.");
  }
  return { ...envelope, source: "mock-investigation" };
}

async function loadHistoricalReceipt() {
  const response = await fetch("/live-proof-receipt.json", { cache: "no-store" });
  if (!response.ok) throw new Error("The historical live proof receipt could not be loaded.");
  const envelope = validateEnvelope(await response.json(), { allowLive: true });
  if (!envelope || envelope.receipt.mode !== "live") {
    throw new Error("The historical live proof receipt could not be verified.");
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
  } else if (counts.has("not enough evidence") && counts.size === 2 && counts.has("supported")) {
    stamp = "mixed";
    title = "Mixed overall.";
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

function renderFindings(receipt) {
  const list = document.querySelector("#findings-list");
  list.replaceChildren();
  receipt.verdicts.forEach((verdict, index) => {
    const row = element("article", "finding");
    row.append(element("span", "part-num", String(index + 1)));
    const body = element("div");
    body.append(element("h3", "", verdict.claim.text), element("p", "why", verdict.explanation));
    const conf = element("div", "conf");
    const label = element("p", "conf-label");
    label.append(
      element("span", "", "Confidence"),
      element("strong", "", `${verdict.confidence} of 100`),
    );
    const bar = element("div", "conf-bar");
    const fill = element("span", STAMP_CLASS[verdict.stamp]);
    fill.style.width = `${verdict.confidence}%`;
    bar.append(fill);
    conf.append(label, bar);
    body.append(conf);
    const line = element("p", "evidence-line");
    line.append(
      document.createTextNode("Evidence examined: "),
      element("strong", "", verdict.evidenceTitles.length ? verdict.evidenceTitles.join(", ") : "none"),
    );
    body.append(line);
    row.append(body, element("span", `stamp ${STAMP_CLASS[verdict.stamp]}`, STAMP_LABEL[verdict.stamp]));
    list.append(row);
  });
}

function ledgerRows(receipt) {
  const rows = [];
  for (const item of receipt.shoppingList.items) {
    const purchase = receipt.purchases.find(
      (candidate) => candidate.evidenceId === item.id && candidate.path === item.path,
    );
    rows.push({
      title: item.title,
      purpose: item.reason,
      provider: item.path,
      part: claimNumbers(receipt, item.servesClaims),
      price: money(item.priceCents),
      priceCents: item.priceCents,
      status: purchase
        ? receipt.mode === "live"
          ? "Paid live"
          : "Simulated purchase"
        : "Not purchased",
      pillCls: purchase ? (receipt.mode === "live" ? "paid" : "mock") : "planned",
      purchase: purchase || null,
      refusal: null,
    });
  }
  for (const purchase of receipt.purchases) {
    const planned = receipt.shoppingList.items.some(
      (item) => item.id === purchase.evidenceId && item.path === purchase.path,
    );
    if (!planned) {
      rows.push({
        title: purchase.title,
        purpose: "Purchased evidence recorded by the engine.",
        provider: purchase.path,
        part: "For this claim",
        price: money(purchase.priceCents),
        priceCents: purchase.priceCents,
        status: receipt.mode === "live" ? "Paid live" : "Simulated purchase",
        pillCls: receipt.mode === "live" ? "paid" : "mock",
        purchase,
        refusal: null,
      });
    }
  }
  for (const refusal of receipt.shoppingList.refusals) {
    rows.push({
      title: "Refused to buy",
      purpose: refusal.reason,
      provider: "No evidence purchase",
      part: refusal.text,
      price: money(0),
      priceCents: 0,
      status: "Refused",
      pillCls: "refused",
      purchase: null,
      refusal,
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
    const status = element("div", "ev-status");
    status.append(element("span", "pill planned", "Nothing bought"));
    item.append(main, element("p", "ev-price", money(0)), status);
    list.append(item);
    return rows;
  }
  rows.forEach((row) => {
    const item = element("article", "ev-row");
    const main = element("div", "ev-main");
    main.append(element("h3", "", row.title), element("p", "ev-purpose", row.purpose));
    const meta = element("p", "ev-meta");
    meta.append(element("span", "", row.provider), element("span", "", row.part));
    if (row.purchase && row.purchase.transaction) {
      const txLine = element("span");
      const link = element("a", "", shortHash(row.purchase.transaction));
      link.href = `https://basescan.org/tx/${row.purchase.transaction}`;
      link.target = "_blank";
      link.rel = "noopener";
      link.title = row.purchase.transaction;
      txLine.append(document.createTextNode("Transaction "), link);
      meta.append(txLine);
    } else if (row.purchase && receipt.mode === "mock") {
      meta.append(element("span", "", "Simulated payment. No transaction exists."));
    } else if (row.purchase && receipt.mode === "live") {
      meta.append(element("span", "", "Transaction proof was not returned by the seller."));
    }
    if (row.purchase && row.purchase.payer) {
      meta.append(element("span", "", `Payer ${shortAddress(row.purchase.payer)}`));
    }
    main.append(meta);
    const status = element("div", "ev-status");
    status.append(element("span", `pill ${row.pillCls}`, row.status));
    item.append(main, element("p", "ev-price", row.price), status);
    list.append(item);
  });
  return rows;
}

function buildReceiptText(receipt, receiptId, overall, rows) {
  const remainingCents = receipt.budgetCents - receipt.totalSpentCents;
  const lines = [
    "CLAIMIA EVIDENCE RECEIPT",
    `Receipt ${receiptId}. Issued ${prettyDate(receipt.createdAt)}. ${receipt.mode === "live" ? "Live" : "Mock"} mode.`,
    "",
    `Original claim: ${receipt.originalClaim}`,
    "",
    `Final verdict: ${overall.label}.`,
    overall.why,
    "",
    "Findings:",
    ...receipt.verdicts.map(
      (verdict, index) =>
        `${index + 1}. ${verdict.claim.text}: ${STAMP_LABEL[verdict.stamp]}, confidence ${verdict.confidence} of 100. ${verdict.explanation} Evidence: ${verdict.evidenceTitles.length ? verdict.evidenceTitles.join(", ") : "none"}.`,
    ),
    "",
    "Evidence ledger:",
    ...(rows.length
      ? rows.map((row) => {
          const proof = row.purchase && row.purchase.transaction
            ? `, transaction ${row.purchase.transaction}`
            : row.purchase && receipt.mode === "mock"
              ? ", simulated payment, no transaction exists"
              : "";
          return `${row.title}: ${row.price}, ${row.status}${proof}. ${row.purpose}`;
        })
      : ["No evidence purchase."]),
    "",
    `Total spent ${money(receipt.totalSpentCents)}. Budget ${money(receipt.budgetCents)}. Remaining ${money(remainingCents)}.`,
    receipt.mode === "live"
      ? "Live mode. Payment details are shown only where the recorded purchase returned them."
      : "Mock mode. Simulated purchases only. No real payment was made and no real blockchain transaction occurred.",
    "",
    "Every claim leaves a trail. Keep the receipt.",
  ];
  return lines.join("\n");
}

function setActionsEnabled(enabled) {
  for (const selector of ["#download-html-btn", "#print-btn", "#download-btn", "#copy-btn", "#share-x-btn", "#share-btn"]) {
    const button = document.querySelector(selector);
    if (button) button.disabled = !enabled;
  }
}

function renderReceipt(envelope) {
  const { receipt, receiptId } = envelope;
  currentReceipt = receipt;
  currentReceiptId = receiptId;
  currentSource = envelope.source || "";
  const overall = overallSummary(receipt);
  const remainingCents = receipt.budgetCents - receipt.totalSpentCents;
  const historical = currentSource === "historical-live-proof";

  setText("#receipt-no", receiptId);
  setText("#receipt-date", `Issued ${prettyDate(receipt.createdAt)}`);
  const pill = document.querySelector("#mode-pill");
  pill.textContent = historical ? "Historical live proof" : receipt.mode === "live" ? "Live" : "Mock";
  pill.className = receipt.mode === "mock" ? "mode-pill mock" : "mode-pill";
  setText("#original-claim", `“${receipt.originalClaim}”`);
  setText("#overall-title", overall.title);
  setText("#overall-why", overall.why);
  const stamp = document.querySelector("#overall-stamp");
  stamp.textContent = STAMP_LABEL[overall.stamp];
  stamp.className = `big-stamp ${STAMP_CLASS[overall.stamp]}`;
  setText(
    "#findings-note",
    receipt.mode === "mock"
      ? "Mock investigation. Stamps use simulated evidence from the engine."
      : "Each stamp names the evidence behind it.",
  );
  setText(
    "#evidence-note",
    receipt.mode === "mock"
      ? "Simulated purchases. No money moved."
      : "Bought live through x402. Prices paid, not estimates.",
  );
  renderFindings(receipt);
  const rows = renderEvidence(receipt);
  setText("#total-spent", money(receipt.totalSpentCents));
  setText("#budget", money(receipt.budgetCents));
  setText("#remaining", money(remainingCents));
  const payers = [...new Set(receipt.purchases.map((purchase) => purchase.payer).filter(Boolean))];
  setText(
    "#payment-line",
    receipt.mode === "mock"
      ? `Mock mode. ${money(receipt.totalSpentCents)} of simulated evidence purchases. No real payment was made and no real blockchain transaction occurred.`
      : `Live mode. Paid in USDC on Base${payers.length ? ` from ${payers.map(shortAddress).join(", ")}` : ""}. Select a hash in the ledger to open it on Basescan.`,
  );
  receiptText = buildReceiptText(receipt, receiptId, overall, rows);
  shareState = {
    live: receipt.mode === "live",
    historical,
    claim: receipt.originalClaim,
    verdict: overall.label,
    total: money(receipt.totalSpentCents),
  };
  setActionsEnabled(true);
}

function renderEmpty(message) {
  currentReceipt = null;
  currentReceiptId = "";
  currentSource = "";
  receiptText = "";
  shareState = null;
  setText("#receipt-no", "No receipt yet");
  setText("#receipt-date", "No investigation receipt is available yet");
  const pill = document.querySelector("#mode-pill");
  pill.textContent = "Empty";
  pill.className = "mode-pill mock";
  setText("#original-claim", "No investigation receipt is available yet.");
  setText("#overall-title", "Start an investigation.");
  setText(
    "#overall-why",
    message || "Complete a mock investigation first. This page will then show the actual receipt generated by the engine.",
  );
  const stamp = document.querySelector("#overall-stamp");
  stamp.textContent = "No receipt";
  stamp.className = "big-stamp none";
  setText("#findings-note", "Nothing has been examined in this session.");
  setText("#evidence-note", "Nothing has been bought in this session.");
  const findings = document.querySelector("#findings-list");
  findings.replaceChildren(element("p", "empty-note", "No findings yet. A receipt appears after an investigation is completed."));
  const evidence = document.querySelector("#evidence-list");
  evidence.replaceChildren(element("p", "empty-note", "No evidence ledger yet. No payment is being claimed here."));
  setText("#total-spent", money(0));
  setText("#budget", money(0));
  setText("#remaining", money(0));
  setText("#payment-line", "No investigation has run in this session, so no payment, transaction or wallet is shown.");
  setActionsEnabled(false);
}

async function initialiseReceipt() {
  renderEmpty("Loading the receipt for this session.");
  setActionsEnabled(false);
  try {
    if (document.body.dataset.receiptSource === "historical-live-proof") {
      renderReceipt(await loadHistoricalReceipt());
      return;
    }
    const investigation = readInvestigation();
    clearStoredReceipt();
    if (!investigation) {
      renderEmpty();
      return;
    }
    const envelope = await requestMockReceipt(investigation);
    storeReceiptReference(envelope, investigation);
    renderReceipt(envelope);
  } catch (error) {
    renderEmpty(
      error instanceof Error
        ? `${error.message} No receipt is shown rather than inventing one.`
        : "The receipt could not be loaded. No receipt is shown rather than inventing one.",
    );
  }
}

const status = document.querySelector("#action-status");
function say(text) { status.textContent = text; }
function requireReceipt() {
  if (currentReceipt && shareState) return true;
  say("No investigation receipt is available yet.");
  return false;
}

function receiptFileStem() {
  const slug = currentReceiptId.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  return slug ? `Claimia-Evidence-Receipt-${slug}` : "Claimia-Evidence-Receipt";
}
function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

document.querySelector("#download-btn").addEventListener("click", () => {
  if (!requireReceipt()) return;
  downloadBlob(receiptText, "text/plain;charset=utf-8", `${receiptFileStem()}.txt`, "Text receipt downloaded.");
});

async function copyDetails() {
  if (!requireReceipt()) return false;
  try { await navigator.clipboard.writeText(receiptText); say("Receipt details copied."); return true; }
  catch { say("Copy was blocked by the browser. Use Download receipt instead."); return false; }
}
document.querySelector("#copy-btn").addEventListener("click", copyDetails);

document.querySelector("#share-btn").addEventListener("click", async () => {
  if (!requireReceipt()) return;
  const shareData = { title: "Claimia evidence receipt", text: receiptText, url: window.location.href };
  if (navigator.share) {
    try { await navigator.share(shareData); say("Receipt shared."); }
    catch { say("Share closed. Nothing was sent."); }
  } else if (await copyDetails()) {
    say("Sharing is not available here, so the details were copied instead.");
  }
});

function downloadBlob(content, type, filename, message) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say(message);
}
async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.text();
}

function loadedReceiptCss() {
  const rules = [];
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) rules.push(rule.cssText);
    } catch { /* Cross origin font sheet: the Satoshi link is kept separately. */ }
  }
  return rules.join("\n");
}

const fallbackLogoSvg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" role=\"img\" aria-label=\"Claimia clean arc logo\"><circle cx=\"19.07\" cy=\"15.45\" r=\"2.75\" fill=\"#079669\"/><circle cx=\"23.63\" cy=\"12.74\" r=\"2.67\" fill=\"#079669\"/><circle cx=\"28.71\" cy=\"11.26\" r=\"2.59\" fill=\"#079669\"/><circle cx=\"34.01\" cy=\"11.10\" r=\"2.50\" fill=\"#079669\"/><circle cx=\"39.18\" cy=\"12.27\" r=\"2.42\" fill=\"#079669\"/><circle cx=\"43.89\" cy=\"14.69\" r=\"2.34\" fill=\"#079669\"/><circle cx=\"47.85\" cy=\"18.22\" r=\"2.26\" fill=\"#079669\"/><circle cx=\"50.79\" cy=\"22.63\" r=\"2.18\" fill=\"#063d29\"/><circle cx=\"52.54\" cy=\"27.63\" r=\"2.09\" fill=\"#063d29\"/><circle cx=\"52.98\" cy=\"32.92\" r=\"2.01\" fill=\"#063d29\"/><circle cx=\"52.08\" cy=\"38.14\" r=\"1.93\" fill=\"#063d29\"/><circle cx=\"49.91\" cy=\"42.97\" r=\"1.85\" fill=\"#063d29\"/><circle cx=\"46.59\" cy=\"47.11\" r=\"1.77\" fill=\"#063d29\"/><circle cx=\"42.34\" cy=\"50.28\" r=\"1.68\" fill=\"#063d29\"/><circle cx=\"37.44\" cy=\"52.28\" r=\"1.60\" fill=\"#063d29\"/><circle cx=\"32.18\" cy=\"53.00\" r=\"1.52\" fill=\"#063d29\"/><circle cx=\"26.92\" cy=\"52.38\" r=\"1.44\" fill=\"#063d29\"/><circle cx=\"21.98\" cy=\"50.46\" r=\"1.36\" fill=\"#063d29\"/><circle cx=\"46.10\" cy=\"32.00\" r=\"2.65\" fill=\"#079669\"/></svg>";

async function buildDesignedReceiptHtml() {
  const [cssResult, logoResult] = await Promise.allSettled([
    fetchText("/receipt.css"),
    fetchText("/claimia-logo.svg"),
  ]);
  const css = (cssResult.status === "fulfilled" ? cssResult.value : loadedReceiptCss())
    .replace(/<\/style/gi, "<\\/style");
  if (!css.trim()) throw new Error("Receipt styles could not be loaded.");

  const receipt = document.querySelector("#receipt-doc").cloneNode(true);
  const logoSvg = logoResult.status === "fulfilled" ? logoResult.value : fallbackLogoSvg;
  const logoDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`;
  receipt.querySelectorAll("img.mark").forEach((img) => { img.src = logoDataUri; });
  const stageLine = document.querySelector(".stage-line")?.textContent.trim()
    || "From a statement to the evidence behind it. Every step accounted for.";
  const receiptNo = escapeHtml(currentReceiptId || "Evidence receipt");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Claimia Evidence Receipt ${receiptNo}</title>
<meta name="description" content="The Claimia evidence receipt. Every claim leaves a trail.">
<link rel="preconnect" href="https://api.fontshare.com">
<link rel="preconnect" href="https://cdn.fontshare.com" crossorigin>
<link href="https://api.fontshare.com/v2/css?f[]=satoshi@300,400,500&amp;display=swap" rel="stylesheet">
<style>
${css}
body{padding:28px 0 48px}
.stage{padding-top:6px}
@media(max-width:640px){body{padding:14px 0 32px}}
</style>
</head>
<body>
<main class="stage">
  <p class="stage-line">${escapeHtml(stageLine)}</p>
  ${receipt.outerHTML}
</main>
</body>
</html>
`;
}

const htmlBtn = document.querySelector("#download-html-btn");
if (htmlBtn) htmlBtn.addEventListener("click", async () => {
  if (!requireReceipt()) return;
  const filename = `${receiptFileStem()}.html`;
  htmlBtn.disabled = true;
  say("Preparing receipt.");
  try {
    const html = await buildDesignedReceiptHtml();
    downloadBlob(html, "text/html;charset=utf-8", filename, "Receipt downloaded.");
  } catch {
    say("The designed receipt could not be prepared. Use Print / PDF instead.");
  } finally {
    htmlBtn.disabled = !currentReceipt;
  }
});
const printBtn = document.querySelector("#print-btn");
if (printBtn) printBtn.addEventListener("click", () => { if (!requireReceipt()) return; say("Opening print preview."); window.print(); });


function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(/\s+/); let line = ""; let lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight); lines++; line = word;
      if (lines >= maxLines) return y + lines * lineHeight;
    } else line = test;
  }
  if (line && lines < maxLines) { ctx.fillText(line, x, y + lines * lineHeight); lines++; }
  return y + lines * lineHeight;
}
function drawLogo(ctx, x, y, scale) {
  const dots = [[19.07,15.45,2.75,1],[23.63,12.74,2.67,1],[28.71,11.26,2.59,1],[34.01,11.10,2.50,1],[39.18,12.27,2.42,1],[43.89,14.69,2.34,1],[47.85,18.22,2.26,1],[50.79,22.63,2.18,0],[52.54,27.63,2.09,0],[52.98,32.92,2.01,0],[52.08,38.14,1.93,0],[49.91,42.97,1.85,0],[46.59,47.11,1.77,0],[42.34,50.28,1.68,0],[37.44,52.28,1.60,0],[32.18,53.00,1.52,0],[26.92,52.38,1.44,0],[21.98,50.46,1.36,0],[46.10,32.00,2.65,1]];
  dots.forEach(([cx,cy,r,bright])=>{ctx.beginPath();ctx.arc(x+cx*scale,y+cy*scale,r*scale,0,Math.PI*2);ctx.fillStyle=bright?"#079669":"#063d29";ctx.fill();});
}
async function createReceiptImageBlob() {
  const canvas = document.createElement("canvas"); canvas.width = 1080; canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#063d29"; ctx.fillRect(0,0,1080,1080);
  ctx.fillStyle = "#fffdf4"; ctx.beginPath(); ctx.roundRect(70,70,940,940,28); ctx.fill();
  drawLogo(ctx, 120, 110, 1.5);
  ctx.fillStyle = "#063d29"; ctx.font = "500 44px Satoshi, Arial, sans-serif"; ctx.fillText("Claimia", 235, 175);
  ctx.font = "500 24px Satoshi, Arial, sans-serif"; ctx.fillStyle = "#079669"; ctx.fillText("EVIDENCE RECEIPT", 120, 285);
  ctx.fillStyle = "#063d29"; ctx.font = "300 52px Satoshi, Arial, sans-serif";
  let y = wrapCanvasText(ctx, `“${shareState.claim}”`, 120, 365, 840, 64, 4);
  ctx.strokeStyle = "#d8e8dc"; ctx.beginPath(); ctx.moveTo(120,y+25); ctx.lineTo(960,y+25); ctx.stroke();
  ctx.font = "500 26px Satoshi, Arial, sans-serif"; ctx.fillStyle = "#079669"; ctx.fillText("FINAL VERDICT", 120, y+95);
  ctx.font = "300 76px Satoshi, Arial, sans-serif"; ctx.fillStyle = "#063d29"; ctx.fillText(shareState.verdict + ".", 120, y+180);
  ctx.font = "400 34px Satoshi, Arial, sans-serif";
  ctx.fillText(shareState.live ? `${shareState.total} evidence paid` : `Mock receipt. ${shareState.total} simulated.`, 120, y+245);
  ctx.font = "500 30px Satoshi, Arial, sans-serif"; ctx.fillStyle = "#079669";
  ctx.fillText("Every claim leaves a trail.", 120, 930);
  ctx.font = "400 26px Satoshi, Arial, sans-serif"; ctx.fillStyle = "#52705f"; ctx.fillText("claimia.vercel.app", 120, 972);
  const blob = await new Promise((resolve)=>canvas.toBlob(resolve,"image/png"));
  if (!blob) throw new Error("Image failed");
  return blob;
}
function downloadReceiptImageBlob(blob) {
  const url = URL.createObjectURL(blob); const link = document.createElement("a");
  link.href = url; link.download = "Claimia-Evidence-Receipt.png";
  document.body.append(link); link.click(); link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const shareXBtn = document.querySelector("#share-x-btn");
if (shareXBtn) shareXBtn.addEventListener("click", async () => {
  if (!requireReceipt()) return;
  const caption = shareState.live
    ? `Every claim leaves a trail. I investigated a claim with Claimia and kept the receipt. ${shareState.verdict}, ${shareState.total} evidence paid. https://claimia.vercel.app`
    : `Every claim leaves a trail. I ran a mock Claimia investigation and kept the receipt. ${shareState.verdict}, ${shareState.total} simulated, no real payment. https://claimia.vercel.app`;
  let blob = null;
  try { blob = await createReceiptImageBlob(); }
  catch { say("Receipt image could not be prepared. Opening X with caption."); }
  if (blob && typeof File !== "undefined" && navigator.share && navigator.canShare) {
    const file = new File([blob], "Claimia-Evidence-Receipt.png", { type: "image/png" });
    const shareData = { title: "Claimia evidence receipt", text: caption, files: [file] };
    if (navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        say("Choose X in the share sheet, then post or ignore.");
        return;
      } catch (error) {
        if (error && error.name === "AbortError") { say("Share closed. Nothing was posted."); return; }
        say("Phone sharing could not open. Downloading the image and opening X instead.");
      }
    }
  }
  if (blob) {
    downloadReceiptImageBlob(blob);
    say("Image downloaded. Attach it to your X post.");
  }
  window.open(`https://x.com/intent/post?text=${encodeURIComponent(caption)}`, "_blank", "noopener");
});

initialiseReceipt();
