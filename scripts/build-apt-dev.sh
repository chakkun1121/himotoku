#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
arch=$(dpkg --print-architecture)
case "$arch" in amd64|arm64) ;; *) exit 1 ;; esac
version=$(node scripts/dev-version.mjs)
# Tauri requires SemVer. Restore the Debian pre-release separator in control.
semver=${version/\~/-}
HIMOTOKU_DEV_VERSION="$version" bun run tauri build --bundles deb --config src-tauri/tauri.apt-dev.conf.json --config "{\"version\":\"$semver\"}"
file="himotoku-dev_${semver}_${arch}.deb"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
dpkg-deb -R "src-tauri/target/release/bundle/deb/$file" "$stage"
sed -i "s/^Version: .*/Version: $version/" "$stage/DEBIAN/control"
mkdir -p artifacts/apt-dev
deb="artifacts/apt-dev/$file"
dpkg-deb --root-owner-group --build "$stage" "$deb"
[[ $(dpkg-deb -f "$deb" Package) == himotoku-dev && $(dpkg-deb -f "$deb" Version) == "$version" ]]
[[ $(dpkg-deb -f "$deb" Architecture) == "$arch" ]]
test -x "$stage/usr/bin/himotoku-dev"
grep -Fx 'Exec=himotoku-dev %f' "$stage/usr/share/applications/himotoku-dev.desktop"
if find "$stage" -path "$stage/DEBIAN" -prune -o ! -type d ! -path '*/himotoku-dev/*' ! -name 'himotoku-dev' ! -name 'himotoku-dev.desktop' ! -name 'himotoku-dev.png' -print | grep .; then
  echo 'Unexpected files in dev package' >&2
  exit 1
fi
