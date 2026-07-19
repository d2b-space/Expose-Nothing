// anonLLM PII Scanner — paste guard (v2 content script).
// Runs ONLY on the AI sites declared in manifest.json content_scripts.
//
// What it does: intercepts a paste into an editable field, scans the text
// with the same local scanner the popup uses, and — only if identifiers are
// found — stops the paste and shows a modal with the highlighted paste and
// the redacted version the model would get instead. The user chooses:
// paste redacted, paste original, or cancel.
//
// What it does NOT do: read the page, watch typing, or touch the network.
// Clean pastes pass through untouched. No network APIs exist in this file.

(async () => {
  if (window.__anonllmGuard) return;
  window.__anonllmGuard = true;

  const { scan } = await import(chrome.runtime.getURL("src/scanner.js"));

  let customTerms = [];
  try {
    const r = await chrome.storage.sync.get({ customTerms: [] });
    customTerms = r.customTerms || [];
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === "sync" && ch.customTerms) customTerms = ch.customTerms.newValue || [];
    });
  } catch {
    /* storage unavailable — default rules still apply */
  }

  let modalOpen = false;

  document.addEventListener("paste", onPaste, true);

  function editableFrom(e) {
    const path = e.composedPath ? e.composedPath() : [e.target];
    for (const el of path) {
      if (!el || el.nodeType !== 1) continue;
      if (
        el.isContentEditable ||
        el.tagName === "TEXTAREA" ||
        (el.tagName === "INPUT" && /^(text|search|url|tel|email)$/i.test(el.type || "text"))
      ) {
        return el;
      }
    }
    const a = document.activeElement;
    return a && (a.isContentEditable || a.tagName === "TEXTAREA" || a.tagName === "INPUT")
      ? a
      : null;
  }

  function onPaste(e) {
    if (modalOpen) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const target = editableFrom(e);
    if (!target) return;
    const text = e.clipboardData && e.clipboardData.getData("text/plain");
    if (!text || !text.trim()) return;

    const result = scan(text, undefined, customTerms);
    if (result.found === 0) return; // clean → the paste proceeds untouched

    e.preventDefault();
    e.stopImmediatePropagation();
    showModal(text, result, target);
  }

  function insert(target, text) {
    try {
      target.focus();
    } catch {}
    let ok = false;
    try {
      ok = document.execCommand("insertText", false, text);
    } catch {}
    if (!ok && target && "value" in target) {
      const s = target.selectionStart ?? target.value.length;
      const t = target.selectionEnd ?? target.value.length;
      target.value = target.value.slice(0, s) + text + target.value.slice(t);
      target.selectionStart = target.selectionEnd = s + text.length;
      target.dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType: "insertText", data: text })
      );
    }
  }

  // Brand fonts, loaded from the extension bundle (still zero network).
  function ensureFonts() {
    if (document.getElementById("anonllm-guard-fonts")) return;
    const u = (f) => chrome.runtime.getURL("fonts/" + f);
    const st = document.createElement("style");
    st.id = "anonllm-guard-fonts";
    st.textContent = [
      `@font-face{font-family:"anonLLM Mono";src:url("${u("jetbrains-mono-latin-400-normal.woff2")}") format("woff2");font-weight:400;font-style:normal;font-display:swap;}`,
      `@font-face{font-family:"anonLLM Mono";src:url("${u("jetbrains-mono-latin-700-normal.woff2")}") format("woff2");font-weight:700;font-style:normal;font-display:swap;}`,
      `@font-face{font-family:"anonLLM Grotesk";src:url("${u("space-grotesk-latin-500-normal.woff2")}") format("woff2");font-weight:500;font-style:normal;font-display:swap;}`,
      `@font-face{font-family:"anonLLM Grotesk";src:url("${u("space-grotesk-latin-700-normal.woff2")}") format("woff2");font-weight:700;font-style:normal;font-display:swap;}`,
    ].join("\n");
    (document.head || document.documentElement).appendChild(st);
  }

  const CSS = `
    * { box-sizing: border-box; margin: 0; padding: 0; border-radius: 0; }
    .backdrop {
      position: fixed; inset: 0;
      background: rgba(19, 19, 18, 0.7);
      display: flex; align-items: center; justify-content: center;
      padding: 24px;
    }
    .panel {
      background: #1B1B1B;
      background-image:
        linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px);
      background-size: 28px 28px;
      border: 1px dashed rgba(255, 255, 255, 0.28);
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6);
      width: min(620px, 94vw);
      max-height: 88vh;
      overflow-y: auto;
      color: #EFECE3;
      font-family: "anonLLM Grotesk", system-ui, sans-serif;
    }
    .head {
      display: flex; align-items: center; gap: 9px;
      padding: 11px 14px;
      border-bottom: 1px dashed rgba(255, 255, 255, 0.28);
      background: #151515;
      font-family: "anonLLM Mono", ui-monospace, monospace;
      font-size: 10px; letter-spacing: 0.16em;
      color: rgba(239, 236, 227, 0.55);
    }
    .tdots { display: inline-flex; gap: 5px; }
    .tdots i { width: 8px; height: 8px; border-radius: 50%; background: rgba(239,236,227,.22); }
    .head-title { flex: 1; }
    .x {
      background: none; border: none; cursor: pointer;
      color: rgba(239, 236, 227, 0.55); font-size: 13px; line-height: 1;
    }
    .x:hover { color: #FF2D55; }
    .body { padding: 16px 18px 18px; display: flex; flex-direction: column; gap: 12px; }
    .headline { font-size: 21px; font-weight: 700; letter-spacing: -0.02em; }
    .headline .num { color: #FF2D55; }
    .sub { font-size: 13px; color: rgba(239, 236, 227, 0.55); margin-top: -6px; }
    .chips { display: flex; flex-wrap: wrap; gap: 5px; }
    .chip {
      font-family: "anonLLM Mono", ui-monospace, monospace;
      font-size: 10px; color: #EFECE3;
      border: 1px dashed rgba(255, 255, 255, 0.28);
      padding: 3px 7px;
    }
    .chip b { color: #BBFF00; font-weight: 700; }
    .box { border: 1px dashed rgba(255, 255, 255, 0.28); background: rgba(32,32,32,.72); }
    .box-label {
      font-family: "anonLLM Mono", ui-monospace, monospace;
      font-size: 9.5px; letter-spacing: 0.18em;
      color: rgba(239, 236, 227, 0.55);
      padding: 7px 12px;
      border-bottom: 1px dashed rgba(255, 255, 255, 0.28);
    }
    .box-text {
      padding: 10px 12px;
      font-family: "anonLLM Mono", ui-monospace, monospace;
      font-size: 13px; line-height: 1.7;
      max-height: 170px; overflow-y: auto;
      white-space: pre-wrap; word-break: break-word;
    }
    .box-text::-webkit-scrollbar { width: 8px; }
    .box-text::-webkit-scrollbar-thumb { background: rgba(239,236,227,.15); }
    mark.hit {
      background: rgba(0, 240, 255, 0.08);
      color: #00F0FF;
      border: 1px solid rgba(0, 240, 255, 0.55);
      padding: 0 3px; margin: 0 1px;
    }
    .tok { color: #00F0FF; font-weight: 700; }
    .btns { display: flex; gap: 8px; }
    .primary {
      flex: 1.4;
      background: #00F0FF; color: #00201F; border: none;
      font-family: "anonLLM Mono", ui-monospace, monospace;
      font-weight: 700; font-size: 11.5px; letter-spacing: 0.18em;
      padding: 14px 10px; cursor: pointer;
    }
    .primary:hover { filter: brightness(1.1); }
    .ghost {
      flex: 1;
      background: none; border: 1px dashed rgba(255, 255, 255, 0.28);
      color: rgba(239, 236, 227, 0.55);
      font-family: "anonLLM Mono", ui-monospace, monospace;
      font-size: 10px; letter-spacing: 0.14em;
      padding: 14px 10px; cursor: pointer;
    }
    .ghost:hover { color: #00F0FF; border-color: rgba(0, 240, 255, 0.5); }
    .micro {
      font-family: "anonLLM Mono", ui-monospace, monospace;
      font-size: 9px; letter-spacing: 0.14em;
      color: rgba(239, 236, 227, 0.45);
      text-align: center;
    }
    .micro b { color: rgba(239, 236, 227, 0.7); font-weight: 400; }
  `;

  // Static skeleton — contains no user data; user text is inserted via
  // textContent/createTextNode only (never innerHTML of pasted text).
  const SKELETON = `
    <div class="backdrop">
      <div class="panel" role="dialog" aria-modal="true" aria-label="anonLLM paste guard">
        <div class="head">
          <span class="tdots"><i></i><i></i><i></i></span>
          <span class="head-title">anonLLM · PASTE GUARD · LOCAL ONLY</span>
          <button class="x" data-act="cancel" aria-label="Cancel">✕</button>
        </div>
        <div class="body">
          <div class="headline"><span class="num"></span> <span class="what"></span> in your paste</div>
          <div class="sub">Caught before it reached the page — nothing was sent anywhere.</div>
          <div class="chips"></div>
          <div class="box">
            <div class="box-label">YOUR PASTE</div>
            <div class="box-text orig"></div>
          </div>
          <div class="box">
            <div class="box-label">WHAT THE MODEL GETS INSTEAD</div>
            <div class="box-text red"></div>
          </div>
          <div class="btns">
            <button class="primary" data-act="redacted">PASTE REDACTED</button>
            <button class="ghost" data-act="original">PASTE ORIGINAL</button>
            <button class="ghost" data-act="cancel">CANCEL</button>
          </div>
          <div class="micro">RUNS 100% IN YOUR BROWSER · <b>ESC</b> TO CANCEL · <b>ENTER</b> TO PASTE REDACTED</div>
        </div>
      </div>
    </div>`;

  function showModal(text, result, target) {
    modalOpen = true;
    ensureFonts();

    const host = document.createElement("div");
    host.id = "anonllm-guard-host";
    host.style.cssText = "all:initial; position:fixed; inset:0; z-index:2147483647;";
    const root = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = CSS;
    root.append(style);

    const tpl = document.createElement("template");
    tpl.innerHTML = SKELETON; // static markup only — no user data
    root.append(tpl.content.cloneNode(true));

    root.querySelector(".num").textContent = String(result.found);
    root.querySelector(".what").textContent =
      result.found === 1 ? "identifier" : "identifiers";

    // chips
    const chips = root.querySelector(".chips");
    for (const [id, n] of Object.entries(result.counts)) {
      const chip = document.createElement("span");
      chip.className = "chip";
      const b = document.createElement("b");
      b.textContent = `${n}×`;
      const tok = result.hits.find((h) => h.id === id)?.tok || `[${id}]`;
      chip.append(b, document.createTextNode(" " + tok));
      chips.append(chip);
    }

    // original with highlights + redacted with tokens — offset-based, safe
    const orig = root.querySelector(".orig");
    const red = root.querySelector(".red");
    let p1 = 0;
    for (const h of result.hits) {
      if (h.start > p1) orig.append(document.createTextNode(text.slice(p1, h.start)));
      const m = document.createElement("mark");
      m.className = "hit";
      m.textContent = text.slice(h.start, h.end);
      m.title = h.tok;
      orig.append(m);
      p1 = h.end;
    }
    orig.append(document.createTextNode(text.slice(p1)));

    let p2 = 0;
    for (const h of result.hits) {
      if (h.start > p2) red.append(document.createTextNode(text.slice(p2, h.start)));
      const t = document.createElement("span");
      t.className = "tok";
      t.textContent = h.tok;
      red.append(t);
      p2 = h.end;
    }
    red.append(document.createTextNode(text.slice(p2)));

    function close() {
      host.remove();
      document.removeEventListener("keydown", onKey, true);
      modalOpen = false;
    }

    function act(name) {
      close();
      if (name === "redacted") insert(target, result.redactedText);
      else if (name === "original") insert(target, text);
    }

    root.querySelectorAll("[data-act]").forEach((b) =>
      b.addEventListener("click", () => act(b.dataset.act))
    );
    root.querySelector(".backdrop").addEventListener("click", (e) => {
      if (e.target === e.currentTarget) act("cancel");
    });

    function onKey(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        act("cancel");
      }
    }
    document.addEventListener("keydown", onKey, true);

    document.documentElement.append(host);
    root.querySelector(".primary").focus();
  }
})();
