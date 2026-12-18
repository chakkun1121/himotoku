#!/usr/bin/env bash
# Run only on an isolated Linux runner with an Android SDK and KVM.
set -euo pipefail
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
export XDG_DATA_HOME="$(mktemp -d)"
sdkmanager --install 'emulator' 'system-images;android-37.0;google_apis;x86_64'
# Use the same runner locally and in CI, retaining diagnostics on failure.
mkdir -p emulator-results
trap 'cp -R "$XDG_DATA_HOME"/himotoku-dev/results/. emulator-results/ || true' EXIT
apk=$(find artifacts -name '*.apk' -print -quit)
test -s "$apk"
bash tests/android-vm.sh "$apk"
