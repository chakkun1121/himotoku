#!/bin/bash
# Add the other channel from the signed manifest of the current Latest release.
set -euo pipefail
channel=$1
dir=$(realpath "$2")
previous=$3
mkdir "$previous"
sed -n '/^Signed-By:/,$ { /^ / { s/^ //; s/^\.$//; p; } }' public/himotoku.sources |
  gpg --dearmor > "$previous/public.gpg"
cd "$previous"
tag=$(gh api "repos/$GITHUB_REPOSITORY/releases/latest" --jq .tag_name)
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
echo "$tag" > tag
gh release download "$tag" -p SHA256SUMS -p SHA256SUMS.asc
gpgv --keyring "$PWD/public.gpg" SHA256SUMS.asc SHA256SUMS
fetch() {
  gh release download "$tag" -p "$1"
  awk -v name="$1" '$2 == name' SHA256SUMS | sha256sum -c -
}
mapfile -t versions < <(awk '$2 ~ /^himotoku-dev_.*_amd64.deb$/ {split($2,a,"_");print a[2]}' SHA256SUMS)
(( ${#versions[@]} <= 1 ))
# The asset name uses SemVer. Debian control uses ~ for pre-releases.
if (( ${#versions[@]} )); then
  [[ ${versions[0]} =~ ^[0-9]+\.[0-9]+\.[0-9]+(-dev\.[1-9][0-9]*)?$ ]]
  previous_dev=${versions[0]/-dev./~dev.}
fi
case "$channel" in
  stable)
    # A stable release retains the last dev snapshot, even on a patch release.
    if [[ ${#versions[@]} == 0 ]]; then
      ! grep -q '  himotoku-dev_' SHA256SUMS || exit 1
      exit 0
    fi
    name=himotoku-dev
    version=$previous_dev
    ;;
  dev)
    name=himotoku
    version=${tag#v}
    if [[ ${#versions[@]} != 0 ]]; then
      dpkg --compare-versions "$(dpkg-deb -f "$dir"/himotoku-dev_*_amd64.deb Version)" gt "$previous_dev"
    fi
    # Keep the verified old index for rollback. Preserve non-APT checksums.
    for f in Packages Packages.gz Release InRelease himotoku.sources; do fetch "$f"; done
    cmp himotoku.sources "$dir/himotoku.sources"
    cp SHA256SUMS "$dir/"
    ;;
  *) exit 1 ;;
esac
semver=${version/\~/-}
for arch in amd64 arm64; do
  file="${name}_${semver}_${arch}.deb"
  fetch "$file"
  test "$(dpkg-deb -f "$file" Package)" = "$name"
  test "$(dpkg-deb -f "$file" Architecture)" = "$arch"
  test "$(dpkg-deb -f "$file" Version)" = "$version"
  cp "$file" "$dir/"
done
