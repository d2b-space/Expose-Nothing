# anonLLM PII Scanner

**Scan text for personal data before you paste it into an AI.** Detection runs entirely in your browser: no accounts, no analytics, and no network code anywhere in the extension.

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/fpkdogdhhhmpnpgajgigljknkgekggli?label=chrome%20web%20store)](https://chromewebstore.google.com/detail/anonllm-pii-scanner/fpkdogdhhhmpnpgajgigljknkgekggli)
[![Users](https://img.shields.io/chrome-web-store/users/fpkdogdhhhmpnpgajgigljknkgekggli)](https://chromewebstore.google.com/detail/anonllm-pii-scanner/fpkdogdhhhmpnpgajgigljknkgekggli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![demo](docs/demo.gif)

Paste → **SCAN & STRIP** → see exactly what a model would have seen, then copy the redacted version in one click.

**[Install from the Chrome Web Store →](https://chromewebstore.google.com/detail/anonllm-pii-scanner/fpkdogdhhhmpnpgajgigljknkgekggli)**

## The privacy claim is verifiable

Most "private" tools ask you to trust them. This one you can audit in about ten seconds — open [`manifest.json`](manifest.json):

```json
"permissions": ["contextMenus", "storage"],
"host_permissions": [
  "https://chatgpt.com/*",
  "https://chat.openai.com/*",
  "https://claude.ai/*",
  "https://gemini.google.com/*"
]
```

That's the whole surface. The host permissions exist for one reason: the paste guard has to see your paste event on those four sites before the page does. There is no `activeTab`, no broad `<all_urls>`, no analytics SDK, and no network API of any kind — `npm run audit:network` fails the build if `fetch`, `XMLHttpRequest`, `WebSocket` or `sendBeacon` ever appears in `src/`. The extension cannot send your text anywhere, and you don't have to take my word for it.

## The paste guard

On `chatgpt.com`, `chat.openai.com`, `claude.ai` and `gemini.google.com` — and only there — the extension intercepts your paste into the prompt box. If the text contains identifiers, a dialog stops it *before it reaches the page*: your paste with everything highlighted, the redacted version the model would get instead, and three choices — **paste redacted**, paste original, or cancel. Clean pastes pass through untouched. Nothing else on the page is read.

Don't need it right now? Pause it from the popup for an hour, four hours, or until you switch it back on. Timed pauses count down and resume on their own.

![paste guard](docs/guard.png)

## Features

- **Popup scanner** — paste any text, detected identifiers are highlighted in place
- **Right-click → "Scan selection for PII"** — scans selected text from any page (Chrome hands over only the selection; the extension never reads the page)
- **Copy redacted** — one click puts the tokenized text on your clipboard
- **What the model sees** — toggle between highlights and the redacted view
- **Custom terms with your own tokens** — add client names, project codenames, internal IDs, and choose what each becomes (`Project Aurora` → `[PROJECT AURORA]`, or `[CLIENT]`, or whatever you type). Stored in Chrome sync storage, matched case-insensitively
- **Light and dark** — follows the browser, or pin one from the popup header

## What it detects

| Rule | Example | Token |
|---|---|---|
| Email | `sarah.chen@example.com` | `[EMAIL]` |
| IBAN (mod-97 validated) | `DE89 3704 0044 0532 0130 00` | `[IBAN]` |
| Card number (Luhn validated) | `4111 1111 1111 1111` | `[CARD]` |
| Phone (intl., US, DE national) | `+49 151 2345678` | `[PHONE]` |
| Case / ticket ID | `HR-4821` | `[CASE-ID]` |
| VAT ID (DE/AT/CH) | `DE123456789` | `[VAT-ID]` |
| Possible name (loose heuristic) | `Sarah Chen` | `[NAME]` |
| Your custom terms | `Project Aurora` | your token |

Detection is regex-based and deliberately errs toward flagging — the `[NAME]` rule is loose by design. Cards and IBANs are checksum-validated to cut the false alarms that matter most. Treat it as a pre-paste safety net, not a DLP guarantee.

## Install

- **Chrome Web Store:** [anonLLM PII Scanner](https://chromewebstore.google.com/detail/anonllm-pii-scanner/fpkdogdhhhmpnpgajgigljknkgekggli)
- **From source:** clone this repo → open `chrome://extensions` → enable *Developer mode* → *Load unpacked* → select the repo folder

## Development

No dependencies, no build step.

```bash
node --test              # unit tests (Node 18+)
npm run audit:network    # proves: no network APIs in src/
```

Core detection lives in [`src/scanner.js`](src/scanner.js), a pure module with an offset-based single-pass matcher. Rule order is priority order, so an IBAN never gets half-eaten by the phone or card rule. `isPaused()` and `customToken()` are pure and unit-tested too.

## Roadmap

- German locale pack (Steuernummer, Sozialversicherungsnummer, per-rule toggles)
- `libphonenumber-js` for phone matching
- Firefox port
- In-browser NER, so names stop relying on a heuristic

Issues and PRs welcome — especially false positives and false negatives with the text that caused them.

## License

[MIT](LICENSE)

---

Built by [**anonLLM**](https://d2b.space/anonllm?utm_source=github) — privacy infrastructure for teams. This scanner, as infrastructure, for your whole team.
