/**
 * anonLLM PII Scanner — core library.
 * Pure module: no DOM, no chrome.* — unit-testable with `node --test`.
 *
 * Offset-based single pass:
 *   1. collect matches from all rules (custom terms first, then RULES in order)
 *   2. earlier rules win on overlap (rule order = priority)
 *   3. render the redacted output once from the collected offsets
 */

export const RULES = [
  { id: "EMAIL",  re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,                  tok: "[EMAIL]"   },
  // widened: real IBANs are 15–34 alphanumeric characters
  { id: "IBAN",   re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, tok: "[IBAN]"    },
  // card / long number — validated with Luhn in scan() to cut noise
  { id: "CARD",   re: /\b(?:\d[ -]?){13,19}\b/g,                                          tok: "[CARD]"    },
  // tightened: require intl prefix so PHONE doesn't eat IBAN/CARD leftovers
  { id: "PHONE",  re: /(?:\+|\b00)\d[\d ()\/-]{7,}\d/g,                                   tok: "[PHONE]"   },
  { id: "CASEID", re: /\b[A-Z]{1,3}-\d{3,5}(?:-\d{2,4})?\b/g,                             tok: "[CASE-ID]" },
  // DACH VAT ids
  { id: "VATID",  re: /\b(?:DE|AT|CH)E?\d{8,11}\b/g,                                      tok: "[VAT-ID]"  },
  // keep LAST — loose by design; treat as "possible name"
  { id: "NAME",   re: /\b[A-Z][a-z]+ [A-Z][a-z]+\b/g,                                     tok: "[NAME]"    },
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
      if (r.id === "CARD" && !luhn(m[0])) continue;
      if (overlaps(hits, m.index, m.index + m[0].length)) continue; // first rule wins
      hits.push({ start: m.index, end: m.index + m[0].length, id: r.id, tok: r.tok, match: m[0] });
    }
  }
  hits.sort((a, b) => a.start - b.start);

  return {
    found: hits.length,
    counts: hits.reduce((c, h) => ((c[h.id] = (c[h.id] || 0) + 1), c), {}),
    redactedText: render(text, hits, (h) => h.tok),
    hits, // the popup renders highlights from these offsets — never innerHTML raw text
  };
}
