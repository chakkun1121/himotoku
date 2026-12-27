#!/bin/bash
set -euo pipefail
[[ $GITHUB_REF == refs/heads/dev && $BETA_TAG =~ ^v[0-9]+\.[0-9]+\.[0-9]+-beta\.[1-9][0-9]*$ ]]
cd packages
tag=$BETA_TAG
prefix=himotoku-beta-$tag
case "$PLATFORM" in
  extension) files=("$prefix-iiif-ndl.zip") ;;
  linux) files=("$prefix"-linux-{amd64,arm64}.AppImage) ;;
  android) files=("$prefix-android-arm64-debug.apk") ;;
  ios) files=("$prefix-ios-unsigned.ipa") ;;
  macos) files=("$prefix-macos-universal.zip") ;;
  windows) files=("$prefix"-windows-{x64,arm64}{,-setup}.exe "$prefix-winget.zip") ;;
  *) exit 1 ;;
esac
for file in "${files[@]}"; do test -s "$file"; done
repo="repos/$GITHUB_REPOSITORY"
release="$repo/releases/tags/$tag"
# Serialize only changes to this release. Never upload to a stable or foreign tag.
if ! gh api "$release" > release.json 2>lookup.log; then
  grep -q 'HTTP 404' lookup.log || { cat lookup.log >&2; exit 1; }
  if gh api "$repo/git/ref/tags/$tag" >ref.json 2>/dev/null; then
    test "$(jq -r .object.sha ref.json)" = "$GITHUB_SHA"
  fi
  sha256sum -- "${files[@]}" > SHA256SUMS
  gh release create "$tag" --target "$GITHUB_SHA" --title "${tag/-beta./\~beta.}" \
    --prerelease --latest=false --notes "$(cat notes.md)"$'\n\n'"ベータ版。国立国会図書館の IIIF 用 Chrome 拡張機能は末尾が -iiif-ndl.zip のファイルを展開してください。各 OS の検証が済み次第、順次追加します。APT は himotoku-beta で更新できます。iPhone・iPad は利用者による署名が必要です。" \
    "${files[@]}" SHA256SUMS
  exit 0
fi
jq -e '.prerelease and (.draft | not)' release.json >/dev/null
test "$(gh api "$repo/commits/$tag" --jq .sha)" = "$GITHUB_SHA"
missing=()
for file in "${files[@]}"; do
  if ! jq -e --arg file "$file" '.assets[] | select(.name==$file and .state=="uploaded")' release.json >/dev/null; then
    missing+=("$file")
  fi
done
if (( ${#missing[@]} )); then
  # After an interrupted upload only complete the same build, never mix installers.
  for file in "${files[@]}"; do
    digest=$(jq -r --arg file "$file" '.assets[] | select(.name==$file and .state=="uploaded") | .digest' release.json)
    if [[ -n $digest ]]; then test "$digest" = "sha256:$(sha256sum "$file" | cut -d' ' -f1)"; fi
  done
  gh release upload "$tag" "${missing[@]}" --clobber
  gh api "$release" > release.json
  for file in "${missing[@]}"; do
    digest="sha256:$(sha256sum "$file" | cut -d' ' -f1)"
    jq -e --arg file "$file" --arg digest "$digest" '.assets[] | select(.name==$file and .state=="uploaded" and .digest==$digest)' release.json >/dev/null
  done
fi
jq -er --arg prefix "$prefix-" '
  .assets | sort_by(.name)[] | select(.state=="uploaded" and (.name|startswith($prefix))) |
  if (.digest|test("^sha256:[0-9a-f]{64}$")) and (.name|test("^[a-zA-Z0-9._-]+$"))
  then .digest[7:]+"  "+.name else error("Invalid asset") end
' release.json > SHA256SUMS
gh release upload "$tag" SHA256SUMS --clobber
