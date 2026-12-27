#!/bin/bash
set -euo pipefail
device=$1
id=$2
diagnostics="${RUNNER_TEMP:-/tmp}/ipad-diagnostics"
data=$(xcrun simctl get_app_container "$device" "$id" data)
[[ -n "$data" && -d "$data" ]]
for attempt in 1 2; do
  # A fresh marker keeps a late result from the first process out of the second test.
  marker="smoke-$attempt-$$"
  if xcrun simctl launch "$device" "$id" --smoke "$marker"; then
    for i in {1..90}; do
      if [[ -f "$data/tmp/$marker" ]]; then
        [[ "$(cat "$data/tmp/$marker")" == ok ]] || break
        echo "PASS: iPad open menu (attempt $attempt)"
        exit 0
      fi
      sleep 1
    done
  fi
  mkdir -p "$diagnostics"
  echo "::warning::iPad open menu did not become visible (attempt $attempt)"
  xcrun simctl io "$device" screenshot "$diagnostics/attempt-$attempt.png" || true
  if [[ -f "$data/tmp/$marker" ]]; then
    cat "$data/tmp/$marker" | tee "$diagnostics/attempt-$attempt.txt"
    echo
  fi
  xcrun simctl spawn "$device" log show --last 4m --style compact \
    --predicate 'process == "himotoku" OR process == "com.apple.WebKit.WebContent"' \
    > "$diagnostics/attempt-$attempt.log" 2>&1 || true
  xcrun simctl terminate "$device" "$id" || true
done
echo "::error::iPad launch failed twice"
exit 1
