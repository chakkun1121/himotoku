#!/bin/bash
# Exercise the package manager without changing system sources or installing packages.
set -euo pipefail
dir=$(realpath "$1")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/lists/partial" "$tmp/sources"
cmp public/himotoku.sources "$dir/himotoku.sources"
sed "s|^URIs: .*|URIs: file:$dir/|" "$dir/himotoku.sources" >"$tmp/sources/himotoku.sources"
cd "$tmp"
opts=(-o Dir::Etc::sourceparts="$tmp/sources" -o Dir::Etc::sourcelist=/dev/null
      -o Dir::State::lists="$tmp/lists" -o Dir::Cache="$tmp" -o Acquire::Languages=none)
apt-get "${opts[@]}" update --error-on=any
for name in himotoku himotoku-dev; do
  for arch in amd64 arm64; do
    apt-get "${opts[@]}" -o APT::Architecture="$arch" download "$name:$arch"
    cmp "${name}_"*"_${arch}.deb" "$dir/${name}_"*"_${arch}.deb"
    if [[ $name == himotoku-dev ]]; then
      version=$(dpkg-deb -f "${name}_"*"_${arch}.deb" Version)
      if [[ $version == *~dev.* ]]; then
        [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+~dev\.[1-9][0-9]*$ ]]
        dpkg --compare-versions "$version" gt 0.0.67
        dpkg --compare-versions "$version" lt "${version%~dev.*}"
      fi
    fi
  done
done
