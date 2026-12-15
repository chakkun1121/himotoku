#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
apps="$data/applications"
bin="$HOME/.local/bin"
desktop="$apps/com.chakkun1121.himotoku.desktop"

bun run tauri build --debug --no-bundle
mkdir -p "$apps" "$bin" "$data/icons/hicolor/128x128/apps"
install -s -m755 src-tauri/target/debug/himotoku "$bin/himotoku"
install -m644 src-tauri/icons/128x128.png "$data/icons/hicolor/128x128/apps/himotoku.png"
cat > "$desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=ひもとく (himotoku)
Comment=絵巻物ビューワー
Exec="$bin/himotoku" %f
Icon=himotoku
Terminal=false
Categories=Graphics;Viewer;
MimeType=image/jpeg;image/png;image/webp;image/gif;image/tiff;
StartupWMClass=Himotoku
DESKTOP
desktop-file-validate "$desktop"
update-desktop-database "$apps"
sh scripts/ensure-path.sh
