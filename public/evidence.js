const demoClaim =
  "Solana activity is collapsing, Bitcoin is already crashing, and a major event will shake the market this week.";
const demoBudgetCents = 10;
const maxPurchases = 3;
const eventNote =
  "Calendar can confirm the event. Whether it shakes the market stays a prediction.";

/*
  Evidence preview data rule.

  This page does not split or route claims. It renders the plan returned
  by POST /api/plan, which runs the engine analyseClaim and planEvidence
  functions on the server. Confirmation then runs POST /api/investigate
  and checks that the generated Receipt shopping list still matches the
  plan shown here before storing anything.
*/

function money(cents) {
  return `$${(cents / 100).toFixed(2)}`;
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
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function readInvestigation() {
  try {
    const raw = sessionStorage.getItem("claimiaInvestigation");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed) || typeof parsed.claim !== "string") return null;
    const claim = parsed.claim.trim();
    if (claim.length < 12 || claim.length > 600) return null;
    if (!Number.isInteger(parsed.budgetCents) || parsed.budgetCents < 1 || parsed.budgetCents > 100) return null;
    return { claim, budgetCents: parsed.budgetCents, sample: false };
  } catch {
    return null;
  }
}

function validatePlan(value, investigation) {
  if (!isRecord(value) || value.mode !== "mock") return null;
  if (value.claim !== investigation.claim || value.budgetCents !== investigation.budgetCents) return null;
  if (!Array.isArray(value.claims) || value.claims.length === 0) return null;
  if (!Array.isArray(value.breakdown) || value.breakdown.length !== value.claims.length) return null;
  if (!isRecord(value.shoppingList)) return null;
  const list = value.shoppingList;
  if (!Array.isArray(list.items) || !Array.isArray(list.refusals)) return null;
  if (!isCents(list.totalCents) || list.budgetCents !== investigation.budgetCents) return null;
  if (typeof list.withinBudget !== "boolean" || list.items.length > maxPurchases) return null;
  let total = 0;
  for (const item of list.items) {
    if (!isRecord(item) || !isText(item.id) || !isText(item.title) || !isText(item.path) || !isText(item.reason)) return null;
    if (!isCents(item.priceCents) || !Array.isArray(item.servesClaims) || !item.servesClaims.every(isText)) return null;
    total += item.priceCents;
  }
  if (total !== list.totalCents || total > investigation.budgetCents) return null;
  for (const refusal of list.refusals) {
    if (!isRecord(refusal) || !isText(refusal.text) || !isText(refusal.reason)) return null;
    if (refusal.claimIds !== undefined && (!Array.isArray(refusal.claimIds) || !refusal.claimIds.every(isText))) return null;
  }
  for (const entry of value.breakdown) {
    if (!isRecord(entry) || !isText(entry.claimId) || !isText(entry.text) || !isText(entry.note)) return null;
    if (!["Planned", "Shared", "Held back", "Refused"].includes(entry.status)) return null;
    if (!isCents(entry.priceCents)) return null;
  }
  return value;
}

