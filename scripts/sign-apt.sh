#!/bin/bash
# Never put secret values or raw import errors in public job annotations.
set -euo pipefail
fail() { echo "::error::$1" >&2; exit 1; }
[[ -n "${APT_SIGNING_KEY:-}" ]] || fail 'APT_SIGNING_KEY repository secret is unavailable'
export GNUPGHOME
GNUPGHOME=$(mktemp -d)
trap 'rm -rf "$GNUPGHOME"' EXIT
key=EFCEF87FCA60055ADD66EF2772CDF154C2AEA947
printf '%s\n' "$APT_SIGNING_KEY" | tr -d '\r' | gpg --batch --no-tty --import 2>/dev/null ||
  fail 'Cannot import APT_SIGNING_KEY. Check the complete ASCII armored export.'
unset APT_SIGNING_KEY
gpg --batch --list-secret-keys "$key" >/dev/null 2>&1 ||
  fail 'The expected APT signing key was not imported'
sed -n '/^Signed-By:/,$ { /^ / { s/^ //; s/^\.$//; p; } }' public/himotoku.sources |
  gpg --dearmor > "$GNUPGHOME/public.gpg" || fail 'Invalid embedded APT public key'
if [[ "$1" == --check ]]; then
  cd "$GNUPGHOME"
  printf 'Signature check\n' >Release
else
  dir=$(realpath "$1")
  sh scripts/apt-index.sh "$dir" || fail 'Failed to create APT package index'
  cd "$dir"
fi
gpg --local-user "$key" --batch --yes --no-tty --pinentry-mode loopback --passphrase '' --clearsign -o InRelease Release ||
  fail 'Could not sign the APT Release file'
gpgv --keyring "$GNUPGHOME/public.gpg" InRelease || fail 'APT signature verification failed'

if [[ "${2:-}" == --refresh ]]; then
  # merge-apt.sh authenticated the old checksums. Keep all unrelated assets unchanged.
  awk '$2 !~ /^himotoku-(dev|beta)_/ && $2 !~ /^(InRelease|Packages|Packages.gz|Release)$/' SHA256SUMS > SHA256SUMS.new
  sha256sum -- himotoku-beta_*.deb InRelease Packages Packages.gz Release >> SHA256SUMS.new
  mv SHA256SUMS.new SHA256SUMS
elif [[ "$1" != --check && -f install.sh ]]; then
  sha256sum -- *.deb himotoku-iiif-ndl.zip himotoku-winget.zip himotoku-macos-universal.zip *.exe *.apk *.ipa *.AppImage install.sh himotoku.sources himotoku.png InRelease Packages Packages.gz Release > SHA256SUMS
else
  exit 0
fi

gpg --local-user "$key" --batch --yes --no-tty --pinentry-mode loopback --passphrase '' \
    --armor --detach-sign -o SHA256SUMS.asc SHA256SUMS
gpgv --keyring "$GNUPGHOME/public.gpg" SHA256SUMS.asc SHA256SUMS
