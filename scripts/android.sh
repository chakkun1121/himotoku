#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${JAVA_HOME:?Set JAVA_HOME to a JDK}"
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
: "${NDK_HOME:?Set NDK_HOME to the installed NDK}"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
rustup target add aarch64-linux-android
if [ ! -f src-tauri/gen/android/gradlew ]; then
  bun run tauri android init --ci --skip-targets-install
fi
# Android init ships template launchers. Replace both adaptive and legacy icons.
icons=$(mktemp -d)
trap 'rm -rf "$icons"' EXIT
bun run tauri icon scripts/icons.json --output "$icons"
res=src-tauri/gen/android/app/src/main/res
cp -R "$icons/android/." "$res/"
cat > "$res/mipmap-anydpi-v26/ic_launcher.xml" <<'EOF'
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/ic_launcher_background" />
  <foreground>
    <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="15%" />
  </foreground>
</adaptive-icon>
EOF
cp "$res/mipmap-anydpi-v26/ic_launcher.xml" "$res/mipmap-anydpi-v26/ic_launcher_round.xml"
bun run tauri android build --apk --target aarch64 --debug --ci
mkdir -p artifacts
find src-tauri/gen/android/app/build/outputs/apk -name '*.apk' -exec cp '{}' artifacts/ \;
