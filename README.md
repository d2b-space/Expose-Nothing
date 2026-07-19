# anonLLM PII Scanner

**Scan text for personal data before you paste it into any AI.** 100% local — the extension has no network permission, so nothing *can* leave your browser.

![demo](docs/demo.gif)

Paste → **SCAN & STRIP** → see exactly what a model would have seen — then copy the redacted version in one click.

## The privacy claim is verifiable

Most "private" tools ask you to trust them. This one you can audit in ten seconds — open [`manifest.json`](manifest.json):

```json
"permissions": ["contextMenus", "storage"]
```

No `host_permissions`, no `activeTab`, no `scripting`, no network permission of any kind. The extension is *incapable* of sending your text anywhere. CI fails the build if a network API ever appears in `src/` (`npm run audit:network`).

## Features (v1)

- **Popup scanner** — paste any text, detected identifiers are highlighted in place
- **Right-click → "Scan selection for PII"** — scans selected text from any page (Chrome hands over only the selection; the extension never reads the page)
- **Copy redacted** — one click puts the tokenized text (`[EMAIL]`, `[IBAN]`, …) on your clipboard
- **Show what the model sees** — toggle between highlights and the redacted view
- **Custom terms** — add project codenames, client names, internal IDs; stored in Chrome sync storage, matched case-insensitively

## v2: the paste guard (this branch)

On chatgpt.com, chat.openai.com, claude.ai, and gemini.google.com — and **only** there — v2 intercepts your paste into the prompt box. If the text contains identifiers, a modal stops it *before it reaches the page*: your paste with everything highlighted, the redacted version the model would get instead, and three choices — **paste redacted**, paste original, or cancel. Clean pastes pass through untouched; nothing else on the page is read.

This is the one feature that needs host permissions (those four sites, no others). Everything else — and the zero-network guarantee — is unchanged: the scan still runs entirely in your browser.

![paste guard](docs/guard.png)

## What it detects

| Rule | Example | Token |
|---|---|---|
| Email | `sarah.chen@example.com` | `[EMAIL]` |
| IBAN | `DE89 3704 0044 0532 0130 00` | `[IBAN]` |
| Card number (Luhn-validated) | `4111 1111 1111 1111` | `[CARD]` |
| Phone (intl. prefix) | `+49 151 2345678` | `[PHONE]` |
| Case / ticket ID | `HR-4821` | `[CASE-ID]` |
| VAT ID (DE/AT/CH) | `DE123456789` | `[VAT-ID]` |
| Possible name (loose heuristic) | `Sarah Chen` | `[NAME]` |
| Your custom terms | `Project Aurora` | `[CUSTOM]` |

Detection is regex-based and deliberately errs toward flagging (the `[NAME]` rule is loose by design). It is a pre-paste safety net, not a DLP guarantee.

## Install

- **Chrome Web Store:** coming shortly (in review)
- **From source:** clone this repo → open `chrome://extensions` → enable *Developer mode* → *Load unpacked* → select the repo folder

## Development

No dependencies, no build step.

```bash
node --test              # unit tests (Node 18+)
npm run audit:network    # proves: no network permission, no network APIs
```

Core detection lives in [`src/scanner.js`](src/scanner.js) — a pure module with an offset-based single-pass matcher. Rule order = priority, so an IBAN is never half-eaten by the phone or card rule.

## Roadmap

- **v1.1** — German locale pack (national phone formats, Steuernummer / Sozialversicherungsnummer), per-rule toggles, light theme
- **v2** — paste-guard on chatgpt.com / claude.ai / gemini.google.com: intercepts your paste and offers to redact first (opt-in, needs a host permission for those three sites only)
- **v2.1** — Firefox port

## License

[MIT](LICENSE)

---

Built by [**anonLLM**](https://d2b.space/anonllm?utm_source=github) — privacy infrastructure for teams. This scanner, as infrastructure, for your whole team.
