const demoClaim =
  "Solana activity is collapsing, Bitcoin is already crashing, and a major event will shake the market this week.";
const demoBudgetCents = 10;
const maxPurchases = 3;
const eventNote =
  "Calendar can confirm the event. Whether it shakes the market stays a prediction.";

/* Prices mirror the approved shelf in src/catalog.ts. */
const shelf = {
  market: { title: "Market brief", priceCents: 1, why: "Checks price movement behind this part of the claim." },
  network: { title: "Network activity", priceCents: 3, why: "Checks chain activity behind this part of the claim." },
  event: { title: "Event risk", priceCents: 5, why: "Checks scheduled events in the coming week." },
  stablecoins: { title: "Stablecoin snapshot", priceCents: 2, why: "Checks the current stablecoin position behind this part." },
  stablecoinEvents: { title: "Stablecoin control events", priceCents: 2, why: "Checks control activity behind this part of the claim." },
  research: { title: "Coin research brief", priceCents: 5, why: "Reads sourced research about the named coin." },
};

function money(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function readInvestigation() {
  try {
    const raw = sessionStorage.getItem("claimiaInvestigation");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.claim !== "string") return null;
    const claim = parsed.claim.trim();
    if (claim.length < 12 || claim.length > 600) return null;
    const budgetCents =
      Number.isInteger(parsed.budgetCents) && parsed.budgetCents >= 1 && parsed.budgetCents <= 100
        ? parsed.budgetCents
        : demoBudgetCents;
    return { claim, budgetCents, sample: false };
  } catch {
    return null;
  }
}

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
  if (/\b(will|going to|tomorrow|next week|soon|predict|forecast|moon|scam|best|worst|should)\b/.test(text) && !/\b(event|rate decision|calendar|scheduled)\b/.test(text)) {
    return { refusal: "Predictions and opinions cannot be settled by the evidence shelf." };
  }
  if (/\b(usdc|usdt|stablecoin|reserve|control|freeze|mint|burn)\b/.test(text)) {
    return { evidence: /\b(control|freeze|mint|burn|event|events)\b/.test(text) ? shelf.stablecoinEvents : shelf.stablecoins };
  }
  if (/\b(event|rate decision|cpi|jobs report|calendar|scheduled|shake the market)\b/.test(text)) {
    return { evidence: shelf.event };
  }
  if (/\b(activity|network|transactions|fees|blocks|addresses|senders|throughput|collapsing|rising)\b/.test(text) && /\b(solana|ethereum|bitcoin|arbitrum|polygon|avalanche|bnb|ton|near|stellar|sui|aptos|tron|cronos|fantom|injective|mantle|optimism|provenance|tezos)\b/.test(text)) {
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

/*
  Recompute the plan in claim order. Shared evidence is bought once.
  Anything past the budget or the purchase limit is held back, and
  untestable parts become refusals with a reason.
*/
function buildPlan(claim, budgetCents) {
  const parts = splitClaim(claim);
  const approvedByTitle = new Map();
  const shoppingRows = [];
  const breakdown = [];
  let totalCents = 0;
  let purchases = 0;

  parts.forEach((part, index) => {
    const number = index + 1;
    const routed = routePart(part);

    if (routed.refusal) {
      breakdown.push({
        number,
        part,
        status: "Refused",
        evidenceTitle: null,
        note: routed.refusal,
      });
      shoppingRows.push({
        kind: "refused",
        title: "No evidence purchase",
        purpose: "Claimia will not guess where the shelf has no clear match.",
        provider: "No approved provider",
        claimNumbers: [number],
        priceCents: 0,
        reason: routed.refusal,
      });
      return;
    }

    const item = routed.evidence;
    const existing = approvedByTitle.get(item.title);
    if (existing) {
      existing.claimNumbers.push(number);
      breakdown.push({
        number,
        part,
        status: "Shared",
        evidenceTitle: item.title,
        note: "Shared evidence. Claimia would buy it once for this run.",
        event: item === shelf.event,
      });
      return;
    }

    const overLimit = purchases >= maxPurchases;
    const overBudget = totalCents + item.priceCents > budgetCents;
    if (overLimit || overBudget) {
      const reason = overLimit
        ? "One claim may buy at most three pieces of evidence."
        : "This item would pass the selected budget.";
      breakdown.push({
        number,
        part,
        status: "Held back",
        evidenceTitle: item.title,
        note: `Held back. ${reason}`,
        event: item === shelf.event,
      });
      shoppingRows.push({
        kind: "refused",
        title: item.title,
        purpose: item.why,
        provider: "Blockchain IQ x402 catalog",
        claimNumbers: [number],
        priceCents: 0,
        reason,
        event: item === shelf.event,
      });
      return;
    }

    const row = {
      kind: "approved",
      title: item.title,
      purpose: item.why,
      provider: "Blockchain IQ x402 catalog",
      claimNumbers: [number],
      priceCents: item.priceCents,
      event: item === shelf.event,
    };
    approvedByTitle.set(item.title, row);
    shoppingRows.push(row);
    totalCents += item.priceCents;
    purchases += 1;
    breakdown.push({
      number,
      part,
      status: "Planned",
      evidenceTitle: item.title,
      note: item.why,
      event: item === shelf.event,
    });
  });

  return {
    breakdown,
    shoppingRows,
    approved: shoppingRows.filter((row) => row.kind === "approved"),
    totalCents,
    purchases,
    remainingCents: Math.max(budgetCents - totalCents, 0),
  };
}

function claimPartsLabel(numbers) {
  if (numbers.length === 1) return `For claim part ${numbers[0]}`;
  const head = numbers.slice(0, -1).join(", ");
  return `For claim parts ${head} and ${numbers[numbers.length - 1]}`;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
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
  if (plan.breakdown.length === 0) {
    list.append(element("p", "empty-note", "No testable parts were found in this claim."));
    return;
  }
  plan.breakdown.forEach((entry) => {
    const row = element("article", "part");
    row.append(element("span", "part-num", String(entry.number)));
    const body = element("div");
    body.append(element("h3", "", entry.part));
    const evidenceLine = element("p", "evidence-line");
    evidenceLine.append(document.createTextNode("Evidence required: "));
    evidenceLine.append(element("strong", "", entry.evidenceTitle || "none approved"));
    body.append(evidenceLine);
    body.append(element("p", "part-note", entry.note));
    if (entry.event && entry.status !== "Refused") {
      body.append(element("p", "part-note event-note", eventNote));
    }
    row.append(body, element("span", pillClass(entry.status), entry.status));
    list.append(row);
  });
}

function renderShopping(plan) {
  const list = document.querySelector("#shopping-list");
  list.replaceChildren();
  if (plan.shoppingRows.length === 0) {
    list.append(element("p", "empty-note", "Nothing is on the shopping list for this claim."));
    return;
  }
  plan.shoppingRows.forEach((item) => {
    const row = element("article", "shop-row");
    const main = element("div", "shop-main");
    main.append(element("h3", "", item.title));
    main.append(element("p", "shop-purpose", item.purpose));
    if (item.event && item.kind === "approved") {
      main.append(element("p", "shop-purpose", eventNote));
    }
    const meta = element("p", "shop-meta");
    meta.append(
      element("span", "", `Provider: ${item.provider}`),
      element("span", "", claimPartsLabel(item.claimNumbers)),
    );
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
  document.querySelector("#budget-selected").textContent = money(budgetCents);
  document.querySelector("#budget-planned").textContent = money(plan.totalCents);
  document.querySelector("#budget-remaining").textContent = money(plan.remainingCents);
  document.querySelector("#budget-purchases").textContent = `${plan.purchases} of ${maxPurchases}`;
  const share = budgetCents > 0 ? Math.min((plan.totalCents / budgetCents) * 100, 100) : 0;
  document.querySelector("#budget-bar").style.width = `${share}%`;
  document
    .querySelector("#budget-bar-wrap")
    .setAttribute(
      "aria-label",
      `${money(plan.totalCents)} planned from a selected budget of ${money(budgetCents)}`,
    );
}

function renderConfirmation(plan) {
  const list = document.querySelector("#confirm-list");
  list.replaceChildren();
  if (plan.approved.length === 0) {
    list.append(element("p", "confirm-empty", "No evidence is approved in this plan. Nothing would be bought."));
  }
  plan.approved.forEach((item) => {
    const row = element("div", "confirm-row");
    row.append(element("span", "", item.title), element("strong", "", money(item.priceCents)));
    list.append(row);
  });
  document.querySelector("#confirm-total").textContent = money(plan.totalCents);
  document.querySelector("#confirm-remaining").textContent = money(plan.remainingCents);
}

const investigation = readInvestigation() || {
  claim: demoClaim,
  budgetCents: demoBudgetCents,
  sample: true,
};
const plan = buildPlan(investigation.claim, investigation.budgetCents);

document.querySelector("#original-claim").textContent = `“${investigation.claim}”`;
document.querySelector("#claim-budget").textContent = money(investigation.budgetCents);
document.querySelector("#investigation-label").textContent = investigation.sample
  ? "Sample investigation"
  : "Your investigation";

renderBreakdown(plan);
renderShopping(plan);
renderBudget(plan, investigation.budgetCents);
renderConfirmation(plan);

const checkbox = document.querySelector("#confirm-checkbox");
const confirmButton = document.querySelector("#confirm-button");
const confirmStatus = document.querySelector("#confirm-status");
const confirmLinks = document.querySelector("#confirm-links");

checkbox.addEventListener("change", () => {
  confirmButton.disabled = !checkbox.checked;
});

confirmButton.addEventListener("click", async () => {
  if (!checkbox.checked) return;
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
    if (!response.ok || !value || !value.receipt || value.receipt.mode !== "mock") {
      throw new Error(value && value.error ? value.error : "The mock investigation could not be completed.");
    }
    sessionStorage.setItem("claimiaReceipt", JSON.stringify(value));
    sessionStorage.setItem("claimiaMockConfirmed", "1");
    if (investigation.sample) {
      sessionStorage.setItem(
        "claimiaInvestigation",
        JSON.stringify({ claim: investigation.claim, budgetCents: investigation.budgetCents, mode: "mock" }),
      );
    }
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
