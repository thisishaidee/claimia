const demoClaim = "Solana activity is collapsing, Bitcoin is already crashing, and a major event will shake the market this week.";

const liveFindings = [
  { part: "Solana activity is collapsing", verdict: "Mixed", cls: "mixed", confidence: 60, why: "Transactions per week are down 19.9 percent, success rate is up 3.4 percent and block time is up 11.4 percent. A drift, not the collapse the wording claims.", evidence: "Network activity" },
  { part: "Bitcoin is already crashing", verdict: "Contradicted", cls: "contradicted", confidence: 84, why: "Bitcoin is up 8.4 percent over the last day and down 2.7 percent over seven days. That move goes against the claim.", evidence: "Market brief" },
  { part: "a major event will shake the market this week", verdict: "Mixed", cls: "mixed", confidence: 64, why: "The ECB rate decision on 17 Dec 2026 is confirmed at the highest importance level. Whether it shakes the market stays a prediction.", evidence: "Event risk" },
];

const liveEvidence = [
  { title: "Network activity", purpose: "Chain activity behind the Solana part of the claim.", price: "$0.03", part: "For claim part 1", tx: "0x47e8db9b994cd16021bc3cbc4e7642c0d9cd03047b221014dc0f4ec9c23d0cf3", short: "0x47e8db9b…3d0cf3" },
  { title: "Market brief", purpose: "Price movement behind the Bitcoin part of the claim.", price: "$0.01", part: "For claim part 2", tx: "0x0d816f0c134dff66ecb0c0a8b4e0e9810b50e3862e2887b111315cc78d02b04e", short: "0x0d816f0c…02b04e" },
  { title: "Event risk", purpose: "Scheduled events in the week of the claim.", price: "$0.05", part: "For claim part 3", tx: "0x1b264894a7a147e84b2174a3e6d4c359ddae12928a98cbbacaf0eb6aaff7ca45", short: "0x1b264894…f7ca45" },
];

const shelf = {
  market: { title: "Market brief", priceCents: 1 },
  network: { title: "Network activity", priceCents: 3 },
  event: { title: "Event risk", priceCents: 5 },
  stablecoins: { title: "Stablecoin snapshot", priceCents: 2 },
  stablecoinEvents: { title: "Stablecoin control events", priceCents: 2 },
  research: { title: "Coin research brief", priceCents: 5 },
};

function splitClaim(text) {
  return text.replace(/\s+/g, " ").split(/,|\band\b/i).map((p) => p.trim().replace(/[.?!]+$/, "")).filter(Boolean).slice(0, 6);
}
function routePart(part) {
  const text = part.toLowerCase();
  if (/\b(will|going to|tomorrow|next week|soon|predict|forecast|moon|scam|best|worst|should)\b/.test(text) && !/\b(event|rate decision|calendar|scheduled)\b/.test(text)) return { refusal: "Predictions and opinions cannot be settled by the evidence shelf." };
  if (/\b(usdc|usdt|stablecoin|reserve|control|freeze|mint|burn)\b/.test(text)) return { evidence: /\b(control|freeze|mint|burn|event|events)\b/.test(text) ? shelf.stablecoinEvents : shelf.stablecoins };
  if (/\b(event|rate decision|cpi|jobs report|calendar|scheduled|shake the market)\b/.test(text)) return { evidence: shelf.event };
  if (/\b(activity|network|transactions|fees|blocks|addresses|senders|throughput|collapsing|rising)\b/.test(text) && /\b(solana|ethereum|bitcoin|arbitrum|polygon|avalanche|bnb|ton|near|stellar|sui|aptos|tron|cronos|fantom|injective|mantle|optimism|provenance|tezos)\b/.test(text)) return { evidence: shelf.network };
  if (/\b(bitcoin|btc|ethereum|eth|solana|sol|xrp|price|crashing|crash|pumping|dumped|fell|rising|falling|market)\b/.test(text)) return { evidence: shelf.market };
  if (/\b(research|brief|token|coin|protocol)\b/.test(text)) return { evidence: shelf.research };
  return { refusal: "No approved evidence source clearly matches this part, so Claimia would not guess." };
}
function money(cents) { return `$${(cents / 100).toFixed(2)}`; }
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
    if (!raw) return { claim: null, budgetCents: 10, confirmed };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.claim !== "string") return { claim: null, budgetCents: 10, confirmed };
    const claim = parsed.claim.trim();
    if (claim.length < 12 || claim.length > 600) return { claim: null, budgetCents: 10, confirmed };
    const budgetCents = [10, 50, 100].includes(parsed.budgetCents) ? parsed.budgetCents : 10;
    return { claim, budgetCents, confirmed };
  } catch { return { claim: null, budgetCents: 10, confirmed: false }; }
}
function setText(selector, text) { document.querySelector(selector).textContent = text; }

