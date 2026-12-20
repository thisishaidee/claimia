import type { Receipt, ShoppingList, Stamp } from "./types.js";

export function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function prettyDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = (line + " " + word).trim();
    }
  }
  if (line) lines.push(line);
  return lines;
}

const STAMP_LABEL: Record<Stamp, string> = {
  supported: "SUPPORTED",
  contradicted: "CONTRADICTED",
  mixed: "MIXED",
  "not enough evidence": "NOT ENOUGH EVIDENCE",
};

/** A dotted leader line, the way a printed receipt joins item and price. */
function leader(left: string, right: string, width: number): string {
  const dots = Math.max(3, width - left.length - right.length - 2);
  return `${left} ${".".repeat(dots)} ${right}`;
}

function budgetBar(spentCents: number, budgetCents: number, cells = 20): string {
  const filled =
    budgetCents <= 0
      ? 0
      : Math.min(cells, Math.round((spentCents / budgetCents) * cells));
  return "█".repeat(filled) + "░".repeat(cells - filled);
}

export function renderShoppingList(list: ShoppingList, mode: "mock" | "live"): string {
  const width = 64;
  const lines: string[] = [];
  lines.push("THE EVIDENCE SHOPPING LIST");
  lines.push(
    mode === "mock"
      ? "Mock mode. No money will move."
      : "Live mode. Real USDC will move on Base.",
  );
  lines.push("");
  if (list.items.length === 0) {
    lines.push("  Nothing worth buying for this claim.");
  }
  for (const item of list.items) {
    lines.push(`  ${leader(item.title, money(item.priceCents), width - 2)}`);
    for (const line of wrap(item.reason, width - 4)) lines.push(`    ${line}`);
    lines.push(`    ${item.path}`);
  }
  for (const refusal of list.refusals) {
    lines.push(`  ${leader("Refused to buy", money(0), width - 2)}`);
    for (const line of wrap(refusal.text, width - 4)) lines.push(`    ${line}`);
    for (const line of wrap(refusal.reason, width - 4)) lines.push(`    ${line}`);
  }
  lines.push("");
  lines.push(`  ${budgetBar(list.totalCents, list.budgetCents)}`);
  lines.push(
    `  ${money(list.totalCents)} planned of ${money(list.budgetCents)} budget.`,
  );
  return lines.join("\n");
}

