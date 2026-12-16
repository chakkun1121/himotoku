#!/bin/bash
set -euo pipefail
[[ $GITHUB_REF == refs/heads/dev ]]
previous=$(realpath "$2")
tag=$(cat "$previous/tag")
[[ $(gh api "repos/$GITHUB_REPOSITORY/commits/$BETA_TAG" --jq .sha) == "$GITHUB_SHA" ]]
[[ $(gh api "repos/$GITHUB_REPOSITORY/releases/latest" --jq .tag_name) == "$tag" ]]
cd "$1"
# The stable binaries, release title, tag and Latest flag stay untouched.
gh release upload "$tag" --clobber himotoku-beta_*.deb
metadata=(Packages Packages.gz Release SHA256SUMS SHA256SUMS.asc)
rollback() {
  echo 'Restoring previous APT metadata' >&2
  cd "$previous"
  gh release upload "$tag" --clobber "${metadata[@]}" InRelease
}
trap rollback ERR
gh release upload "$tag" --clobber "${metadata[@]}"
gh release upload "$tag" --clobber InRelease
trap - ERR