function renderFindings(findings) {
  const list = document.querySelector("#findings-list");
  list.replaceChildren();
  findings.forEach((finding, index) => {
    const row = element("article", "finding");
    row.append(element("span", "part-num", String(index + 1)));
    const body = element("div");
    body.append(element("h3", "", finding.part), element("p", "why", finding.why));
    const conf = element("div", "conf");
    const label = element("p", "conf-label");
    label.append(element("span", "", "Confidence"), element("strong", "", typeof finding.confidence === "number" ? `${finding.confidence} of 100` : "Unavailable"));
    conf.append(label);
    if (typeof finding.confidence === "number") {
      const bar = element("div", "conf-bar");
      const fill = element("span", finding.cls);
      fill.style.width = `${finding.confidence}%`;
      bar.append(fill);
      conf.append(bar);
    }
    body.append(conf);
    const line = element("p", "evidence-line");
    line.append(document.createTextNode(finding.evidenceLabel || "Evidence examined: "), element("strong", "", finding.evidence));
    body.append(line);
    row.append(body, element("span", `stamp ${finding.cls}`, finding.verdict));
    list.append(row);
  });
}

function renderEvidence(rows) {
  const list = document.querySelector("#evidence-list");
  list.replaceChildren();
  const head = element("div", "ev-head");
  head.setAttribute("aria-hidden", "true");
  head.append(element("span", "", "Evidence"), element("span", "", "Price"), element("span", "", "Status"));
  list.append(head);
  rows.forEach((row) => {
    const item = element("article", "ev-row");
    const main = element("div", "ev-main");
    main.append(element("h3", "", row.title), element("p", "ev-purpose", row.purpose));
    const meta = element("p", "ev-meta");
    meta.append(element("span", "", row.provider), element("span", "", row.part));
    if (row.tx) {
      const txLine = element("span");
      const link = element("a", "", row.short);
      link.href = `https://basescan.org/tx/${row.tx}`;
      link.target = "_blank"; link.rel = "noopener"; link.title = row.tx;
      txLine.append(document.createTextNode("Transaction "), link);
      meta.append(txLine);
    }
    main.append(meta);
    const status = element("div", "ev-status");
    status.append(element("span", `pill ${row.pillCls}`, row.status));
    item.append(main, element("p", "ev-price", row.price), status);
    list.append(item);
  });
}

let receiptText = "";

function renderLive() {
  setText("#original-claim", `“${demoClaim}”`);
  setText("#overall-title", "Mixed overall.");
  setText("#overall-why", "One part is contradicted and two parts are mixed, so the whole claim does not hold as stated.");
  setText("#findings-note", "Each stamp names the evidence behind it.");
  setText("#evidence-note", "Bought live through x402. Prices paid, not estimates.");
  renderFindings(liveFindings);
  renderEvidence(liveEvidence.map((row) => ({ ...row, provider: "Blockchain IQ x402 catalog", status: "Paid live", pillCls: "paid" })));
  setText("#total-spent", "$0.09"); setText("#budget", "$0.10"); setText("#remaining", "$0.01");
  setText("#payment-line", "Live mode. Paid in USDC on Base from 0x88CB…5002. Select a hash in the ledger to open it on Basescan.");
  receiptText = [
    "CLAIMIA EVIDENCE RECEIPT", "Receipt CLM 20261217 001. Issued 17 Dec 2026. Live mode.", "",
    `Original claim: ${demoClaim}`, "", "Final verdict: Mixed overall.",
    "One part is contradicted and two parts are mixed, so the whole claim does not hold as stated.", "",
    "Findings:",
    ...liveFindings.map((f, i) => `${i + 1}. ${f.part}: ${f.verdict}, confidence ${f.confidence} of 100. Evidence: ${f.evidence}.`),
    "", "Evidence ledger:",
    ...liveEvidence.map((e) => `${e.title}: ${e.price}, Paid live, transaction ${e.tx}`),
    "", "Total spent $0.09. Budget $0.10. Remaining $0.01.",
    "Paid in USDC on Base from 0x88CB…5002.", "", "Every claim leaves a trail. Keep the receipt.",
  ].join("\n");
}

