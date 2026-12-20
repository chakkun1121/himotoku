#!/usr/bin/env bash
set -euo pipefail
[[ ${VERSION:-} =~ ^[0-9]+\.[0-9]+\.[0-9]+(-beta\.[1-9][0-9]*)?$ ]] || { echo 'Expected a stable or beta version without v' >&2; exit 1; }
id=chakkun1121.himotoku
repo=chakkun1121/himotoku
upstream=microsoft/winget-pkgs
fork=chakkun1121/winget-pkgs
branch=himotoku-$VERSION
base=manifests/c/chakkun1121/himotoku
prefix=himotoku
if [[ $VERSION == *-beta.* ]]; then
  id+=.Beta
  base+=/Beta
  prefix=himotoku-beta-v$VERSION
fi
dir=$base/$VERSION
work="${RUNNER_TEMP:?}/winget-submit"
catalog=$work/catalog

prepare() {
  local tag=v$VERSION latest
  if [[ $VERSION == *-beta.* ]]; then
    [[ $(gh release view "$tag" -R "$repo" --json isPrerelease,isDraft --jq '.isPrerelease and (.isDraft | not)') == true ]]
  else
    latest=$(gh api "repos/$repo/releases/latest" --jq .tag_name)
    if [[ $latest != "$tag" ]]; then
      echo "Skipping $tag because it is no longer the latest stable release"
      return
    fi
  fi
  mkdir -p "$work"
  gh release download "$tag" -R "$repo" -D "$work" -p "$prefix-winget.zip" -p "$prefix-windows-*-setup.exe"
  cd "$work"
  for suffix in '' .installer .locale.ja-JP; do
    file="$id$suffix.yaml"
    unzip -p "$prefix-winget.zip" "$file" > "$file"
    grep -Fxq "PackageIdentifier: $id" "$file"
    grep -Fxq "PackageVersion: $VERSION" "$file"
  done
  manifest=$id.installer.yaml
  grep -Fxq 'InstallerType: nullsoft' "$manifest"
  [[ $(grep -c 'InstallerUrl:' "$manifest") == 2 ]]
  for arch in x64 arm64; do
    installer="$prefix-windows-$arch-setup.exe"
    digest=$(sha256sum "$installer" | cut -d' ' -f1)
    entry=$(grep -A2 -Fx "  - Architecture: $arch" "$manifest")
    grep -Fxq "    InstallerUrl: https://github.com/$repo/releases/download/$tag/$installer" <<< "$entry"
    grep -Fxq "    InstallerSha256: ${digest^^}" <<< "$entry"
  done

  # Keep the SHA-1 catalog independent from the application's SHA-256 checkout.
  git clone --quiet --filter=blob:none --no-checkout --depth=1 --branch master "https://github.com/$upstream.git" "$catalog"
  cd "$catalog"
  if git cat-file -e "HEAD:$dir" 2>/dev/null; then
    echo "Already published: $dir"
    return
  fi
  if git ls-tree --name-only HEAD "$base/" | grep -E "^$base/[0-9]" >/dev/null; then
    title="Update: $id to $VERSION"
  else
    title="New package: $id version $VERSION"
  fi
  export GIT_NO_LAZY_FETCH=1
  git read-tree HEAD
  for file in "$work"/"$id"*.yaml; do
    git update-index --add --cacheinfo "100644,$(git hash-object -w "$file"),$dir/${file##*/}"
  done
  # Commit just the index. A normal commit would inspect the unpopulated worktree
  # and may lazily download every manifest for rename detection.
  local commit
  commit=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit-tree "$(git write-tree --missing-ok)" -p HEAD -m "$title")
  git update-ref HEAD "$commit"
  echo ready=true >> "$GITHUB_OUTPUT"
}

push_branch() {
  cd "$catalog"
  : "${WINGET_DEPLOY_KEY:?Missing WINGET_DEPLOY_KEY}"
  umask 077
  trap 'unlink "$work/key"' EXIT
  printf '%s\n' "$WINGET_DEPLOY_KEY" > "$work/key"
  unset WINGET_DEPLOY_KEY
  echo 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' > "$work/known_hosts"
  export GIT_SSH_COMMAND="ssh -i $work/key -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=$work/known_hosts -o StrictHostKeyChecking=yes"
  local remote=git@github.com:$fork.git
  if [[ -n $(git ls-remote "$remote" "refs/heads/$branch") ]]; then
    git fetch --depth=2 --filter=blob:none "$remote" "refs/heads/$branch"
    git diff --quiet FETCH_HEAD HEAD -- "$dir" &&
      git diff --quiet FETCH_HEAD^ FETCH_HEAD -- . ":(exclude)$dir" ||
      { echo 'Existing submission differs. Inspect the fork before retrying.' >&2; exit 1; }
    return
  fi
  GIT_NO_LAZY_FETCH=1 git -c push.negotiate=true push "$remote" "HEAD:refs/heads/$branch"
}

submit() {
  cd "$catalog"
  : "${GH_TOKEN:?Missing WINGET_PR_TOKEN}"
  local existing
  existing=$(gh api --method GET "repos/$upstream/pulls" -f state=all -f head="chakkun1121:$branch" -f base=master --jq '.[].html_url')
  if [[ -n $existing ]]; then
    echo "Already submitted: $existing"
    return
  fi
  gh api --method POST "repos/$upstream/pulls" -f head="chakkun1121:$branch" -f base=master \
    -f title="$(git log -1 --format=%s)" \
    -f body="Submit $id $VERSION for Windows x64 and ARM64. The release workflow validated the manifest with WinGet and checked both NSIS installer hashes. Release: https://github.com/$repo/releases/tag/v$VERSION" \
    --jq .html_url
}

case ${1:-} in
  prepare) prepare ;;
  push) push_branch ;;
  submit) submit ;;
  *) exit 2 ;;
esac
