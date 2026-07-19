import { scan } from "./scanner.js";

// Same sample as the d2b.space/anonllm hero scanner — the funnel feels continuous.
const DEMO =
  "Summarize the claim for Sarah Chen (sarah@acme-legal.com), " +
  "IBAN DE89 3704 0044 0532 0130 00, matter DE-4471-882.";

const TOKENS = {
  CUSTOM: "[CUSTOM]", EMAIL: "[EMAIL]", IBAN: "[IBAN]", CARD: "[CARD]",
  PHONE: "[PHONE]", CASEID: "[CASE-ID]", VATID: "[VAT-ID]", NAME: "[NAME]",
};
const CHIP_ORDER = ["CUSTOM", "EMAIL", "IBAN", "CARD", "PHONE", "CASEID", "VATID", "NAME"];

const $ = (id) => document.getElementById(id);
const els = {
  input: $("input"), marked: $("marked"), editBtn: $("editBtn"), scanBtn: $("scanBtn"),
  countNum: $("countNum"), countLabel: $("countLabel"), chips: $("chips"),
  model: $("model"), copyBtn: $("copyBtn"),
  mainView: $("mainView"), settingsView: $("settingsView"), settingsBtn: $("settingsBtn"),
  backBtn: $("backBtn"), termInput: $("termInput"), addTermBtn: $("addTermBtn"),
  termList: $("termList"), siteLink: $("siteLink"),
};

const hasChrome = typeof chrome !== "undefined" && !!chrome.storage;

let customTerms = [];
let last = null;
let lastText = "";

init();

async function init() {
  bindEvents();

  if (hasChrome) {
    const { customTerms: saved = [] } = await chrome.storage.sync.get({ customTerms: [] });
    customTerms = saved;
  }
  renderTerms();

  // Selection handed over by the context-menu service worker?
  let pending = null;
  if (hasChrome && chrome.storage.session) {
    const s = await chrome.storage.session.get("pendingSelection");
    pending = s.pendingSelection || null;
  }

  if (pending) {
    els.input.value = pending;
    chrome.storage.session.remove("pendingSelection");
    if (chrome.action) chrome.action.setBadgeText({ text: "" });
    runScan();
  } else {
    // Empty state: the site's demo sample + "try me" pulse.
    els.input.value = DEMO;
    els.scanBtn.classList.add("pulse");
  }
}

function bindEvents() {
  els.scanBtn.addEventListener("click", runScan);
  els.input.addEventListener("input", resetResult);
  els.editBtn.addEventListener("click", backToEdit);
  els.marked.addEventListener("dblclick", backToEdit);
  els.copyBtn.addEventListener("click", copyRedacted);
  els.settingsBtn.addEventListener("click", () => switchView(true));
  els.backBtn.addEventListener("click", () => switchView(false));
  els.addTermBtn.addEventListener("click", addTerm);
  els.termInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addTerm();
  });
  els.siteLink.addEventListener("click", (e) => {
    if (!hasChrome || !chrome.tabs) return;
    e.preventDefault();
    chrome.tabs.create({ url: els.siteLink.href });
  });
}

/* ── scanning ─────────────────────────────────────── */

function runScan() {
  els.scanBtn.classList.remove("pulse");
  lastText = els.input.value;
  last = scan(lastText, undefined, customTerms);

  renderMarked();
  els.input.classList.add("hidden");
  els.marked.classList.remove("hidden");
  els.editBtn.classList.remove("hidden");

  els.countNum.textContent = String(last.found);
  els.countLabel.textContent =
    last.found === 1 ? "IDENTIFIER FOUND" : "IDENTIFIERS FOUND";
  renderChips(last.counts);
  renderModel();
  els.copyBtn.disabled = false;
  els.copyBtn.textContent = "COPY REDACTED";
}

