#!/bin/sh
# Trust audit — the whole point of this extension is that it CANNOT phone home.
# Fails if the manifest gains any network-flavored permission, or if any
# network-capable API shows up in src/.
fail=0

# v2: the four declared AI-site content-script matches are the ONLY http
# mentions allowed in the manifest. Anything else (or any host_permissions
# key) fails the audit.
if grep -n 'http' manifest.json | grep -vE 'https://(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com)/\*'; then
  echo "FAIL: manifest.json mentions an unexpected http URL"
  fail=1
fi
if grep -n 'host_permissions' manifest.json; then
  echo "FAIL: manifest.json declares host_permissions"
  fail=1
fi

if grep -rn 'fetch(\|XMLHttpRequest\|sendBeacon\|WebSocket\|EventSource\|importScripts' src/; then
  echo "FAIL: network-capable API referenced in src/"
  fail=1
fi

if [ "$fail" -eq 0 ]; then
  echo "OK — no network permission in manifest, no network APIs in src/."
fi
exit $fail