export function renderTerminalReceipt(receipt: Receipt): string {
  const width = 64;
  const rule = "─".repeat(width);
  const lines: string[] = [];
  lines.push(rule);
  lines.push("  CLAIMIA");
  lines.push("  Paste the claim. Watch the agent buy the evidence.");
  lines.push("  Keep the receipt.");
  lines.push(rule);
  lines.push(
    `  ${prettyDate(receipt.createdAt)}    ${receipt.mode === "mock" ? "Mock run, no money moved" : "Live run, USDC on Base"}`,
  );
  lines.push("");
  lines.push("  01  THE CLAIM");
  for (const line of wrap(`"${receipt.originalClaim}"`, width - 4)) {
    lines.push(`  ${line}`);
  }
  lines.push("");
  lines.push("  02  THE STAMPS");
  receipt.verdicts.forEach((verdict, index) => {
    lines.push("");
    for (const line of wrap(verdict.claim.text, width - 8)) {
      lines.push(`  ${String(index + 1).padStart(2, "0")}  ${line}`);
    }
    lines.push(
      `      [ ${STAMP_LABEL[verdict.stamp]} ]  confidence ${verdict.confidence} of 100`,
    );
    for (const line of wrap(verdict.explanation, width - 6)) {
      lines.push(`      ${line}`);
    }
  });
  lines.push("");
  lines.push(rule);
  lines.push("  03  PAYMENT PROOF");
  if (receipt.purchases.length === 0) {
    lines.push("  Nothing was bought.");
  }
  for (const purchase of receipt.purchases) {
    lines.push(`  ${leader(purchase.title, money(purchase.priceCents), width - 2)}`);
    lines.push(`    ${purchase.path}`);
    if (purchase.transaction) {
      lines.push(`    Transaction: ${purchase.transaction}`);
    } else if (purchase.mode === "mock") {
      lines.push("    Simulated payment. No transaction exists.");
    } else {
      lines.push("    Transaction proof was not returned by the seller.");
    }
  }
  for (const refusal of receipt.shoppingList.refusals) {
    lines.push(`  ${leader("Refused to buy", money(0), width - 2)}`);
    for (const line of wrap(refusal.text, width - 4)) lines.push(`    ${line}`);
    for (const line of wrap(refusal.reason, width - 4)) lines.push(`    ${line}`);
  }
  lines.push(rule);
  lines.push(`  ${budgetBar(receipt.totalSpentCents, receipt.budgetCents)}`);
  lines.push(
    `  TOTAL SPENT  ${money(receipt.totalSpentCents)}  of ${money(receipt.budgetCents)} budget`,
  );
  const leftCents = receipt.budgetCents - receipt.totalSpentCents;
  if (leftCents > 0) {
    lines.push(
      `  ${leftCents} ${leftCents === 1 ? "cent" : "cents"} left unspent. The agent only buys proof it needs.`,
    );
  }
  lines.push("  Evidence by Blockchain IQ through x402.");
  lines.push("  Market data and analysis, not investment advice.");
  lines.push(rule);
  return lines.join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STAMP_CLASS: Record<Stamp, string> = {
  supported: "stamp supported",
  contradicted: "stamp contradicted",
  mixed: "stamp mixed",
  "not enough evidence": "stamp unknown",
};

/**
 * Stable presentation ID for a generated receipt. The Receipt object
 * itself has no ID field, so every surface derives the same label from
 * the investigation date and original claim instead of inventing one.
 */
export function receiptId(receipt: Pick<Receipt, "createdAt" | "originalClaim">): string {
  const issued = new Date(receipt.createdAt);
  const issueStamp = Number.isNaN(issued.getTime())
    ? "UNDATED"
    : `${issued.getUTCFullYear()}${String(issued.getUTCMonth() + 1).padStart(2, "0")}${String(
        issued.getUTCDate(),
      ).padStart(2, "0")}`;
  let receiptHash = 0;
  for (const character of `${receipt.createdAt}:${receipt.originalClaim}`) {
    receiptHash = (receiptHash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return `RCP ${issueStamp} ${receiptHash
    .toString(16)
    .toUpperCase()
    .padStart(8, "0")
    .slice(-4)}`;
}

function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / whole) * 100)));
}

function sectionLabel(number: string, title: string): string {
  return `<div class="label"><span class="labelNumber">${number}</span><span>${title}</span><span class="labelRule"></span></div>`;
}

/**
 * A single self contained page Haidee can open on her phone and share.
 * No external assets, no scripts. A black receipt sheet rests on a warm
 * tabletop in soft directional light. The header, meta columns, evidence
 * table, totals and closing columns follow Haidee reference structure,
 * while the italic claim and pressed stamps keep it unmistakably Claimia.
 */
