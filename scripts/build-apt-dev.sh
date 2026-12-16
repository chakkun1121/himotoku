#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(git rev-parse --is-shallow-repository) == false ]] || { echo 'A full dev checkout is required' >&2; exit 1; }
arch=$(dpkg --print-architecture)
case "$arch" in amd64|arm64) ;; *) exit 1 ;; esac
# dev is fast-forward only. The commit count increases independently of stable tags.
version="0.0.$(git rev-list --count HEAD)"
bun run tauri build --bundles deb --config src-tauri/tauri.apt-dev.conf.json --config "{\"version\":\"$version\"}"
file="himotoku-dev_${version}_${arch}.deb"
deb="src-tauri/target/release/bundle/deb/$file"
[[ $(dpkg-deb -f "$deb" Package) == himotoku-dev && $(dpkg-deb -f "$deb" Version) == "$version" ]]
[[ $(dpkg-deb -f "$deb" Architecture) == "$arch" ]]
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
dpkg-deb -x "$deb" "$stage"
test -x "$stage/usr/bin/himotoku-dev"
grep -Fx 'Exec=himotoku-dev %f' "$stage/usr/share/applications/himotoku-dev.desktop"
if find "$stage" ! -type d ! -path '*/himotoku-dev/*' ! -name 'himotoku-dev' ! -name 'himotoku-dev.desktop' ! -name 'himotoku-dev.png' | grep .; then
  echo 'Unexpected files in dev package' >&2
  exit 1
fi
mkdir -p artifacts/apt-dev
cp "$deb" "artifacts/apt-dev/$file"
