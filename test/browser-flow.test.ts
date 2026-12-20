import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { POST as investigatePOST } from "../api/investigate.js";
import { POST as planPOST } from "../api/plan.js";

const DEMO =
  "Solana activity is collapsing, Bitcoin is already crashing, and a major event will shake the market this week.";

class FakeElement {
  children: FakeElement[] = [];
  className = "";
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  disabled = false;
  hidden = false;
  value = "";
  checked = false;
  href = "";
  download = "";
  target = "";
  rel = "";
  title = "";
  width = 0;
  height = 0;
  private ownText = "";
  private listeners = new Map<string, Array<(event: any) => unknown>>();
  private classes = new Set<string>();
  attributes = new Map<string, string>();
  constructor(public tagName: string, public ownerDocument?: FakeDocument) {}
  get classList() {
    const self = this;
    return {
      add: (...names: string[]) => { names.forEach((n) => self.classes.add(n)); self.className = [...self.classes].join(" "); },
      remove: (...names: string[]) => { names.forEach((n) => self.classes.delete(n)); self.className = [...self.classes].join(" "); },
      contains: (name: string) => self.classes.has(name) || self.className.split(/\s+/).includes(name),
    };
  }
  set textContent(value: string) { this.ownText = String(value); this.children = []; }
  get textContent(): string { return this.ownText + this.children.map((c) => c.textContent).join(""); }
  append(...nodes: Array<FakeElement | string>) {
    for (const node of nodes) {
      if (typeof node === "string") { const t = new FakeElement("#text", this.ownerDocument); t.textContent = node; this.children.push(t); }
      else this.children.push(node);
    }
  }
  replaceChildren(...nodes: FakeElement[]) { this.ownText = ""; this.children = [...nodes]; }
  remove() {}
  setAttribute(name: string, value: string) { this.attributes.set(name, value); if (name === "id") this.dataset.id = value; }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  addEventListener(type: string, fn: (event: any) => unknown) {
    const list = this.listeners.get(type) ?? []; list.push(fn); this.listeners.set(type, list);
  }
  async dispatch(type: string, event: any = {}) {
    event.preventDefault ??= () => {};
    for (const fn of this.listeners.get(type) ?? []) await fn(event);
  }
  async click() {
    if (this.download && this.ownerDocument) this.ownerDocument.downloads.push({ download: this.download, href: this.href });
    await this.dispatch("click");
  }
  focus() {}
  scrollIntoView() {}
  querySelector(selector: string): FakeElement | null {
    const matches = (el: FakeElement) =>
      selector.startsWith("#") ? el.dataset.id === selector.slice(1) || el.attributes.get("id") === selector.slice(1)
      : selector.startsWith(".") ? el.className.split(/\s+/).includes(selector.slice(1))
      : el.tagName === selector;
    const walk = (el: FakeElement): FakeElement | null => {
      for (const child of el.children) { if (matches(child)) return child; const found = walk(child); if (found) return found; }
      return null;
    };
    return walk(this);
  }
  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (el: FakeElement) => { for (const child of el.children) { if (child.querySelector(selector) || (selector.startsWith(".") && child.className.split(/\s+/).includes(selector.slice(1)))) out.push(child); walk(child); } };
    walk(this); return out;
  }
  cloneNode(deep = false): FakeElement {
    const copy = new FakeElement(this.tagName, this.ownerDocument);
    copy.className = this.className; copy.dataset = { ...this.dataset }; copy.style = { ...this.style };
    copy.href = this.href; copy.ownText = this.ownText;
    if (deep) copy.children = this.children.map((c) => c.cloneNode(true));
    return copy;
  }
  get outerHTML(): string {
    const id = this.dataset.id ? ` id="${this.dataset.id}"` : "";
    const cls = this.className ? ` class="${this.className}"` : "";
    return `<${this.tagName}${id}${cls}>${this.ownText}${this.children.map((c) => c.outerHTML).join("")}</${this.tagName}>`;
  }
  getContext() {
    return new Proxy({}, {
      get: (_target, prop) => {
        if (prop === "measureText") return (text: string) => ({ width: text.length * 10 });
        return () => {};
      },
      set: () => true,
    });
  }
  toBlob(callback: (blob: Blob) => void) { callback(new Blob(["png"], { type: "image/png" })); }
}

