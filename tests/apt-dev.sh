#!/bin/bash
# Exercise the package manager without changing system sources or installing packages.
set -euo pipefail
dir=$(realpath "$1")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/lists/partial" "$tmp/sources"
sed 's|releases/latest/download/|releases/download/apt-dev/|' public/himotoku.sources |
  cmp - "$dir/himotoku-dev.sources"
sed "s|^URIs: .*|URIs: file:$dir/|" "$dir/himotoku-dev.sources" >"$tmp/sources/dev.sources"
cd "$tmp"
opts=(-o Dir::Etc::sourceparts="$tmp/sources" -o Dir::Etc::sourcelist=/dev/null
      -o Dir::State::lists="$tmp/lists" -o Dir::Cache="$tmp" -o Acquire::Languages=none)
apt-get "${opts[@]}" update --error-on=any
apt-get "${opts[@]}" download himotoku-dev
cmp himotoku-dev_*_amd64.deb "$dir"/himotoku-dev_*_amd64.deb
