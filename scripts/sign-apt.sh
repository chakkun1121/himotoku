#!/bin/bash
# Sign exactly the package being released, using an isolated, temporary keyring.
set -euo pipefail
: "${APT_SIGNING_KEY:?Set the APT_SIGNING_KEY repository secret}"
export GNUPGHOME
GNUPGHOME=$(mktemp -d)
trap 'rm -rf "$GNUPGHOME"' EXIT
printf '%s\n' "$APT_SIGNING_KEY" | gpg --batch --import
unset APT_SIGNING_KEY
key=EFCEF87FCA60055ADD66EF2772CDF154C2AEA947
sed -n '/^Signed-By:/,$ { /^ / { s/^ //; s/^\.$//; p; } }' public/himotoku.sources | gpg --dearmor > "$GNUPGHOME/public.gpg"
dir=$(realpath "$1")
sh scripts/apt-index.sh "$dir"
cd "$dir"
gpg --local-user "$key" --batch --yes --clearsign -o InRelease Release
gpgv --keyring "$GNUPGHOME/public.gpg" InRelease
