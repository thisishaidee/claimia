const claimInput = document.querySelector("#claim");
const count = document.querySelector("#claim-count");
const error = document.querySelector("#claim-error");
const begin = document.querySelector("#begin");
const form = document.querySelector("#workspace-form");
const plan = document.querySelector("#plan");
const planClaim = document.querySelector("#plan-claim");
const planParts = document.querySelector("#plan-parts");
const planTotal = document.querySelector("#plan-total");
const planBudget = document.querySelector("#plan-budget");
const storageKey = "claimiaWorkspaceClaim";
const minLength = 12;
const maxLength = 600;

const shelf = {
  market: { title: "Market brief", priceCents: 1, why: "Price movement for the market claim." },
  network: { title: "Network activity", priceCents: 3, why: "Chain activity for the network claim." },
  event: { title: "Event risk", priceCents: 5, why: "Scheduled events for the event claim." },
  stablecoins: { title: "Stablecoin snapshot", priceCents: 2, why: "Stablecoin state for the claim." },
  stablecoinEvents: { title: "Stablecoin control events", priceCents: 2, why: "Control activity for the stablecoin claim." },
  research: { title: "Coin research brief", priceCents: 5, why: "Research brief for the coin claim." },
};

function money(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function selectedBudget() {
  return Number(document.querySelector('input[name="budget"]:checked').value);
}

function validate(showError = false) {
  const value = claimInput.value.trim();
  count.textContent = `${claimInput.value.length} of ${maxLength}`;
  const valid = value.length >= minLength && claimInput.value.length <= maxLength;
  begin.disabled = !valid;
  claimInput.setAttribute("aria-invalid", showError && !valid ? "true" : "false");
  if (showError && !valid) {
    error.textContent = value.length === 0
      ? "Enter a claim before beginning."
      : `Add a little more detail. Claims need at least ${minLength} characters.`;
    error.hidden = false;
  } else {
    error.hidden = true;
    error.textContent = "";
  }
  return valid;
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
    return { refusal: "Refused in this preview. Predictions and opinions cannot be settled by the evidence shelf." };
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
  return { refusal: "Refused in this preview. No approved evidence source clearly matches this part, so Claimia would not guess." };
}

function renderPlan() {
  const claim = claimInput.value.trim();
  const parts = splitClaim(claim);
  const budget = selectedBudget();
  const planned = [];
  const seen = new Set();
  let total = 0;
  let purchases = 0;

  planClaim.textContent = `“${claim}”`;
  planParts.replaceChildren();

  parts.forEach((part, index) => {
    const routed = routePart(part);
    const row = document.createElement("article");
    row.className = "part";
    const num = document.createElement("span");
    num.className = "part-num";
    num.textContent = String(index + 1);
    const body = document.createElement("div");
    const heading = document.createElement("h3");
    heading.textContent = part;
    body.append(heading);
    const price = document.createElement("p");
    price.className = "price";

    if (routed.refusal) {
      const note = document.createElement("p");
      note.className = "refused";
      note.textContent = routed.refusal;
      body.append(note);
      price.textContent = "$0.00";
    } else {
      const item = routed.evidence;
      const duplicate = seen.has(item.title);
      const overBudget = total + (duplicate ? 0 : item.priceCents) > budget;
      const overLimit = !duplicate && purchases >= 3;
      const evidence = document.createElement("p");
      evidence.className = "evidence";
      evidence.textContent = `Evidence planned: ${item.title}`;
      const why = document.createElement("p");
      why.textContent = duplicate
        ? "Shared evidence. Claimia would buy it once for this run."
        : overLimit
          ? "Held back. One claim may buy at most three pieces of evidence."
          : overBudget
            ? "Held back. This item would pass the selected budget."
            : item.why;
      body.append(evidence, why);
      if (!duplicate && !overBudget && !overLimit) {
        seen.add(item.title);
        planned.push(item);
        total += item.priceCents;
        purchases += 1;
        price.textContent = money(item.priceCents);
      } else {
        price.textContent = "$0.00";
      }
    }
    row.append(num, body, price);
    planParts.append(row);
  });

  planTotal.textContent = money(total);
  planBudget.textContent = `${money(total)} planned of a ${money(budget)} budget. ${purchases} of 3 purchases planned. ${money(Math.max(budget - total, 0))} held back.`;
  plan.hidden = false;
  plan.scrollIntoView({ behavior: "smooth", block: "start" });
}

claimInput.value = sessionStorage.getItem(storageKey) || "";
validate(false);

claimInput.addEventListener("input", () => {
  sessionStorage.setItem(storageKey, claimInput.value);
  validate(false);
  plan.hidden = true;
});

document.querySelectorAll("[data-example]").forEach((button) => {
  button.addEventListener("click", () => {
    claimInput.value = button.dataset.example;
    sessionStorage.setItem(storageKey, claimInput.value);
    validate(false);
    plan.hidden = true;
    claimInput.focus();
  });
});

document.querySelectorAll('input[name="budget"]').forEach((input) => {
  input.addEventListener("change", () => {
    if (!plan.hidden) renderPlan();
  });
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!validate(true)) {
    claimInput.focus();
    return;
  }
  sessionStorage.removeItem("claimiaReceipt");
  sessionStorage.removeItem("claimiaMockConfirmed");
  sessionStorage.setItem(
    "claimiaInvestigation",
    JSON.stringify({
      claim: claimInput.value.trim(),
      budgetCents: selectedBudget(),
      mode: "mock",
    }),
  );
  window.location.href = "/evidence.html";
});