function renderMock(claim, budgetCents) {
  setText("#receipt-no", "Mock preview");
  setText("#receipt-date", "No payment issued");
  const pill = document.querySelector("#mode-pill");
  pill.textContent = "Mock"; pill.className = "mode-pill mock";
  setText("#original-claim", `“${claim}”`);
  setText("#overall-title", "Not enough evidence.");
  setText("#overall-why", "No evidence was bought for this claim, so no part of it can be stamped yet. A plan is not proof.");
  const stamp = document.querySelector("#overall-stamp");
  stamp.textContent = "Not enough evidence"; stamp.className = "big-stamp none";
  setText("#findings-note", "Planned evidence is named. Nothing here was examined.");
  setText("#evidence-note", "Planned prices from the approved shelf. Nothing paid.");

  const findings = []; const rows = []; const seen = new Set();
  splitClaim(claim).forEach((part, index) => {
    const routed = routePart(part);
    if (routed.refusal) {
      findings.push({ part, verdict: "Not enough evidence", cls: "none", confidence: null, why: routed.refusal, evidence: "none approved", evidenceLabel: "Evidence planned: " });
      return;
    }
    findings.push({ part, verdict: "Not enough evidence", cls: "none", confidence: null, why: "Evidence was planned for this part, but mock mode bought nothing, so the part stays unexamined.", evidence: `${routed.evidence.title}, planned only`, evidenceLabel: "Evidence planned: " });
    if (!seen.has(routed.evidence.title)) {
      seen.add(routed.evidence.title);
      rows.push({ title: routed.evidence.title, purpose: "Planned on the evidence screen. Not bought and not examined.", provider: "Blockchain IQ x402 catalog", part: `For claim part ${index + 1}`, price: money(routed.evidence.priceCents), status: "Planned, not purchased", pillCls: "planned" });
    }
  });
  renderFindings(findings.length ? findings : [{ part: claim, verdict: "Not enough evidence", cls: "none", confidence: null, why: "No testable parts were found, and mock mode bought nothing.", evidence: "none approved", evidenceLabel: "Evidence planned: " }]);
  renderEvidence(rows.length ? rows : [{ title: "No evidence purchase", purpose: "Claimia will not guess where the shelf has no clear match.", provider: "No approved provider", part: "For this claim", price: "$0.00", status: "Refused", pillCls: "planned" }]);
  setText("#total-spent", "$0.00"); setText("#budget", money(budgetCents)); setText("#remaining", money(budgetCents));
  setText("#payment-line", "Mock mode. No real payment was made and no real blockchain transaction occurred.");
  receiptText = [
    "CLAIMIA EVIDENCE RECEIPT", "Mock preview. No payment issued.", "",
    `Original claim: ${claim}`, "", "Final verdict: Not enough evidence.",
    "No evidence was bought for this claim, so no part of it can be stamped yet.", "",
    "Evidence planned, not purchased:",
    ...(rows.length ? rows.map((r) => `${r.title}: planned price ${r.price}`) : ["No evidence purchase approved."]),
    "", `Total spent $0.00. Budget ${money(budgetCents)}. Remaining ${money(budgetCents)}.`,
    "Mock mode. No real payment was made and no real blockchain transaction occurred.", "",
    "Every claim leaves a trail. Keep the receipt.",
  ].join("\n");
}

const session = readSession();
if (!session.claim || (session.claim === demoClaim && !session.confirmed)) renderLive();
else renderMock(session.claim, session.budgetCents);

const status = document.querySelector("#action-status");
function say(text) { status.textContent = text; }

function receiptFileStem() {
  const receiptNo = document.querySelector("#receipt-no")?.textContent.trim() || "";
  if (receiptNo === "CLM 20261217 001") return "Claimia-Evidence-Receipt-CLM-20261217-001";
  if (/mock/i.test(receiptNo)) return "Claimia-Evidence-Receipt-Mock-Preview";
  const slug = receiptNo.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  return slug ? `Claimia-Evidence-Receipt-${slug}` : "Claimia-Evidence-Receipt";
}

document.querySelector("#download-btn").addEventListener("click", () => {
  downloadBlob(receiptText, "text/plain;charset=utf-8", `${receiptFileStem()}.txt`, "Plain text receipt downloaded. For the designed receipt, use Download receipt.");
});

async function copyDetails() {
  try { await navigator.clipboard.writeText(receiptText); say("Receipt details copied."); return true; }
  catch { say("Copy was blocked by the browser. Use Download receipt instead."); return false; }
}
document.querySelector("#copy-btn").addEventListener("click", copyDetails);

document.querySelector("#share-btn").addEventListener("click", async () => {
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
  const receiptNo = document.querySelector("#receipt-no")?.textContent.trim() || "Evidence receipt";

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
  <p class="stage-line">${stageLine}</p>
  ${receipt.outerHTML}
</main>
</body>
</html>
`;
}

const htmlBtn = document.querySelector("#download-html-btn");
if (htmlBtn) htmlBtn.addEventListener("click", async () => {
  const filename = `${receiptFileStem()}.html`;
  htmlBtn.disabled = true;
  say("Preparing your designed receipt.");
  try {
    const html = await buildDesignedReceiptHtml();
    downloadBlob(html, "text/html;charset=utf-8", filename, `Designed receipt downloaded: ${filename}. Open it in a browser to see the full receipt.`);
  } catch {
    say("The designed receipt could not be prepared. Use Print / PDF instead.");
  } finally {
    htmlBtn.disabled = false;
  }
});
const printBtn = document.querySelector("#print-btn");
if (printBtn) printBtn.addEventListener("click", () => { say("Opening print preview."); window.print(); });
