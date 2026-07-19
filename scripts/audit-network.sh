#!/bin/sh
# Trust audit — the whole point of this extension is that it CANNOT phone home.
# Fails if the manifest gains any network-flavored permission, or if any
# network-capable API shows up in src/.
fail=0

if grep -n 'http\|host_permissions' manifest.json; then
  echo "FAIL: manifest.json mentions http/host_permissions"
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