class FakeDocument {
  registry = new Map<string, FakeElement>();
  downloads: Array<{ download: string; href: string }> = [];
  body: FakeElement;
  styleSheets: unknown[] = [];
  all: Record<string, FakeElement[]> = {};
  constructor() { this.body = new FakeElement("body", this); }
  createElement(tag: string) { return new FakeElement(tag, this); }
  createTextNode(text: string) { const el = new FakeElement("#text", this); el.textContent = text; return el; }
  querySelector(selector: string): FakeElement {
    if (selector === 'input[name="budget"]:checked') {
      const el = new FakeElement("input", this); el.value = "10"; return el;
    }
    let el = this.registry.get(selector);
    if (!el) {
      el = new FakeElement(selector.startsWith("#") ? "div" : selector, this);
      if (selector.startsWith("#")) el.dataset.id = selector.slice(1);
      this.registry.set(selector, el);
      this.body.append(el);
    }
    return el;
  }
  querySelectorAll(selector: string) { return this.all[selector] ?? []; }
  text() { return [...this.registry.values()].map((el) => el.textContent).join("\n"); }
}

class FakeStorage {
  map = new Map<string, string>();
  getItem(key: string) { return this.map.get(key) ?? null; }
  setItem(key: string, value: string) { this.map.set(key, String(value)); }
  removeItem(key: string) { this.map.delete(key); }
}

async function flush() { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }

function makeWorld(storage = new FakeStorage(), worldOptions: { failInvestigate?: boolean; nativeFileShare?: boolean } = {}) {
  const counts = { plan: 0, investigate: 0 };
  const blobs: Blob[] = [];
  const clipboard: string[] = [];
  const shares: unknown[] = [];
  const opened: string[] = [];
  let prints = 0;
  const fetchStub = async (url: string, options: any = {}) => {
    if (url === "/api/plan" || url === "/api/investigate") {
      counts[url === "/api/plan" ? "plan" : "investigate"]++;
      if (url === "/api/investigate" && worldOptions.failInvestigate) {
        return new Response(JSON.stringify({ error: "Investigation service unavailable." }), { status: 503, headers: { "content-type": "application/json" } });
      }
      const handler = url === "/api/plan" ? planPOST : investigatePOST;
      return handler(new Request(`https://claimia.test${url}`, {
        method: options.method ?? "POST",
        headers: options.headers,
        body: options.body,
      }));
    }
    if (url === "/receipt.css") return new Response(".receipt{color:#063d29}", { status: 200 });
    if (url === "/claimia-logo.svg") return new Response("<svg></svg>", { status: 200 });
    return new Response("not found", { status: 404 });
  };
  async function load(page: string, prepare?: (doc: FakeDocument) => void) {
    const document = new FakeDocument();
    prepare?.(document);
    const windowObj: any = {
      location: { href: `https://claimia.test/${page}.html` },
      open: (url: string) => { opened.push(url); },
      print: () => { prints++; },
    };
    const navigatorObj: any = {
      clipboard: { writeText: async (text: string) => { clipboard.push(text); } },
      share: async (data: unknown) => { shares.push(data); },
    };
    if (worldOptions.nativeFileShare) navigatorObj.canShare = (data: any) => Array.isArray(data.files) && data.files[0]?.type === "image/png";
    const urlObj = {
      createObjectURL: (blob: Blob) => { blobs.push(blob); return `blob:${blobs.length}`; },
      revokeObjectURL: () => {},
    };
    const code = readFileSync(new URL(`../public/${page}.js`, import.meta.url), "utf8");
    const fn = new Function("document", "sessionStorage", "fetch", "navigator", "window", "URL", "Blob", "setTimeout", code);
    fn(document, storage, fetchStub, navigatorObj, windowObj, urlObj, Blob, setTimeout);
    await flush();
    return document;
  }
  return { storage, counts, blobs, clipboard, shares, opened, load, prints: () => prints };
}

