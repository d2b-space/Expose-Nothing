import { scan } from "./scanner.js";

const DEMO =
  "Hi team — customer Sarah Chen (sarah.chen@example.com, +49 151 2345678) " +
  "reported a double charge on card 4111 1111 1111 1111. Please refund to " +
  "IBAN DE89 3704 0044 0532 0130 00 and update case HR-4821 before Monday.";

const TOKENS = {
  CUSTOM: "[CUSTOM]", EMAIL: "[EMAIL]", IBAN: "[IBAN]", CARD: "[CARD]",
  PHONE: "[PHONE]", CASEID: "[CASE-ID]", VATID: "[VAT-ID]", NAME: "[NAME]",
};
const CHIP_ORDER = ["CUSTOM", "EMAIL", "IBAN", "CARD", "PHONE", "CASEID", "VATID", "NAME"];

const $ = (id) => document.getElementById(id);
const els = {
  input: $("input"), marked: $("marked"), editBtn: $("editBtn"), scanBtn: $("scanBtn"),
  result: $("result"), resultLine: $("resultLine"), chips: $("chips"),
  copyBtn: $("copyBtn"), toggleBtn: $("toggleBtn"),
  mainView: $("mainView"), settingsView: $("settingsView"), settingsBtn: $("settingsBtn"),
  backBtn: $("backBtn"), termInput: $("termInput"), addTermBtn: $("addTermBtn"),
  termList: $("termList"), siteLink: $("siteLink"),
};

const hasChrome = typeof chrome !== "undefined" && !!chrome.storage;

let customTerms = [];
let last = null;       // last scan result
let lastText = "";     // text that was scanned
let showingRedacted = false;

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
    // Empty state: demo sample + "try me" pulse — instant aha.
    els.input.value = DEMO;
    els.scanBtn.classList.add("pulse");
  }
}

function bindEvents() {
  els.scanBtn.addEventListener("click", runScan);
  els.input.addEventListener("input", () => {
    els.scanBtn.classList.remove("pulse");
    clearResult();
  });
  els.editBtn.addEventListener("click", backToEdit);
  els.marked.addEventListener("dblclick", backToEdit);
  els.copyBtn.addEventListener("click", copyRedacted);
  els.toggleBtn.addEventListener("click", toggleView);
  els.settingsBtn.addEventListener("click", () => switchView(true));
  els.backBtn.addEventListener("click", () => switchView(false));
  els.addTermBtn.addEventListener("click", addTerm);
  els.termInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addTerm();
  });
  els.siteLink.addEventListener("click", (e) => {
    if (!hasChrome || !chrome.tabs) return; // plain link outside the extension
    e.preventDefault();
    chrome.tabs.create({ url: els.siteLink.href });
  });
}

/* ── scanning ──────────────────────────────────────── */

function runScan() {
  els.scanBtn.classList.remove("pulse");
  lastText = els.input.value;
  last = scan(lastText, undefined, customTerms);
  showingRedacted = false;

  renderBox();
  els.input.classList.add("hidden");
  els.marked.classList.remove("hidden");
  els.editBtn.classList.remove("hidden");

  els.resultLine.textContent =
    last.found === 0
      ? "No identifiers found — looks clean"
      : `${last.found} identifier${last.found === 1 ? "" : "s"} found`;
  els.resultLine.classList.toggle("clean", last.found === 0);
  renderChips(last.counts);
  els.toggleBtn.textContent = "SHOW WHAT THE MODEL SEES";
  els.copyBtn.textContent = "COPY REDACTED";
  els.result.classList.remove("hidden");
}

/** Render highlights (or redacted tokens) from hit offsets — never innerHTML raw text. */
function renderBox() {
  els.marked.replaceChildren();
  let pos = 0;
  for (const h of last.hits) {
    if (h.start > pos) {
      els.marked.append(document.createTextNode(lastText.slice(pos, h.start)));
    }
    const el = document.createElement(showingRedacted ? "span" : "mark");
    el.className = showingRedacted ? "tok" : "hit";
    el.textContent = showingRedacted ? h.tok : lastText.slice(h.start, h.end);
    el.title = h.tok;
    els.marked.append(el);
    pos = h.end;
  }
  els.marked.append(document.createTextNode(lastText.slice(pos)));
}

function renderChips(counts) {
  els.chips.replaceChildren();
  for (const id of CHIP_ORDER) {
    if (!counts[id]) continue;
    const chip = document.createElement("span");
    chip.className = "chip" + (id === "NAME" ? " maybe" : "");
    chip.textContent = `${counts[id]}× ${TOKENS[id]}`;
    if (id === "NAME") chip.title = "Possible name — loose match by design";
    els.chips.append(chip);
  }
}

function toggleView() {
  if (!last) return;
  showingRedacted = !showingRedacted;
  renderBox();
  els.toggleBtn.textContent = showingRedacted ? "SHOW ORIGINAL" : "SHOW WHAT THE MODEL SEES";
}

function clearResult() {
  last = null;
  els.result.classList.add("hidden");
  els.marked.classList.add("hidden");
  els.editBtn.classList.add("hidden");
  els.input.classList.remove("hidden");
}

function backToEdit() {
  clearResult();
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

/* ── settings / custom terms ───────────────────────── */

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