/** Highlights from hit offsets — never innerHTML raw text. */
function renderMarked() {
  els.marked.replaceChildren();
  let pos = 0;
  for (const h of last.hits) {
    if (h.start > pos) {
      els.marked.append(document.createTextNode(lastText.slice(pos, h.start)));
    }
    const m = document.createElement("mark");
    m.className = "hit";
    m.textContent = lastText.slice(h.start, h.end);
    m.title = h.tok;
    els.marked.append(m);
    pos = h.end;
  }
  els.marked.append(document.createTextNode(lastText.slice(pos)));
}

/** "What the model sees" — tokens where the identifiers were. */
function renderModel() {
  els.model.replaceChildren();
  if (!lastText) {
    const p = document.createElement("span");
    p.className = "placeholder";
    p.textContent = "—";
    els.model.append(p);
    return;
  }
  let pos = 0;
  for (const h of last.hits) {
    if (h.start > pos) {
      els.model.append(document.createTextNode(lastText.slice(pos, h.start)));
    }
    const t = document.createElement("span");
    t.className = "tok";
    t.textContent = h.tok;
    els.model.append(t);
    pos = h.end;
  }
  els.model.append(document.createTextNode(lastText.slice(pos)));
}

function renderChips(counts) {
  els.chips.replaceChildren();
  for (const id of CHIP_ORDER) {
    if (!counts[id]) continue;
    const chip = document.createElement("span");
    chip.className = "chip" + (id === "NAME" ? " maybe" : "");
    const b = document.createElement("b");
    b.textContent = `${counts[id]}×`;
    chip.append(b, document.createTextNode(" " + TOKENS[id]));
    if (id === "NAME") chip.title = "Possible name — loose match by design";
    els.chips.append(chip);
  }
}

function resetResult() {
  els.scanBtn.classList.remove("pulse");
  last = null;
  lastText = "";
  els.marked.classList.add("hidden");
  els.editBtn.classList.add("hidden");
  els.input.classList.remove("hidden");
  els.countNum.textContent = "0";
  els.countLabel.textContent = "IDENTIFIERS FOUND";
  els.chips.replaceChildren();
  els.model.replaceChildren();
  const p = document.createElement("span");
  p.className = "placeholder";
  p.textContent = "—";
  els.model.append(p);
  els.copyBtn.disabled = true;
  els.copyBtn.textContent = "COPY REDACTED";
}

function backToEdit() {
  resetResult();
  els.input.focus();
}

async function copyRedacted() {
  if (!last) return;
  try {
    await navigator.clipboard.writeText(last.redactedText);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = last.redactedText;
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  els.copyBtn.textContent = "COPIED ✓";
  setTimeout(() => (els.copyBtn.textContent = "COPY REDACTED"), 1400);
}

/* ── settings / custom terms ──────────────────────── */

function switchView(showSettings) {
  els.mainView.classList.toggle("hidden", showSettings);
  els.settingsView.classList.toggle("hidden", !showSettings);
  if (showSettings) els.termInput.focus();
}

async function addTerm() {
  const t = els.termInput.value.trim();
  if (!t) return;
  if (!customTerms.some((x) => x.toLowerCase() === t.toLowerCase())) {
    customTerms.push(t);
    await saveTerms();
    renderTerms();
  }
  els.termInput.value = "";
  els.termInput.focus();
}

async function removeTerm(i) {
  customTerms.splice(i, 1);
  await saveTerms();
  renderTerms();
}

async function saveTerms() {
  if (hasChrome) await chrome.storage.sync.set({ customTerms });
}

function renderTerms() {
  els.termList.replaceChildren();
  if (customTerms.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No custom terms yet.";
    els.termList.append(li);
    return;
  }
  customTerms.forEach((t, i) => {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = t;
    const btn = document.createElement("button");
    btn.className = "remove";
    btn.textContent = "✕";
    btn.title = "Remove";
    btn.addEventListener("click", () => removeTerm(i));
    li.append(span, btn);
    els.termList.append(li);
  });
}
