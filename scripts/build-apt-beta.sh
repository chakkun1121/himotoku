#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
arch=$(dpkg --print-architecture)
case "$arch" in amd64|arm64) ;; *) exit 1 ;; esac
semver=${1#v}
[[ $semver =~ ^[0-9]+\.[0-9]+\.[0-9]+-beta\.[1-9][0-9]*$ ]]
version=${semver/-beta./\~beta.}
bun run tauri build --bundles deb,appimage --config src-tauri/tauri.apt-beta.conf.json
file="himotoku-beta_${semver}_${arch}.deb"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
dpkg-deb -R "src-tauri/target/release/bundle/deb/$file" "$stage"
sed -i "s/^Version: .*/Version: $version/" "$stage/DEBIAN/control"
mkdir -p artifacts
deb="artifacts/$file"
dpkg-deb --root-owner-group --build "$stage" "$deb"
[[ $(dpkg-deb -f "$deb" Package) == himotoku-beta && $(dpkg-deb -f "$deb" Version) == "$version" ]]
[[ $(dpkg-deb -f "$deb" Architecture) == "$arch" ]]
test -x "$stage/usr/bin/himotoku-beta"
grep -Fx 'Exec=himotoku-beta %u' "$stage/usr/share/applications/himotoku-beta.desktop"
if find "$stage" -path "$stage/DEBIAN" -prune -o ! -type d ! -path '*/himotoku-beta/*' ! -name 'himotoku-beta' ! -name 'himotoku-beta.desktop' ! -name 'himotoku-beta.png' -print | grep .; then
  echo 'Unexpected files in beta package' >&2
  exit 1
fi
