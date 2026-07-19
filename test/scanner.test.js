import test from "node:test";
import assert from "node:assert/strict";
import { scan, RULES, luhn, escapeRx } from "../src/scanner.js";

const SAMPLE =
  "Hi team — customer Sarah Chen (sarah.chen@example.com, +49 151 2345678) " +
  "reported a double charge on card 4111 1111 1111 1111. Please refund to " +
  "IBAN DE89 3704 0044 0532 0130 00 and update case HR-4821 before Monday.";

test("sample text detects exactly the expected identifiers", () => {
  const r = scan(SAMPLE);
  assert.equal(r.counts.EMAIL, 1);
  assert.equal(r.counts.IBAN, 1);
  assert.equal(r.counts.CASEID, 1);
  assert.equal(r.counts.CARD, 1);
  assert.equal(r.counts.PHONE, 1);
  assert.ok(r.counts.NAME >= 1);
  assert.equal(r.found, 6);
});

test("site hero sample matches the handoff acceptance counts", () => {
  const r = scan(
    "Summarize the claim for Sarah Chen (sarah@acme-legal.com), " +
      "IBAN DE89 3704 0044 0532 0130 00, matter DE-4471-882."
  );
  assert.deepEqual(r.counts, { NAME: 1, EMAIL: 1, IBAN: 1, CASEID: 1 });
  assert.equal(r.found, 4);
});

test("phone coverage: intl, NANP shape, national with context words", () => {
  assert.equal(scan("+49 151 2345678 direct").counts.PHONE, 1);
  assert.equal(scan("Call me at (555) 123-4567 today.").counts.PHONE, 1);
  assert.equal(scan("Front desk: 555-123-4567").counts.PHONE, 1);
  assert.equal(scan("Tel.: 030 693 20 21").counts.PHONE, 1);
  assert.equal(scan("Handy: 0151 23456789").counts.PHONE, 1);
  // same national number with NO phone context stays quiet (Presidio-style gate)
  assert.equal(scan("order 0151 23456789 confirmed").counts.PHONE, undefined);
});

test("IBAN mod-97: valid detected, checksum-invalid not flagged as IBAN", () => {
  assert.equal(scan("Konto: DE89 3704 0044 0532 0130 00").counts.IBAN, 1);
  assert.equal(scan("Konto: DE89 3704 0044 0532 0130 01").counts.IBAN, undefined);
});

test("Luhn-valid card is detected as CARD", () => {
  const r = scan("charged to 4111 1111 1111 1111 yesterday");
  assert.equal(r.counts.CARD, 1);
});

test("Luhn-invalid long number is NOT a CARD (or anything else)", () => {
  const r = scan("ref number 1234 5678 9012 3456 attached");
  assert.equal(r.counts.CARD, undefined);
  assert.equal(r.found, 0);
});

test("an IBAN never also counts as PHONE or CARD (rule order = priority)", () => {
  const r = scan("DE89 3704 0044 0532 0130 00");
  assert.deepEqual(r.counts, { IBAN: 1 });
  assert.equal(r.found, 1);
});

test("hits are sorted and non-overlapping", () => {
  const { hits } = scan(SAMPLE);
  for (let i = 1; i < hits.length; i++) {
    assert.ok(hits[i - 1].end <= hits[i].start);
  }
});

test("redaction replaces every hit and keeps the rest verbatim", () => {
  const r = scan(SAMPLE);
  for (const tok of ["[NAME]", "[EMAIL]", "[PHONE]", "[CARD]", "[IBAN]", "[CASE-ID]"]) {
    assert.ok(r.redactedText.includes(tok), `missing ${tok}`);
  }
  assert.ok(!r.redactedText.includes("sarah.chen@example.com"));
  assert.ok(!r.redactedText.includes("4111"));
  assert.ok(!r.redactedText.includes("DE89"));
  assert.ok(r.redactedText.startsWith("Hi team — customer "));
});

test("clean text passes through untouched", () => {
  const t = "nothing sensitive in this sentence at all.";
  const r = scan(t);
  assert.equal(r.found, 0);
  assert.equal(r.redactedText, t);
});

test("custom terms: case-insensitive, escaped, highest priority", () => {
  const r = scan("kickoff for project aurora is tomorrow", RULES, ["Project Aurora"]);
  assert.equal(r.counts.CUSTOM, 1);
  assert.ok(r.redactedText.includes("[CUSTOM]"));

  // custom beats NAME on the overlap; NAME still fires elsewhere
  const r2 = scan("Sarah Chen leads Project Aurora", RULES, ["Project Aurora"]);
  assert.equal(r2.counts.CUSTOM, 1);
  assert.equal(r2.counts.NAME, 1);

  // regex special chars are escaped, no throw
  const r3 = scan("edge (a+b) case", RULES, ["(a+b)"]);
  assert.equal(r3.counts.CUSTOM, 1);
});

test("DACH VAT id detected as VATID", () => {
  const r = scan("Umsatzsteuer: DE123456789 bitte");
  assert.deepEqual(r.counts, { VATID: 1 });
});

test("luhn + escapeRx helpers", () => {
  assert.equal(luhn("4111111111111111"), true);
  assert.equal(luhn("1234567890123456"), false);
  assert.equal(luhn("411"), false);
  assert.ok(new RegExp(escapeRx("a+b(c)?")).test("a+b(c)?"));
});

test("perf: 10k chars scans well under 50ms", () => {
  const big = SAMPLE.repeat(Math.ceil(10000 / SAMPLE.length));
  const t0 = performance.now();
  scan(big);
  const ms = performance.now() - t0;
  assert.ok(ms < 50, `scan took ${ms.toFixed(1)}ms`);
});