describe("browser investigation journey", () => {
  it("workspace to evidence to results to receipt uses one backend plan and receipt", async () => {
    const world = makeWorld();
    const budgetInput = new FakeElement("input");
    const workspace = await world.load("workspace", (doc) => { doc.all['input[name="budget"]'] = [budgetInput]; });
    workspace.querySelector("#claim").value = DEMO;
    workspace.querySelector("#plan").hidden = false;
    await budgetInput.dispatch("change"); await flush();
    expect(workspace.querySelector("#plan-parts").textContent).toContain("Solana network activity");
    expect(workspace.querySelector("#plan-total").textContent).toBe("$0.09");
    await workspace.querySelector("#workspace-form").dispatch("submit");
    expect(JSON.parse(world.storage.getItem("claimiaInvestigation")!)).toEqual({ claim: DEMO, budgetCents: 10, mode: "mock" });

    const evidence = await world.load("evidence", (doc) => {
      const confirm = doc.querySelector("#confirm-button"); confirm.append(doc.createElement("span"));
      const awaiting = doc.querySelector("#tl-awaiting");
      const dot = doc.createElement("span"); dot.className = "tl-dot"; awaiting.append(dot);
    });
    expect(evidence.querySelector("#shopping-list").textContent).toContain("Solana network activity");
    expect(evidence.querySelector("#shopping-list").textContent).toContain("Event risk");
    expect(evidence.querySelector("#confirm-total").textContent).toBe("$0.09");
    const checkbox = evidence.querySelector("#confirm-checkbox");
    checkbox.checked = true; await checkbox.dispatch("change");
    await evidence.querySelector("#confirm-button").click(); await flush();
    expect(world.storage.getItem("claimiaReceipt")).toBeNull();
    const envelope = JSON.parse(world.storage.getItem("claimiaReceiptReference")!);
    expect(envelope).toMatchObject({ claim: DEMO, budgetCents: 10, mode: "mock" });
    expect(envelope).not.toHaveProperty("receipt");
    expect(world.counts.investigate).toBe(1);

    const results = await world.load("results");
    envelope.receiptId = JSON.parse(world.storage.getItem("claimiaReceiptReference")!).receiptId;
    expect(results.text()).toContain(DEMO);
    expect(results.text()).toContain(envelope.receiptId);
    expect(results.text()).toContain("Simulated purchase");
    expect(results.text()).not.toMatch(/0x[0-9a-f]{64}/i);

    const prepareReceipt = (doc: FakeDocument) => {
      const receiptDoc = doc.querySelector("#receipt-doc");
      for (const selector of ["#receipt-no", "#receipt-date", "#mode-pill", "#original-claim", "#overall-title", "#overall-why", "#overall-stamp", "#findings-list", "#evidence-list", "#total-spent", "#budget", "#remaining", "#payment-line"]) {
        receiptDoc.append(doc.querySelector(selector));
      }
    };
    const receipt = await world.load("receipt", prepareReceipt);
    envelope.receiptId = JSON.parse(world.storage.getItem("claimiaReceiptReference")!).receiptId;
    expect(receipt.text()).toContain(envelope.receiptId);
    expect(receipt.text()).toContain("Mock mode");
    expect(receipt.text()).toContain("$0.09");
    const investigateBeforeRefresh = world.counts.investigate;
    const refreshed = await world.load("receipt", prepareReceipt);
    envelope.receiptId = JSON.parse(world.storage.getItem("claimiaReceiptReference")!).receiptId;
    expect(refreshed.text()).toContain(envelope.receiptId);
    expect(world.counts.investigate).toBe(investigateBeforeRefresh + 1);
    expect(world.storage.getItem("claimiaReceipt")).toBeNull();

    await refreshed.querySelector("#download-btn").click(); await flush();
    expect(await world.blobs.at(-1)!.text()).toContain(envelope.receiptId);
    expect(await world.blobs.at(-1)!.text()).toContain("Mock mode");
    await refreshed.querySelector("#download-html-btn").click(); await flush();
    const html = await world.blobs.at(-1)!.text();
    expect(html).toContain(envelope.receiptId);
    expect(html).toContain("Solana activity is collapsing");
    await refreshed.querySelector("#copy-btn").click();
    expect(world.clipboard.at(-1)).toContain(envelope.receiptId);
    await refreshed.querySelector("#share-btn").click();
    expect(JSON.stringify(world.shares.at(-1))).toContain(envelope.receiptId);
    await refreshed.querySelector("#print-btn").click();
    expect(world.prints()).toBe(1);
    await refreshed.querySelector("#share-x-btn").click(); await flush();
    expect(world.opened.at(-1)).toContain("x.com/intent/post");
    expect(decodeURIComponent(world.opened.at(-1)!)).toContain("mock Claimia investigation");
    expect(decodeURIComponent(world.opened.at(-1)!)).toContain("no real payment");
  });


  it("Share on X uses native file sharing with image and caption when supported", async () => {
    const world = makeWorld(new FakeStorage(), { nativeFileShare: true });
    world.storage.setItem("claimiaInvestigation", JSON.stringify({ claim: DEMO, budgetCents: 10, mode: "mock" }));
    world.storage.setItem("claimiaMockConfirmed", "1");
    const receipt = await world.load("receipt");
    await receipt.querySelector("#share-x-btn").click(); await flush();
    const shared = world.shares.at(-1) as any;
    expect(shared.text).toContain("mock Claimia investigation");
    expect(shared.text).toContain("no real payment");
    expect(shared.files).toHaveLength(1);
    expect(shared.files[0].name).toBe("Claimia-Evidence-Receipt.png");
    expect(shared.files[0].type).toBe("image/png");
    expect(world.opened).toEqual([]);
    expect(receipt.querySelector("#action-status").textContent).toContain("Choose X");
  });

  it("empty, invalid and expired references never render stored receipt contents", async () => {
    const emptyWorld = makeWorld();
    const emptyReceipt = await emptyWorld.load("receipt");
    expect(emptyReceipt.text()).toContain("No investigation receipt is available yet");
    expect(emptyReceipt.querySelector("#download-btn").disabled).toBe(true);
    const emptyResults = await emptyWorld.load("results");
    expect(emptyResults.text()).toContain("No investigation results are available yet");
    expect(emptyWorld.counts.investigate).toBe(0);

    emptyWorld.storage.setItem("claimiaReceiptReference", JSON.stringify({ receiptId: "RCP 20200101 EXPIRED", claim: DEMO, budgetCents: 10, mode: "mock" }));
    const expiredOnly = await emptyWorld.load("receipt");
    expect(expiredOnly.text()).toContain("No investigation receipt is available yet");
    expect(expiredOnly.text()).not.toContain("EXPIRED");
    expect(emptyWorld.counts.investigate).toBe(0);
  });

  it("adversarial stored receipt tampering is ignored and server reruns every render", async () => {
    const response = await investigatePOST(new Request("https://claimia.test/api/investigate", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ claim: DEMO, budgetCents: 10, mode: "mock" }),
    }));
    const good = await response.json() as any;
    const marker = "TAMPERED_AUTHENTICITY_MARKER";
    const fakeHash = `0x${"a".repeat(64)}`;
    const cases: Array<[string, (e: any) => void, string]> = [
      ["verdict and explanation", (e) => { e.receipt.verdicts[0].stamp = "supported"; e.receipt.verdicts[0].explanation = marker; }, marker],
      ["confidence", (e) => { e.receipt.verdicts[0].confidence = 99; e.receipt.verdicts[0].explanation = marker; }, marker],
      ["evidence title and price", (e) => {
        e.receipt.shoppingList.items[0].title = marker;
        e.receipt.shoppingList.items[0].priceCents = 1;
        e.receipt.shoppingList.totalCents -= 2;
        e.receipt.purchases[0].title = marker;
        e.receipt.purchases[0].priceCents = 1;
        e.receipt.totalSpentCents -= 2;
        e.receipt.verdicts[0].evidenceTitles = [marker];
      }, marker],
      ["total and remaining", (e) => {
        e.receipt.purchases.forEach((purchase: any) => { purchase.priceCents = 0; });
        e.receipt.totalSpentCents = 0;
        e.receipt.verdicts[0].explanation = marker;
      }, marker],
      ["purchase status and transaction", (e) => {
        e.receipt.mode = "live";
        e.receipt.purchases[0].mode = "live";
        e.receipt.purchases[0].transaction = fakeHash;
        e.receipt.purchases[0].payer = `0x${"b".repeat(40)}`;
      }, fakeHash],
      ["original claim", (e) => { e.receipt.originalClaim = `${marker} claim that is long enough`; }, marker],
      ["invalid receipt reference", (e) => { e.receiptId = "RCP 20200101 EXPIRED"; e.receipt.verdicts[0].explanation = marker; }, marker],
    ];

    for (const [index, [name, tamper, forbidden]] of cases.entries()) {
      const world = makeWorld();
      const copy = JSON.parse(JSON.stringify(good));
      tamper(copy);
      // Keep the original ID except in the explicit invalid-reference case.
      if (name !== "invalid receipt reference") copy.receiptId = good.receiptId;
      world.storage.setItem("claimiaInvestigation", JSON.stringify({ claim: DEMO, budgetCents: 10, mode: "mock" }));
      world.storage.setItem("claimiaMockConfirmed", "1");
      world.storage.setItem("claimiaReceipt", JSON.stringify(copy));
      world.storage.setItem("claimiaReceiptReference", JSON.stringify({ receiptId: copy.receiptId, claim: DEMO, budgetCents: 10, mode: "mock" }));
      const page = await world.load(index % 2 === 0 ? "receipt" : "results");
      expect(world.counts.investigate, name).toBe(1);
      expect(page.text(), name).toContain(DEMO);
      expect(page.text(), name).toContain("$0.09");
      expect(page.text(), name).not.toContain(forbidden);
      expect(page.text(), name).not.toContain(fakeHash);
      expect(world.storage.getItem("claimiaReceipt"), name).toBeNull();
      const reference = JSON.parse(world.storage.getItem("claimiaReceiptReference")!);
      expect(reference, name).not.toHaveProperty("receipt");
      expect(reference.receiptId, name).toMatch(/^RCP \d{8} [0-9A-F]{4}$/);
      expect(page.text(), name).toContain(reference.receiptId);
    }
  });

  it("server error shows empty state and never falls back to stored contents", async () => {
    const world = makeWorld(new FakeStorage(), { failInvestigate: true });
    world.storage.setItem("claimiaInvestigation", JSON.stringify({ claim: DEMO, budgetCents: 10, mode: "mock" }));
    world.storage.setItem("claimiaMockConfirmed", "1");
    world.storage.setItem("claimiaReceipt", JSON.stringify({ receiptId: "RCP 20261220 FAKE", receipt: { originalClaim: "TAMPERED_AUTHENTICITY_MARKER" } }));
    const receipt = await world.load("receipt");
    expect(world.counts.investigate).toBe(1);
    expect(receipt.text()).toContain("Investigation service unavailable");
    expect(receipt.text()).toContain("No receipt is shown rather than inventing one");
    expect(receipt.text()).not.toContain("TAMPERED_AUTHENTICITY_MARKER");
    expect(receipt.querySelector("#download-btn").disabled).toBe(true);
    expect(world.storage.getItem("claimiaReceipt")).toBeNull();
  });

  it("new workspace investigation clears the older receipt", async () => {
    const world = makeWorld();
    world.storage.setItem("claimiaReceipt", JSON.stringify({ receiptId: "old", receipt: {} }));
    world.storage.setItem("claimiaReceiptReference", JSON.stringify({ receiptId: "old", claim: DEMO, budgetCents: 10, mode: "mock" }));
    world.storage.setItem("claimiaMockConfirmed", "1");
    const workspace = await world.load("workspace");
    workspace.querySelector("#claim").value = "Bitcoin is crashing today and the market is falling";
    await workspace.querySelector("#workspace-form").dispatch("submit");
    expect(world.storage.getItem("claimiaReceipt")).toBeNull();
    expect(world.storage.getItem("claimiaReceiptReference")).toBeNull();
    expect(world.storage.getItem("claimiaMockConfirmed")).toBeNull();
    const prepareReceipt = (doc: FakeDocument) => {
      const receiptDoc = doc.querySelector("#receipt-doc");
      for (const selector of ["#receipt-no", "#receipt-date", "#mode-pill", "#original-claim", "#overall-title", "#overall-why", "#overall-stamp", "#findings-list", "#evidence-list", "#total-spent", "#budget", "#remaining", "#payment-line"]) {
        receiptDoc.append(doc.querySelector(selector));
      }
    };
    const receipt = await world.load("receipt", prepareReceipt);
    expect(receipt.text()).toContain("No investigation receipt is available yet");
  });
});
