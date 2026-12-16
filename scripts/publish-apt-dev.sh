#!/bin/bash
set -euo pipefail
[[ $GITHUB_REF == refs/heads/dev ]]
[[ $(gh api "repos/$GITHUB_REPOSITORY/commits/dev" --jq .sha) == "$GITHUB_SHA" ]] || {
  echo 'dev advanced. Refusing to publish an outdated snapshot.' >&2
  exit 1
}
cd "$1"
tag=apt-dev
notes="Development APT packages from dev commit $GITHUB_SHA"
if gh release view "$tag" >/dev/null 2>&1; then
  [[ $(gh release view "$tag" --json isPrerelease --jq .isPrerelease) == true ]]
  # Never change latest. Publish the signed entry point after all payloads.
  gh release upload "$tag" --clobber *.deb himotoku-dev.sources
  gh release upload "$tag" --clobber Packages Packages.gz Release
  gh release upload "$tag" --clobber InRelease
  gh release edit "$tag" --notes "$notes" --latest=false
else
  gh release create "$tag" --target "$GITHUB_SHA" --prerelease --latest=false \
    --title "$tag" --notes "$notes" *.deb himotoku-dev.sources Packages Packages.gz Release InRelease
fi
