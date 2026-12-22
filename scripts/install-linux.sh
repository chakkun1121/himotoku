#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
apps="$data/applications"
bin="$HOME/.local/bin"
desktop="$apps/com.chakkun1121.himotoku.desktop"

case "${1:-}" in
  "") bun run tauri build --no-bundle ;;
  --from-release) test -x src-tauri/target/release/himotoku ;;
  *) echo "Usage: $0 [--from-release]" >&2; exit 2 ;;
esac
mkdir -p "$apps" "$bin" "$data/icons/hicolor/128x128/apps"
temp=$(mktemp "$bin/.himotoku.XXXXXX")
trap 'rm -f "$temp"' EXIT
install -s -m755 src-tauri/target/release/himotoku "$temp"
mv -f "$temp" "$bin/himotoku"
install -m644 src-tauri/icons/128x128.png "$data/icons/hicolor/128x128/apps/himotoku.png"
sed "s|^Exec=.*|Exec=\"$bin/himotoku\" %u|" src-tauri/himotoku.desktop > "$desktop"
desktop-file-validate "$desktop"
update-desktop-database "$apps"
sh scripts/ensure-path.sh
