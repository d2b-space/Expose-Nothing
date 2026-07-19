/**
 * anonLLM PII Scanner — core library.
 * Pure module: no DOM, no chrome.* — unit-testable with `node --test`.
 *
 * Engine (Presidio-inspired, ported to zero-dependency JS):
 *   - rules are {id, re, tok, validate?, ctx?}
 *   - validate: checksum/plausibility gate (Luhn for cards, mod-97 for IBANs,
 *     digit-count for phones) — kills lookalike noise
 *   - ctx: context words (Presidio "context enhancement") — loose patterns
 *     only fire when a nearby word says "this is probably a phone"
 *   - offset-based single pass; earlier rules win on overlap (order = priority)
 */

/** Context words that make a bare national number count as a phone. */
export const PHONE_CTX = [
  "tel", "phone", "mobil", "handy", "call", "fon", "fax", "whatsapp",
  "ruf", "nummer", "number", "durchwahl", "festnetz", "contact",
  "kontakt", "reach", "erreichbar",
];

export const RULES = [
  { id: "EMAIL",  re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,                  tok: "[EMAIL]" },
  // IBAN shape (15–34 alnum) + mod-97 checksum validation
  { id: "IBAN",   re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, tok: "[IBAN]",  validate: ibanValid },
  // card / long number — Luhn-validated
  { id: "CARD",   re: /\b(?:\d[ -]?){13,19}\b/g,                                          tok: "[CARD]",  validate: luhn },
  // phones, three shapes sharing one id (counts/chips merge):
  // 1) international prefix — strong signal, no context needed
  { id: "PHONE",  re: /(?:\+|\b00)\d[\d ()\/-]{7,}\d/g,                                   tok: "[PHONE]", validate: (s) => plausiblePhone(s, 8, 15) },
  // 2) NANP shape 3-3-4 with separators — strong signal
  { id: "PHONE",  re: /(?:\(\d{3}\)|\b\d{3})[ .-]\d{3}[ .-]\d{4}\b/g,                     tok: "[PHONE]", validate: (s) => plausiblePhone(s, 10, 11) },
  // 3) national 0-prefixed (DE/AT/CH style) — loose, so context-gated
  { id: "PHONE",  re: /\(?\b0\d[\d ()\/.–-]{5,16}\d\b/g,                                  tok: "[PHONE]", validate: (s) => plausiblePhone(s, 9, 12), ctx: PHONE_CTX },
  { id: "CASEID", re: /\b[A-Z]{1,3}-\d{3,5}(?:-\d{2,4})?\b/g,                             tok: "[CASE-ID]" },
  // DACH VAT ids
  { id: "VATID",  re: /\b(?:DE|AT|CH)E?\d{8,11}\b/g,                                      tok: "[VAT-ID]" },
  // keep LAST — loose by design; treat as "possible name"
  { id: "NAME",   re: /\b[A-Z][a-z]+ [A-Z][a-z]+\b/g,                                     tok: "[NAME]" },
];

/** Escape a string for literal use inside a RegExp. */
export function escapeRx(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Luhn checksum — true when the digit sequence is a plausible card number. */
export function luhn(raw) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

/** IBAN mod-97 checksum (ISO 13616) — no BigInt needed, iterative mod. */
export function ibanValid(raw) {
  const s = raw.replace(/ /g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const rearranged = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const part = code >= 65 ? String(code - 55) : ch; // A→10 … Z→35
    for (const d of part) {
      rem = (rem * 10 + (d.charCodeAt(0) - 48)) % 97;
    }
  }
  return rem === 1;
}

/** Phone plausibility: digit count within [min, max]. */
export function plausiblePhone(raw, min = 8, max = 15) {
  const n = raw.replace(/\D/g, "").length;
  return n >= min && n <= max;
}

/** Presidio-style context check: a keyword near the match (before or after). */
function nearCtx(text, start, end, words) {
  const win = (
    text.slice(Math.max(0, start - 36), start) + " " + text.slice(end, end + 18)
  ).toLowerCase();
  return words.some((w) => win.includes(w));
}

function overlaps(hits, start, end) {
  return hits.some((h) => start < h.end && end > h.start);
}

/** Rebuild `text`, replacing each hit via `fn(hit)` — single pass over sorted offsets. */
function render(text, hits, fn) {
  let out = "";
  let pos = 0;
  for (const h of hits) {
    out += text.slice(pos, h.start) + fn(h);
    pos = h.end;
  }
  return out + text.slice(pos);
}

/**
 * Scan `text` for personal identifiers.
 * @param {string}   text
 * @param {Array}    rules  detection rules, defaults to RULES
 * @param {string[]} custom user terms — matched exact, case-insensitive, regex-escaped
 * @returns {{found:number, counts:Object, redactedText:string, hits:Array}}
 */
export function scan(text, rules = RULES, custom = []) {
  const all = [
    ...custom
      .filter((t) => typeof t === "string" && t.trim().length > 0)
      .map((t) => ({ id: "CUSTOM", re: new RegExp(escapeRx(t.trim()), "gi"), tok: "[CUSTOM]" })),
    ...rules,
  ];

  const hits = []; // {start, end, id, tok, match}
  for (const r of all) {
    for (const m of text.matchAll(r.re)) {
      if (r.validate && !r.validate(m[0])) continue;
      if (r.ctx && !nearCtx(text, m.index, m.index + m[0].length, r.ctx)) continue;
      if (overlaps(hits, m.index, m.index + m[0].length)) continue; // first rule wins
      hits.push({ start: m.index, end: m.index + m[0].length, id: r.id, tok: r.tok, match: m[0] });
    }
  }
  hits.sort((a, b) => a.start - b.start);

  return {
    found: hits.length,
    counts: hits.reduce((c, h) => ((c[h.id] = (c[h.id] || 0) + 1), c), {}),
    redactedText: render(text, hits, (h) => h.tok),
    hits, // the popup/guard render highlights from these offsets — never innerHTML raw text
  };
}
