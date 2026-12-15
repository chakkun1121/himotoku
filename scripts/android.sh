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
python3 packages/file-launch/android.py
bun run tauri android build --apk --target aarch64 --debug --ci
mkdir -p artifacts
find src-tauri/gen/android/app/build/outputs/apk -name '*.apk' -exec cp '{}' artifacts/ \;
