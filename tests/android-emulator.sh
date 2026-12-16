#!/usr/bin/env bash
# Run only on an isolated Linux runner with an Android SDK and KVM.
set -euo pipefail
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
export ANDROID_AVD_HOME="$(mktemp -d)"
image='system-images;android-35;google_apis;x86_64'
sdkmanager --install 'emulator' "$image"
avdmanager create avd --name himotoku-test --package "$image" --device pixel_6 <<<no
mkdir -p emulator-results
adb start-server
emulator -avd himotoku-test -no-window -no-snapshot -no-audio -no-boot-anim -gpu swiftshader_indirect -accel on >emulator-results/boot.log 2>&1 &
emu=$!
trap 'adb exec-out screencap -p >emulator-results/last.png || true; adb logcat -d -t 1500 >emulator-results/logcat.txt || true; kill "$emu" || true' EXIT
timeout 240 adb wait-for-device
timeout 240 bash -c 'until adb shell getprop sys.boot_completed | grep -q 1; do sleep 2; done'
# Freeform support is read at system-server startup. This AVD is disposable.
adb shell settings put global enable_freeform_support 1
# SettingsProvider persists writes asynchronously.
sleep 5
adb shell sync
adb reboot
timeout 240 adb wait-for-device
timeout 240 bash -c 'until adb shell getprop sys.boot_completed | grep -q 1; do sleep 2; done'
test "$(adb shell settings get global enable_freeform_support | tr -d '\r')" = 1
adb shell input keyevent 82
# Allow the launcher to finish first-boot setup before driving touch input.
sleep 12
# A fresh AVD shows the Android immersive tutorial above the app on first use.
adb shell settings put secure immersive_mode_confirmations confirmed
apk=$(find artifacts -name '*.apk' -print -quit)
adb install -t "$apk"
app=$(apkanalyzer manifest application-id "$apk")
adb shell pm path "$app"
adb shell am start -W -n "$app/.MainActivity"
pid=$(adb shell pidof -s "$app" | tr -d '\r')
adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid"
node tests/android-emulator.mjs
