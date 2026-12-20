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

let planRequest = 0;

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validPlan(value, claim, budget) {
  return isRecord(value) && value.mode === "mock" && value.claim === claim &&
    value.budgetCents === budget && Array.isArray(value.claims) &&
    Array.isArray(value.breakdown) && value.breakdown.length === value.claims.length &&
    isRecord(value.shoppingList) && Array.isArray(value.shoppingList.items) &&
    Array.isArray(value.shoppingList.refusals) &&
    value.shoppingList.budgetCents === budget &&
    Number.isInteger(value.shoppingList.totalCents) &&
    value.shoppingList.items.reduce((sum, item) => sum + (item.priceCents || 0), 0) === value.shoppingList.totalCents;
}

/*
  The plan comes from POST /api/plan, which runs the engine analyseClaim
  and planEvidence functions on the server. This page does not split or
  route claims itself, so the preview cannot disagree with the backend
  shopping list, refusals or total.
*/
async function renderPlan() {
  const claim = claimInput.value.trim();
  const budget = selectedBudget();
  const request = ++planRequest;
  planClaim.textContent = `“${claim}”`;
  planParts.replaceChildren();
  const loading = document.createElement("p");
  loading.textContent = "Building the evidence plan with the Claimia engine.";
  planParts.append(loading);
  planTotal.textContent = money(0);
  planBudget.textContent = "Mock preview. Nothing is bought while the plan loads.";
  plan.hidden = false;
  plan.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const response = await fetch("/api/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ claim, budgetCents: budget, mode: "mock" }),
    });
    const value = await response.json().catch(() => null);
    if (request !== planRequest) return;
    if (!response.ok || !validPlan(value, claim, budget)) {
      throw new Error(value && typeof value.error === "string" ? value.error : "The evidence plan could not be verified.");
    }
    planParts.replaceChildren();
    value.breakdown.forEach((entry, index) => {
      const row = document.createElement("article");
      row.className = "part";
      const num = document.createElement("span");
      num.className = "part-num";
      num.textContent = String(index + 1);
      const body = document.createElement("div");
      const heading = document.createElement("h3");
      heading.textContent = entry.text;
      body.append(heading);
      if (entry.evidenceTitle) {
        const evidence = document.createElement("p");
        evidence.className = "evidence";
        evidence.textContent = `Evidence planned: ${entry.evidenceTitle}`;
        body.append(evidence);
      }
      const note = document.createElement("p");
      note.className = entry.status === "Refused" || entry.status === "Held back" ? "refused" : "";
      note.textContent = entry.note;
      body.append(note);
      const price = document.createElement("p");
      price.className = "price";
      price.textContent = money(entry.priceCents);
      row.append(num, body, price);
      planParts.append(row);
    });
    const total = value.shoppingList.totalCents;
    const purchases = value.shoppingList.items.length;
    planTotal.textContent = money(total);
    planBudget.textContent = `${money(total)} planned of a ${money(budget)} budget. ${purchases} of 3 purchases planned. ${money(Math.max(budget - total, 0))} held back.`;
  } catch (planError) {
    if (request !== planRequest) return;
    planParts.replaceChildren();
    const note = document.createElement("p");
    note.className = "refused";
    note.textContent = `${planError instanceof Error ? planError.message : "The evidence plan failed."} No preview is shown rather than guessing.`;
    planParts.append(note);
    planTotal.textContent = money(0);
    planBudget.textContent = "Mock preview unavailable. Nothing was bought.";
  }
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
  sessionStorage.removeItem("claimiaReceiptReference");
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
