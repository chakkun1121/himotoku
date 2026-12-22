#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
rustup target add aarch64-apple-darwin x86_64-apple-darwin
cargo test --locked --lib --release --target "$(rustc -vV | awk '/^host:/ {print $2}')" --manifest-path src-tauri/Cargo.toml
bun run tauri build --target universal-apple-darwin --bundles app
product=$(node -p 'require("./src-tauri/tauri.conf.json").productName')
app="src-tauri/target/universal-apple-darwin/release/bundle/macos/$product.app"
executable=$(plutil -extract CFBundleExecutable raw -o - "$app/Contents/Info.plist")
bin="$app/Contents/MacOS/$executable"
plutil -insert CFBundleURLTypes -json "[{\"CFBundleURLName\":\"$product\",\"CFBundleURLSchemes\":[\"$product\"]}]" "$app/Contents/Info.plist"
lipo "$bin" -verify_arch arm64 x86_64
plutil -extract CFBundleDocumentTypes json -o - "$app/Contents/Info.plist" | grep -q png
# Development builds have no Developer ID. Sign the combined binary after lipo.
if [[ -z "${APPLE_SIGNING_IDENTITY:-}" ]]; then
  codesign --force --sign - "$app"
fi
codesign --verify --deep --strict "$app"
mkdir -p artifacts
ditto -c -k --keepParent "$app" artifacts/himotoku-macos-universal.zip
