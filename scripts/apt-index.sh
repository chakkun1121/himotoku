#!/bin/sh
set -eu
# Build a local flat APT repository. Publishing is a separate operation.
cd "$(dirname "$0")/.."
repo=${1:-artifacts/apt}
mkdir -p "$repo"
if [ "$#" -eq 0 ]; then cp src-tauri/target/release/bundle/deb/himotoku_*.deb "$repo/"; fi
cd "$repo"
dpkg-scanpackages --multiversion . /dev/null > Packages
gzip -9nc Packages > Packages.gz
{
  printf 'Origin: himotoku\nLabel: himotoku\nDate: %s\nSHA256:\n' "$(LC_ALL=C date -Ru)"
  for name in Packages Packages.gz; do
    printf ' %s %16d %s\n' "$(sha256sum "$name" | cut -d' ' -f1)" "$(wc -c < "$name")" "$name"
  done
} > Release
