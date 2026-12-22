#!/bin/sh
# Standalone installer for the latest signed Linux AppImage.
set -eu
case "${1:-}" in
  '') mode=auto ;;
  --user) mode=user ;;
  *) echo 'Usage: sh install.sh [--user]' >&2; exit 2 ;;
esac
case "$(uname -s)/$(uname -m)" in
  Linux/x86_64|Linux/amd64) arch=amd64 ;;
  Linux/aarch64|Linux/arm64) arch=arm64 ;;
  *) echo 'Linux x86_64 または ARM64 が必要です。' >&2; exit 1 ;;
esac
for cmd in curl sha256sum gpg gpgv; do
  command -v "$cmd" >/dev/null || { echo "$cmd が必要です。" >&2; exit 1; }
done
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
work=$(cd "$work" && pwd)
base=https://github.com/chakkun1121/himotoku/releases/latest/download
asset="himotoku-$arch.AppImage"
fetch() {
  curl --proto '=https' --proto-redir '=https' --retry 3 -fsSL "$base/$1" -o "$work/$1"
}
echo "ひもとく Linux $arch を取得しています。"
fetch himotoku.sources
fetch SHA256SUMS
fetch SHA256SUMS.asc
# Pin the signing key separately from the downloaded checksums.
(
  cd "$work"
  export GNUPGHOME="$work"
  sed -n '/^Signed-By:/,$ { /^ / { s/^ //; s/^\.$//; p; } }' himotoku.sources | gpg --batch --dearmor >public.gpg
  echo 'bc24db8c639eb6da8d53a3370c01e7cdec6610068470ece2af4425e268711008  public.gpg' | sha256sum -c -
  gpgv --keyring "$work/public.gpg" SHA256SUMS.asc SHA256SUMS
  for file in "$asset" himotoku.png; do
    fetch "$file"
    awk -v file="$file" '$2==file { print $1 "  " file }' SHA256SUMS | sha256sum -c -
  done
)
# The launcher also works where a FUSE mount is unavailable.
cat > "$work/launcher" <<'LAUNCHER'
#!/bin/sh
set -eu
dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ ! -r /dev/fuse ] || [ ! -w /dev/fuse ] || grep -Eq '^NoNewPrivs:[[:space:]]+1' /proc/self/status 2>/dev/null; then
  export APPIMAGE_EXTRACT_AND_RUN=1
fi
exec "$dir/../lib/himotoku/himotoku.AppImage" "$@"
LAUNCHER

write_install() {
  prefix=$1
  data=$2
  # Quote Desktop Entry field codes, shell-reserved characters and backslashes.
  exe=$(printf '%s' "$prefix/bin/himotoku" | sed 's/[\\"$`]/\\&/g;s/\\/\\\\/g;s/%/%%/g')
  cat > "$work/himotoku.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=ひもとく (himotoku)
Exec="$exe" %u
Icon=himotoku
Terminal=false
Categories=Graphics;Viewer;
MimeType=image/jpeg;image/png;image/webp;image/gif;image/tiff;image/jxl;image/jp2;image/j2c;image/x-jp2-codestream;image/bmp;x-scheme-handler/himotoku;
StartupWMClass=Himotoku
DESKTOP
  dest="$prefix/lib/himotoku"
  $elevate install -d -m755 "$dest" "$prefix/bin" "$data/applications" "$data/icons/hicolor/128x128/apps" || return 1
  # Do not truncate the mounted image of a running instance.
  stage=$($elevate mktemp "$dest/.install.XXXXXXXX") || return 1
  $elevate install -m755 "$work/$asset" "$stage" || return 1
  $elevate mv -f "$stage" "$dest/himotoku.AppImage" || return 1
  $elevate install -m755 "$work/launcher" "$prefix/bin/himotoku" || return 1
  $elevate install -m644 "$work/himotoku.png" "$data/icons/hicolor/128x128/apps/himotoku.png" || return 1
  $elevate install -m644 "$work/himotoku.desktop" "$data/applications/com.chakkun1121.himotoku.desktop" || return 1
  if command -v update-desktop-database >/dev/null; then
    $elevate update-desktop-database "$data/applications" || :
  fi
  echo "$prefix/bin/himotoku にインストールしました。"
}
elevate=
if [ "$mode" = auto ]; then
  if [ "$(id -u)" = 0 ]; then
    write_install /usr/local /usr/local/share
    exit 0
  fi
  if command -v sudo >/dev/null && sudo -v; then
    elevate=sudo
    if write_install /usr/local /usr/local/share; then exit 0; fi
    elevate=
  fi
  echo 'システムにインストールできないため、ユーザー環境に入れます。'
fi
write_install "$HOME/.local" "${XDG_DATA_HOME:-$HOME/.local/share}"
case ":${PATH:-}:" in
  *:"$HOME/.local/bin":*) exit 0 ;;
esac

case "${SHELL:-}" in
  */fish)
    fish -c 'fish_add_path "$HOME/.local/bin"'
    exit 0 ;;
  */zsh) profile="${ZDOTDIR:-$HOME}/.zshrc" ;;
  */bash) profile="$HOME/.bashrc" ;;
  *) profile="$HOME/.profile" ;;
esac

if ! grep -Fqx '# himotoku: user commands' "$profile" 2>/dev/null; then
  cat >> "$profile" <<'PROFILE'

# himotoku: user commands
case ":$PATH:" in
  *:"$HOME/.local/bin":*) ;;
  *) export PATH="$HOME/.local/bin:$PATH" ;;
esac
PROFILE
fi
echo "次に端末を開くと himotoku が使えます。"
