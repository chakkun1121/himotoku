#!/usr/bin/env bash
# Re-sign only the APK selected for distribution. Never cache signing material.
set -euo pipefail
umask 077
[[ $# == 1 ]]
apk=$1
test -s "$apk"
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
bundle=${ANDROID_SIGNING_BUNDLE:?Missing Android signing key}
unset ANDROID_SIGNING_BUNDLE
printf '%s\n' "${bundle%%$'\n'*}" >"$tmp/password"
printf '%s' "${bundle#*$'\n'}" | base64 --decode >"$tmp/distribution.p12"
unset bundle
"$tools/apksigner" sign --ks "$tmp/distribution.p12" --ks-key-alias himotoku \
  --ks-pass "file:$tmp/password" --v4-signing-enabled false --out "$tmp/signed.apk" "$apk"
"$tools/apksigner" verify --verbose --print-certs "$tmp/signed.apk" >"$tmp/result"
# Refuse any other certificate, including a newly generated CI debug key.
expected=d2b46d8281917102ef7ac48302e134747617eda2ee39854a43bf45cb65d42313
actual=$(awk '/certificate SHA-256 digest:/ {print $NF}' "$tmp/result" | sort -u)
if [[ $actual != "$expected" ]]; then
  echo "Unexpected Android signing certificate" >&2
  exit 1
fi
echo "Android signing certificate verified: $actual"
"$tools/aapt" dump badging "$tmp/signed.apk" >"$tmp/package"
head -1 "$tmp/package"
if [[ -n ${GITHUB_RUN_NUMBER:-} ]]; then
  grep -Fq "versionCode='$((1000000 + GITHUB_RUN_NUMBER))'" "$tmp/package"
fi
mv "$tmp/signed.apk" "$apk"
