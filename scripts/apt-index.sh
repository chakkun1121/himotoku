#!/bin/sh
set -eu
# Build a local flat APT repository. Publishing is a separate operation.
cd "$(dirname "$0")/.."
repo=artifacts/apt
mkdir -p "$repo"
cp src-tauri/target/release/bundle/deb/*.deb "$repo/"
cd "$repo"
dpkg-scanpackages --multiversion . /dev/null > Packages
gzip -9nc Packages > Packages.gz
{
  printf 'Origin: himotoku\nLabel: himotoku\nDate: %s\nSHA256:\n' "$(LC_ALL=C date -Ru)"
  for name in Packages Packages.gz; do
    printf ' %s %16d %s\n' "$(sha256sum "$name" | cut -d' ' -f1)" "$(wc -c < "$name")" "$name"
  done
} > Release
if [ -n "${APT_SIGNING_KEY:-}" ]; then
  gpg --local-user "$APT_SIGNING_KEY" --batch --yes --clearsign -o InRelease Release
fi