export function renderHtmlReceipt(receipt: Receipt): string {
  const list = receipt.shoppingList;
  const plannedPercent = percent(list.totalCents, list.budgetCents);
  const spentPercent = percent(receipt.totalSpentCents, receipt.budgetCents);
  const leftCents = receipt.budgetCents - receipt.totalSpentCents;
  const plannedLeftCents = receipt.budgetCents - list.totalCents;
  const claimCount = receipt.verdicts.length;
  const evidenceCount = list.items.length;
  const receiptNumber = receiptId(receipt);
  const runLabel =
    receipt.mode === "mock" ? "Mock run" : "Live run";
  const settlementLabel = receipt.mode === "mock" ? "Simulated" : "USDC on Base";

  const shoppingRows =
    list.items.length === 0 && list.refusals.length === 0
      ? `<tr><td colspan="4" class="emptyCell">Nothing worth buying for this claim.</td></tr>`
      : [
          ...list.items.map(
            (item) => `
          <tr>
            <td class="evidenceCell">
              <span class="itemTitle">${escapeHtml(item.title)}</span>
              <span class="itemNote">${escapeHtml(item.reason)}</span>
            </td>
            <td class="numberCell">${item.servesClaims.length}</td>
            <td class="numberCell">${money(item.priceCents)}</td>
            <td class="amountCell">${money(item.priceCents)}</td>
          </tr>`,
          ),
          ...list.refusals.map(
            (refusal) => `
          <tr class="refusedRow">
            <td class="evidenceCell">
              <span class="itemTitle">Refused to buy</span>
              <span class="itemNote"><span class="refusedClaim">${escapeHtml(refusal.text)}</span> ${escapeHtml(refusal.reason)}</span>
            </td>
            <td class="numberCell">0</td>
            <td class="numberCell">${money(0)}</td>
            <td class="amountCell">${money(0)}</td>
          </tr>`,
          ),
        ].join("\n");

  const verdicts = receipt.verdicts
    .map((verdict, index) => {
      const evidence = [...new Set(verdict.evidenceTitles)];
      const evidenceLine =
        evidence.length > 0
          ? `<p class="evidenceLine">Evidence: ${evidence.map(escapeHtml).join(", ")}</p>`
          : "";
      const tilt = index % 2 === 0 ? "-1.7deg" : "1.25deg";
      return `
      <section class="verdict">
        <div class="verdictHead">
          <span class="verdictNumber">${String(index + 1).padStart(2, "0")}</span>
          <p class="claim">${escapeHtml(verdict.claim.text)}</p>
          <span class="${STAMP_CLASS[verdict.stamp]}" style="transform: rotate(${tilt})">${STAMP_LABEL[verdict.stamp]}</span>
        </div>
        <div class="confidenceRow">
          <span class="confidenceTrack"><span class="confidenceFill" style="width: ${verdict.confidence}%"></span></span>
          <span>confidence ${verdict.confidence} of 100</span>
        </div>
        <p class="explanation">${escapeHtml(verdict.explanation)}</p>
        ${evidenceLine}
      </section>`;
    })
    .join("\n");

  const purchases =
    receipt.purchases.length === 0
      ? `<p class="muted smallCopy">Nothing was bought.</p>`
      : receipt.purchases
          .map(
            (purchase) => `
        <div class="proofItem">
          <div class="proofTop">
            <span class="proofTitle">${escapeHtml(purchase.title)}</span>
            <span class="proofPrice">${money(purchase.priceCents)}</span>
          </div>
          <p class="path">${escapeHtml(purchase.path)}</p>
          <p class="proof">${
            purchase.transaction
              ? `Transaction <span class="hash">${escapeHtml(purchase.transaction)}</span>`
              : purchase.mode === "mock"
                ? "Simulated payment. No transaction exists."
                : "Transaction proof was not returned by the seller."
          }</p>
          ${
            purchase.payer
              ? `<p class="proof">Payer <span class="hash">${escapeHtml(purchase.payer)}</span></p>`
              : ""
          }
        </div>`,
          )
          .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Claimia</title>
<style>
  :root {
    --paper: #121110;
    --paperSoft: #191713;
    --ink: #f3eee4;
    --inkSoft: #d8d0bf;
    --muted: #aaa08e;
    --faint: #7e7666;
    --line: rgba(243, 238, 228, 0.16);
    --lineSoft: rgba(243, 238, 228, 0.085);
    --band: rgba(243, 238, 228, 0.045);
    --violet: #c7a8f5;
    --violetDeep: #8b5cf6;
    --green: #9fc9aa;
    --red: #dfa18d;
    --grey: #b5ab98;
    --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
    --sans: "Avenir Next", Avenir, -apple-system, "Segoe UI", system-ui, sans-serif;
    --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    position: relative;
    margin: 0;
    min-height: 100vh;
    overflow-x: hidden;
    padding: 78px 28px 104px;
    color: var(--ink);
    font-family: var(--sans);
    font-weight: 340;
    line-height: 1.6;
    background-color: #5a3d27;
    background-image:
      linear-gradient(112deg, rgba(255, 226, 192, 0.2) 0%, rgba(255, 226, 192, 0.04) 34%, rgba(24, 14, 8, 0.14) 68%, rgba(24, 14, 8, 0.44) 100%),
      linear-gradient(148deg, #966f47 0%, #735134 34%, #4c3421 70%, #2b1c12 100%);
  }
  .scene {
    position: relative;
    z-index: 1;
    width: min(724px, 100%);
    margin: 0 auto;
  }
  .sheet {
    position: relative;
    overflow: hidden;
    padding: 54px 54px 46px;
    border: 1px solid rgba(255, 246, 230, 0.09);
    border-radius: 2px;
    background:
      linear-gradient(104deg, rgba(255, 231, 199, 0.075) 0%, rgba(255, 231, 199, 0) 31%, rgba(0, 0, 0, 0.12) 76%, rgba(0, 0, 0, 0.28) 100%),
      linear-gradient(180deg, #1a1814 0%, var(--paperSoft) 24%, var(--paper) 58%, #0f0e0d 100%);
    box-shadow:
      0 1px 1px rgba(255, 240, 220, 0.08),
      14px 24px 34px rgba(24, 13, 6, 0.42),
      38px 64px 96px rgba(18, 9, 4, 0.58),
      72px 110px 150px rgba(10, 5, 2, 0.34);
    transform: rotate(-0.28deg);
    transform-origin: 50% 0;
  }
  .sheet::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    background:
      linear-gradient(112deg, rgba(255, 226, 190, 0.09) 0%, rgba(255, 226, 190, 0) 28%, rgba(0, 0, 0, 0) 62%, rgba(0, 0, 0, 0.2) 100%),
      repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.012) 0 1px, rgba(0, 0, 0, 0) 1px 4px);
  }
  .sheet::after {
    content: "";
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 1px;
    z-index: 3;
    background: linear-gradient(90deg, rgba(255, 242, 224, 0.02), rgba(255, 242, 224, 0.24), rgba(255, 242, 224, 0.03));
    pointer-events: none;
  }
  .sheetContent { position: relative; z-index: 1; }
  .top {
    display: grid;
    grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr);
    gap: 42px;
    align-items: start;
  }
  .brandLine {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brandMark {
    width: 27px;
    height: 27px;
    flex: 0 0 auto;
    border: 1px solid rgba(199, 168, 245, 0.58);
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--violet);
    font-family: var(--serif);
    font-style: italic;
    font-size: 14px;
    line-height: 1;
  }
  .brand h1 {
    margin: 0;
    font-size: 20px;
    font-weight: 540;
    letter-spacing: 0.22em;
    line-height: 1.15;
  }
  .descriptor {
    margin: 12px 0 0;
    color: var(--inkSoft);
    font-size: 12.5px;
    line-height: 1.65;
  }
  .descriptorMuted {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 11.5px;
    line-height: 1.65;
  }
  .documentHead { text-align: right; }
  .documentWord {
    margin: 0;
    font-size: 36px;
    font-weight: 300;
    letter-spacing: 0.1em;
    line-height: 1.05;
    color: var(--ink);
  }
  .receiptNumber {
    margin: 9px 0 0;
    color: var(--muted);
    font-size: 11.5px;
    letter-spacing: 0.08em;
    font-variant-numeric: tabular-nums;
  }
  .issueMeta {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 24px;
    margin-top: 24px;
    text-align: right;
  }
  .tinyLabel {
    display: block;
    color: var(--faint);
    font-size: 9px;
    font-weight: 560;
    letter-spacing: 0.24em;
    line-height: 1.4;
    text-transform: uppercase;
  }
  .metaValue {
    display: block;
    margin-top: 3px;
    color: var(--inkSoft);
    font-size: 12.5px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
  }
  .metaColumns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 54px;
    margin-top: 38px;
    padding-top: 28px;
    border-top: 1px solid var(--line);
  }
  .metaColumns h2 {
    margin: 8px 0 7px;
    font-size: 15px;
    font-weight: 540;
    line-height: 1.4;
    color: var(--ink);
  }
  .metaLines {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.72;
  }
  .metaLines strong {
    color: var(--inkSoft);
    font-weight: 520;
    font-variant-numeric: tabular-nums;
  }
  .label {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 42px 0 18px;
    color: var(--muted);
    font-size: 9.5px;
    font-weight: 580;
    letter-spacing: 0.27em;
    line-height: 1.4;
  }
  .labelNumber {
    color: var(--faint);
    font-family: var(--serif);
    font-size: 13px;
    font-style: italic;
    font-weight: 400;
    letter-spacing: 0;
  }
  .labelRule { flex: 1; border-top: 1px solid var(--lineSoft); }
  .claimBlock {
    position: relative;
    padding-left: 22px;
  }
  .claimBlock::before {
    content: "";
    position: absolute;
    top: 5px;
    bottom: 5px;
    left: 0;
    width: 1px;
    background: linear-gradient(180deg, rgba(199, 168, 245, 0), rgba(199, 168, 245, 0.72), rgba(199, 168, 245, 0));
  }
  .original {
    margin: 0;
    max-width: 94%;
    color: var(--ink);
    font-family: var(--serif);
    font-size: 26px;
    font-style: italic;
    font-weight: 400;
    line-height: 1.43;
  }
  .tableWrap { margin-top: 4px; }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-variant-numeric: tabular-nums;
  }
  th {
    padding: 9px 10px;
    background: var(--band);
    color: var(--faint);
    font-size: 8.5px;
    font-weight: 580;
    letter-spacing: 0.2em;
    line-height: 1.4;
    text-align: right;
    text-transform: uppercase;
  }
  th:first-child { padding-left: 12px; text-align: left; }
  th:last-child { padding-right: 12px; }
  td {
    padding: 16px 10px 14px;
    border-bottom: 1px solid var(--lineSoft);
    vertical-align: top;
  }
  td:first-child { padding-left: 12px; }
  td:last-child { padding-right: 12px; }
  .itemTitle {
    display: block;
    color: var(--ink);
    font-size: 14.5px;
    font-weight: 520;
    line-height: 1.42;
  }
  .itemNote {
    display: block;
    margin-top: 4px;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.58;
  }
  .numberCell,
  .amountCell {
    color: var(--inkSoft);
    font-size: 13.5px;
    line-height: 1.5;
    text-align: right;
    white-space: nowrap;
  }
  .amountCell { color: var(--ink); font-weight: 540; }
  .refusedRow .itemTitle,
  .refusedRow .numberCell,
  .refusedRow .amountCell { color: var(--grey); }
  .refusedClaim { color: var(--inkSoft); font-style: italic; }
  .emptyCell { color: var(--muted); font-size: 13px; }
  .totals {
    width: min(330px, 72%);
    margin: 18px 0 0 auto;
  }
  .totalRow {
    display: flex;
    justify-content: space-between;
    gap: 24px;
    padding: 5px 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.55;
    font-variant-numeric: tabular-nums;
  }
  .totalRow span:last-child { color: var(--inkSoft); text-align: right; }
  .heroTotal {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 24px;
    margin-top: 10px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
  }
  .heroLabel {
    color: var(--muted);
    font-size: 9.5px;
    font-weight: 580;
    letter-spacing: 0.27em;
    line-height: 1.4;
  }
  .heroValue {
    color: var(--violet);
    font-family: var(--serif);
    font-size: 40px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .budget { margin-top: 16px; }
  .budgetTrack {
    height: 3px;
    overflow: hidden;
    border-radius: 999px;
    background: rgba(243, 238, 228, 0.13);
  }
  .budgetFill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--violetDeep), var(--violet));
  }
  .budgetCaption {
    display: flex;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
    margin-top: 9px;
    color: var(--muted);
    font-size: 11.5px;
    line-height: 1.55;
    font-variant-numeric: tabular-nums;
  }
  .budgetCaption strong { color: var(--ink); font-weight: 540; }
  .verdict {
    padding: 21px 0 12px;
    border-bottom: 1px solid var(--lineSoft);
  }
  .verdict:last-of-type { border-bottom: none; }
  .verdictHead {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr) auto;
    gap: 14px;
    align-items: start;
  }
  .verdictNumber {
    padding-top: 3px;
    color: var(--faint);
    font-family: var(--serif);
    font-size: 14px;
    font-style: italic;
    line-height: 1.4;
  }
  .claim {
    margin: 0;
    color: var(--ink);
    font-family: var(--serif);
    font-size: 19px;
    line-height: 1.42;
  }
  .stamp {
    display: inline-block;
    margin-top: 2px;
    padding: 5px 11px;
    border: 1.5px solid currentColor;
    outline: 1px solid currentColor;
    outline-offset: 2.5px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.018);
    box-shadow: inset 0 0 12px rgba(255, 255, 255, 0.025);
    font-size: 10.5px;
    font-weight: 620;
    letter-spacing: 0.16em;
    line-height: 1.35;
    white-space: nowrap;
    opacity: 0.96;
  }
  .supported { color: var(--green); }
  .contradicted { color: var(--red); }
  .mixed { color: var(--violet); }
  .unknown { color: var(--grey); }
  .confidenceRow {
    display: flex;
    align-items: center;
    gap: 11px;
    margin: 16px 0 0 42px;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
  }
  .confidenceTrack {
    display: inline-block;
    width: 54px;
    height: 3px;
    overflow: hidden;
    border-radius: 999px;
    background: rgba(243, 238, 228, 0.14);
  }
  .confidenceFill {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: rgba(199, 168, 245, 0.78);
  }
  .explanation {
    margin: 12px 0 6px 42px;
    max-width: 96%;
    color: var(--inkSoft);
    font-size: 14.5px;
    line-height: 1.72;
  }
  .evidenceLine {
    margin: 0 0 10px 42px;
    color: var(--faint);
    font-size: 11px;
    letter-spacing: 0.07em;
    line-height: 1.6;
  }
  .closingColumns {
    display: grid;
    grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
    gap: 48px;
    margin-top: 8px;
    padding-top: 26px;
    border-top: 1px solid var(--line);
  }
  .closingColumns h2 {
    margin: 0 0 14px;
    color: var(--muted);
    font-size: 9.5px;
    font-weight: 580;
    letter-spacing: 0.26em;
    line-height: 1.4;
  }
  .proofItem {
    padding: 0 0 13px;
    margin-bottom: 13px;
    border-bottom: 1px solid var(--lineSoft);
  }
  .proofItem:last-child { margin-bottom: 0; border-bottom: none; }
  .proofTop {
    display: flex;
    justify-content: space-between;
    gap: 18px;
    align-items: baseline;
  }
  .proofTitle { color: var(--ink); font-size: 13.5px; font-weight: 520; line-height: 1.45; }
  .proofPrice {
    color: var(--inkSoft);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .path {
    margin: 4px 0 0;
    color: var(--faint);
    font-family: var(--mono);
    font-size: 10.5px;
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .proof {
    margin: 3px 0 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.58;
    overflow-wrap: anywhere;
  }
  .hash { color: var(--inkSoft); font-family: var(--mono); font-size: 10.5px; }
  .smallCopy {
    margin: 0 0 11px;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.72;
  }
  .smallCopy strong { color: var(--inkSoft); font-weight: 540; }
  .signoff {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 0.72fr);
    gap: 48px;
    margin-top: 34px;
    padding-top: 24px;
    border-top: 1px solid var(--line);
  }
  .keep {
    margin: 0;
    color: var(--ink);
    font-size: 15px;
    font-weight: 540;
    line-height: 1.45;
  }
  .signoffNote {
    margin: 5px 0 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.65;
  }
  .agentMark { text-align: right; }
  .agentSeal {
    width: 34px;
    height: 34px;
    margin: 0 0 9px auto;
    border: 1px solid rgba(199, 168, 245, 0.58);
    box-shadow: 0 0 0 3px var(--paper), 0 0 0 4px rgba(199, 168, 245, 0.28);
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--violet);
    font-family: var(--serif);
    font-style: italic;
    font-size: 16px;
    line-height: 1;
    transform: rotate(-4deg);
  }
  .signature {
    margin: 0;
    color: var(--inkSoft);
    font-family: var(--serif);
    font-size: 19px;
    font-style: italic;
    line-height: 1.35;
  }
  .agentLabel {
    margin: 3px 0 0;
    color: var(--faint);
    font-size: 10.5px;
    line-height: 1.55;
  }
  .muted { color: var(--muted); }
  @media (max-width: 560px) {
    body { padding: 54px 18px 72px; }
    .sheet {
      padding: 36px 22px 34px;
      transform: rotate(-0.18deg);
      box-shadow:
        10px 20px 30px rgba(24, 13, 6, 0.42),
        26px 48px 78px rgba(18, 9, 4, 0.56),
        44px 82px 116px rgba(10, 5, 2, 0.32);
    }
    .top { gap: 16px; grid-template-columns: minmax(0, 1fr) minmax(0, 0.92fr); }
    .brandLine { gap: 9px; }
    .brandMark { width: 23px; height: 23px; font-size: 12px; }
    .brand h1 { font-size: 14px; letter-spacing: 0.13em; }
    .descriptor { font-size: 11.5px; }
    .descriptorMuted { font-size: 10.5px; }
    .documentWord { font-size: 23px; letter-spacing: 0.04em; }
    .receiptNumber { font-size: 10px; letter-spacing: 0.03em; }
    .issueMeta { gap: 12px; margin-top: 18px; grid-template-columns: 0.9fr 1.1fr; }
    .metaValue { font-size: 11.5px; }
    .metaColumns { gap: 24px; margin-top: 30px; padding-top: 23px; }
    .metaColumns h2 { font-size: 13.5px; }
    .metaLines { font-size: 11px; line-height: 1.68; }
    .label { margin-top: 35px; }
    .claimBlock { padding-left: 17px; }
    .original { max-width: 100%; font-size: 21.5px; }
    th { padding: 8px 4px; font-size: 7.2px; letter-spacing: 0.08em; }
    th:first-child { padding-left: 8px; }
    th:last-child { padding-right: 8px; }
    td { padding: 14px 4px 12px; }
    td:first-child { padding-left: 8px; }
    td:last-child { padding-right: 8px; }
    .itemTitle { font-size: 13.5px; }
    .itemNote { font-size: 11.5px; }
    .numberCell, .amountCell { font-size: 12.5px; }
    .totals { width: 82%; }
    .heroValue { font-size: 34px; }
    .verdictHead {
      grid-template-columns: 24px minmax(0, 1fr);
      gap: 10px;
    }
    .verdictHead .stamp {
      grid-column: 2;
      justify-self: start;
      margin-top: 4px;
    }
    .claim { font-size: 17.5px; }
    .confidenceRow, .explanation, .evidenceLine { margin-left: 34px; }
    .explanation { font-size: 14px; }
    .closingColumns { grid-template-columns: 1fr; gap: 30px; }
    .signoff { gap: 26px; }
  }
  @media print {
    body { padding: 0; background: #ffffff; }
    .scene { max-width: none; }
    .sheet {
      box-shadow: none;
      transform: none;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }
  }
</style>
</head>
<body>
  <div class="scene">
    <main class="sheet">
      <div class="sheetContent">
        <header class="top">
          <div class="brand">
            <div class="brandLine">
              <span class="brandMark" aria-hidden="true">R</span>
              <h1>CLAIMIA</h1>
            </div>
            <p class="descriptor">Evidence bought. Claims stamped.</p>
            <p class="descriptorMuted">Paste the claim. Watch the agent buy the evidence.</p>
            <p class="descriptorMuted">Evidence by Blockchain IQ through x402.</p>
          </div>
          <div class="documentHead">
            <p class="documentWord">RECEIPT</p>
            <p class="receiptNumber">${receiptNumber}</p>
            <div class="issueMeta">
              <div>
                <span class="tinyLabel">Issued</span>
                <span class="metaValue">${prettyDate(receipt.createdAt)}</span>
              </div>
              <div>
                <span class="tinyLabel">Run</span>
                <span class="metaValue">${runLabel}</span>
              </div>
            </div>
          </div>
        </header>

        <section class="metaColumns" aria-label="Receipt details">
          <div>
            <span class="tinyLabel">Claim under review</span>
            <h2>${claimCount} ${claimCount === 1 ? "claim" : "claims"} separated</h2>
            <p class="metaLines">
              Source: pasted claim<br>
              Evidence: Blockchain IQ<br>
              Stamps: supported, mixed or refused
            </p>
          </div>
          <div>
            <span class="tinyLabel">Evidence plan</span>
            <h2>${money(list.totalCents)} of evidence selected</h2>
            <p class="metaLines">
              Budget: <strong>${money(receipt.budgetCents)}</strong><br>
              Evidence items: <strong>${evidenceCount}</strong><br>
              Settlement: <strong>${settlementLabel}</strong>
            </p>
          </div>
        </section>

        ${sectionLabel("01", "THE CLAIM")}
        <div class="claimBlock">
          <p class="original">&ldquo;${escapeHtml(receipt.originalClaim)}&rdquo;</p>
        </div>

        ${sectionLabel("02", "THE SHOPPING LIST")}
        <div class="tableWrap">
          <table>
            <colgroup>
              <col style="width: 50%">
              <col style="width: 15%">
              <col style="width: 18%">
              <col style="width: 17%">
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Evidence</th>
                <th scope="col">Checks</th>
                <th scope="col">Price</th>
                <th scope="col">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${shoppingRows}
            </tbody>
          </table>
        </div>

        <section class="totals" aria-label="Totals">
          <div class="totalRow"><span>Evidence planned</span><span>${money(list.totalCents)}</span></div>
          <div class="totalRow"><span>Budget</span><span>${money(receipt.budgetCents)}</span></div>
          <div class="totalRow"><span>${plannedLeftCents >= 0 ? "Held back" : "Over plan"}</span><span>${money(Math.abs(plannedLeftCents))}</span></div>
          <div class="heroTotal">
            <span class="heroLabel">TOTAL SPENT</span>
            <span class="heroValue">${money(receipt.totalSpentCents)}</span>
          </div>
          <div class="budget">
            <div class="budgetTrack"><div class="budgetFill" style="width: ${spentPercent}%"></div></div>
            <div class="budgetCaption">
              <span><strong>${money(list.totalCents)}</strong> planned of ${money(receipt.budgetCents)} budget</span>
              <span>${leftCents > 0 ? `${leftCents} ${leftCents === 1 ? "cent" : "cents"} held back` : "Budget fully used"}</span>
            </div>
          </div>
        </section>

        ${sectionLabel("03", "FINDINGS · THE STAMPS")}
        ${verdicts}

        ${sectionLabel("04", "PROOF AND READING")}
        <section class="closingColumns">
          <div>
            <h2>PAYMENT PROOF</h2>
            ${purchases}
          </div>
          <div>
            <h2>HOW TO READ THIS</h2>
            <p class="smallCopy"><strong>Supported</strong> means the evidence matches the claim.</p>
            <p class="smallCopy"><strong>Mixed</strong> means part holds and part does not.</p>
            <p class="smallCopy"><strong>Not enough evidence</strong> means Claimia refused to guess.</p>
            <p class="smallCopy">Confidence reflects evidence strength and freshness. Market data and analysis, not investment advice.</p>
          </div>
        </section>

        <footer class="signoff">
          <div>
            <p class="keep">Keep the receipt.</p>
            <p class="signoffNote">The agent only buys proof it needs.</p>
          </div>
          <div class="agentMark">
            <div class="agentSeal" aria-hidden="true">R</div>
            <p class="signature">Claimia</p>
            <p class="agentLabel">Agent mark · Evidence bought, not guessed</p>
          </div>
        </footer>
      </div>
    </main>
  </div>
</body>
</html>
`;
}