function claimNumbers(plan, claimIds) {
  const numbers = (claimIds || [])
    .map((id) => plan.claims.findIndex((claim) => claim.id === id) + 1)
    .filter((number) => number > 0);
  if (numbers.length === 0) return "For this claim";
  if (numbers.length === 1) return `For claim part ${numbers[0]}`;
  return `For claim parts ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

function pillClass(status) {
  if (status === "Planned") return "pill planned";
  if (status === "Shared") return "pill shared";
  if (status === "Held back") return "pill held";
  return "pill refused";
}

function renderBreakdown(plan) {
  const list = document.querySelector("#breakdown-list");
  list.replaceChildren();
  plan.breakdown.forEach((entry, index) => {
    const row = element("article", "part");
    row.append(element("span", "part-num", String(index + 1)));
    const body = element("div");
    body.append(element("h3", "", entry.text));
    const evidenceLine = element("p", "evidence-line");
    evidenceLine.append(document.createTextNode("Evidence required: "));
    evidenceLine.append(element("strong", "", entry.evidenceTitle || "none approved"));
    body.append(evidenceLine);
    body.append(element("p", "part-note", entry.note));
    if (entry.evidenceId === "event-risk" && entry.status !== "Refused") {
      body.append(element("p", "part-note event-note", eventNote));
    }
    row.append(body, element("span", pillClass(entry.status), entry.status));
    list.append(row);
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

function shoppingRows(plan) {
  const rows = plan.shoppingList.items.map((item) => ({
    kind: "approved",
    category: EVIDENCE_CATEGORY[item.id] || "Approved evidence",
    title: item.title,
    purpose: item.reason,
    provider: "Blockchain IQ x402 catalog",
    claimLabel: claimNumbers(plan, item.servesClaims),
    priceCents: item.priceCents,
    event: item.id === "event-risk",
  }));
  for (const refusal of plan.shoppingList.refusals) {
    rows.push({
      kind: "refused",
      category: refusal.evidenceTitle ? "Approved evidence held back" : "Unsupported by available evidence",
      title: refusal.evidenceTitle || "No evidence purchase",
      purpose: refusal.evidenceTitle
        ? "Held back by the engine policy before any purchase."
        : "Claimia will not guess where the shelf has no clear match.",
      provider: refusal.evidenceTitle ? "Blockchain IQ x402 catalog" : "No approved provider",
      claimLabel: refusal.claimIds?.length ? claimNumbers(plan, refusal.claimIds) : refusal.text,
      priceCents: 0,
      reason: refusal.reason,
      event: false,
    });
  }
  return rows;
}

function renderShopping(plan) {
  const list = document.querySelector("#shopping-list");
  list.replaceChildren();
  const rows = shoppingRows(plan);
  if (rows.length === 0) {
    list.append(element("p", "empty-note", "Nothing is on the shopping list for this claim."));
    return;
  }
  rows.forEach((item) => {
    const row = element("article", "shop-row");
    const main = element("div", "shop-main");
    main.append(element("p", "shop-category", item.category));
    main.append(element("h3", "", item.title));
    main.append(element("p", "shop-purpose", item.purpose));
    if (item.event && item.kind === "approved") main.append(element("p", "shop-purpose", eventNote));
    const meta = element("p", "shop-meta");
    meta.append(element("span", "", `Provider: ${item.provider}`), element("span", "", item.claimLabel));
    main.append(meta);
    const status = element("div", "shop-status");
    if (item.kind === "approved") {
      status.append(element("span", "pill planned", "Approved for mock plan"));
    } else {
      status.append(element("span", "pill refused", "Refused"));
      status.append(element("p", "shop-reason", item.reason));
    }
    row.append(main, element("p", "shop-price", money(item.priceCents)), status);
    list.append(row);
  });
}

function renderBudget(plan, budgetCents) {
  const total = plan.shoppingList.totalCents;
  const remaining = Math.max(budgetCents - total, 0);
  const purchases = plan.shoppingList.items.length;
  document.querySelector("#budget-selected").textContent = money(budgetCents);
  document.querySelector("#budget-planned").textContent = money(total);
  document.querySelector("#budget-remaining").textContent = money(remaining);
  document.querySelector("#budget-purchases").textContent = `${purchases} of ${maxPurchases}`;
  const share = budgetCents > 0 ? Math.min((total / budgetCents) * 100, 100) : 0;
  document.querySelector("#budget-bar").style.width = `${share}%`;
  document.querySelector("#budget-bar-wrap").setAttribute(
    "aria-label",
    `${money(total)} planned from a selected budget of ${money(budgetCents)}`,
  );
}

function renderConfirmation(plan, budgetCents) {
  const list = document.querySelector("#confirm-list");
  list.replaceChildren();
  if (plan.shoppingList.items.length === 0) {
    list.append(element("p", "confirm-empty", "No evidence is approved in this plan. Nothing would be bought."));
  }
  plan.shoppingList.items.forEach((item) => {
    const row = element("div", "confirm-row");
    row.append(element("span", "", item.title), element("strong", "", money(item.priceCents)));
    list.append(row);
  });
  document.querySelector("#confirm-total").textContent = money(plan.shoppingList.totalCents);
  document.querySelector("#confirm-remaining").textContent = money(Math.max(budgetCents - plan.shoppingList.totalCents, 0));
}

function renderPlanError(message) {
  for (const selector of ["#breakdown-list", "#shopping-list", "#confirm-list"]) {
    const list = document.querySelector(selector);
    list.replaceChildren(element("p", "empty-note", message));
  }
  document.querySelector("#budget-planned").textContent = money(0);
  document.querySelector("#budget-remaining").textContent = money(investigation.budgetCents);
  document.querySelector("#budget-purchases").textContent = `0 of ${maxPurchases}`;
  document.querySelector("#budget-bar").style.width = "0%";
  document.querySelector("#confirm-total").textContent = money(0);
  document.querySelector("#confirm-remaining").textContent = money(investigation.budgetCents);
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

const investigation = readInvestigation() || {
  claim: demoClaim,
  budgetCents: demoBudgetCents,
  sample: true,
};
let currentPlan = null;

document.querySelector("#original-claim").textContent = `“${investigation.claim}”`;
document.querySelector("#claim-budget").textContent = money(investigation.budgetCents);
document.querySelector("#budget-selected").textContent = money(investigation.budgetCents);
document.querySelector("#investigation-label").textContent = investigation.sample
  ? "Sample investigation"
  : "Your investigation";

const checkbox = document.querySelector("#confirm-checkbox");
const confirmButton = document.querySelector("#confirm-button");
const confirmStatus = document.querySelector("#confirm-status");
const confirmLinks = document.querySelector("#confirm-links");
checkbox.disabled = true;
confirmButton.disabled = true;
confirmStatus.textContent = "Building the evidence plan with the Claimia engine. No real payment will be made.";
confirmStatus.hidden = false;
renderPlanError("Building the evidence plan with the Claimia engine.");

async function loadPlan() {
  try {
    const response = await fetch("/api/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ claim: investigation.claim, budgetCents: investigation.budgetCents, mode: "mock" }),
    });
    const value = await response.json().catch(() => null);
    const plan = response.ok ? validatePlan(value, investigation) : null;
    if (!plan) {
      throw new Error(value && isText(value.error) ? value.error : "The evidence plan could not be verified.");
    }
    currentPlan = plan;
    renderBreakdown(plan);
    renderShopping(plan);
    renderBudget(plan, investigation.budgetCents);
    renderConfirmation(plan, investigation.budgetCents);
    checkbox.disabled = false;
    confirmStatus.hidden = true;
    confirmStatus.textContent = "";
  } catch (error) {
    currentPlan = null;
    checkbox.disabled = true;
    confirmButton.disabled = true;
    const message = `${error instanceof Error ? error.message : "The evidence plan failed."} No plan is shown rather than guessing, and nothing was bought.`;
    renderPlanError(message);
    confirmStatus.textContent = message;
    confirmStatus.hidden = false;
  }
}

checkbox.addEventListener("change", () => {
  confirmButton.disabled = !checkbox.checked || !currentPlan;
});

confirmButton.addEventListener("click", async () => {
  if (!checkbox.checked || !currentPlan) return;
  checkbox.disabled = true;
  confirmButton.disabled = true;
  confirmButton.querySelector("span").textContent = "Running mock investigation";
  confirmStatus.textContent = "Running the mock investigation through the Claimia engine. No real payment will be made.";
  confirmStatus.hidden = false;
  try {
    const response = await fetch("/api/investigate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        claim: investigation.claim,
        budgetCents: investigation.budgetCents,
        mode: "mock",
      }),
    });
    const value = await response.json().catch(() => null);
    if (!response.ok || !isRecord(value) || !isRecord(value.receipt) || value.receipt.mode !== "mock") {
      throw new Error(value && isText(value.error) ? value.error : "The mock investigation could not be completed.");
    }
    const receipt = value.receipt;
    if (
      receipt.originalClaim !== investigation.claim ||
      receipt.budgetCents !== investigation.budgetCents ||
      value.receiptId !== expectedReceiptId(receipt) ||
      JSON.stringify(receipt.shoppingList) !== JSON.stringify(currentPlan.shoppingList)
    ) {
      throw new Error("The investigation receipt does not match the confirmed plan.");
    }
    sessionStorage.setItem(
      "claimiaInvestigation",
      JSON.stringify({ claim: investigation.claim, budgetCents: investigation.budgetCents, mode: "mock" }),
    );
    sessionStorage.removeItem("claimiaReceipt");
    sessionStorage.setItem(
      "claimiaReceiptReference",
      JSON.stringify({
        receiptId: value.receiptId,
        claim: investigation.claim,
        budgetCents: investigation.budgetCents,
        mode: "mock",
      }),
    );
    sessionStorage.setItem("claimiaMockConfirmed", "1");
  } catch (error) {
    checkbox.disabled = false;
    confirmButton.disabled = false;
    confirmButton.querySelector("span").textContent = "Confirm mock plan";
    confirmStatus.textContent = `${error instanceof Error ? error.message : "The mock investigation failed."} Nothing was bought and no receipt was created.`;
    return;
  }
  confirmButton.querySelector("span").textContent = "Mock investigation complete";
  confirmStatus.textContent = "Mock investigation complete. Simulated purchases only. No real payment was made.";
  confirmLinks.hidden = false;

  const awaiting = document.querySelector("#tl-awaiting");
  awaiting.classList.remove("current");
  awaiting.classList.add("done");
  awaiting.querySelector(".tl-dot").textContent = "✓";
  document.querySelector("#tl-awaiting-status").textContent = "Complete";
  document.querySelector("#tl-awaiting-note").textContent = "Mock investigation confirmed by you.";
  document.querySelector("#tl-purchasing-note").textContent =
    "Mock only. Simulated purchases are recorded on the receipt.";
});

loadPlan();
