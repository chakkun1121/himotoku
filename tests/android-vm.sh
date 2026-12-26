#!/usr/bin/env bash
# Linux/KVM only. Use a dedicated emulator and retain its data on disk.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
: "${ANDROID_HOME:?Load the Android SDK environment first}"
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
store="${XDG_DATA_HOME:-$HOME/.local/share}/himotoku-dev"
export ANDROID_AVD_HOME="$store/avd" ANDROID_SERIAL=emulator-5576
name=himotoku-api37
device=pixel_6
image='system-images;android-37.0;google_apis;x86_64'
export HIMOTOKU_FORM=phone
if [[ ${1:-} == --googlebook ]]; then
  shift
  name=himotoku-googlebook
  device=desktop_api37
  image='system-images;android-37.0;android-desktop;x86_64'
  export HIMOTOKU_FORM=desktop
fi
mkdir -p "$ANDROID_AVD_HOME" "$store/results"
exec 9>"$store/android-test.lock"
flock -n 9 || { echo 'Android VM test already running' >&2; exit 1; }
if (( $# == 0 )); then
  # Finish compiling before starting the emulator on low-memory machines.
  export CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-2}
  sh scripts/android.sh x86_64
  apk=$(find src-tauri/gen/android/app/build/outputs/apk "(" -name '*x86_64*debug.apk' -o -name '*universal*debug.apk' ")" -print -quit)
else
  apk=$1
fi
test -s "$apk"
apk=$(realpath "$apk")
app=$(apkanalyzer manifest application-id "$apk")
case "$app" in
  com.chakkun1121.himotoku|com.chakkun1121.himotokubeta) ;;
  *) echo "Unexpected application $app" >&2; exit 1 ;;
esac
work=$(mktemp -d "$store/results/$(date +%Y%m%d-%H%M%S)-XXXX")
cd "$work"
echo "Android VM results: $work"
mkdir emulator-results
if [[ ! -f "$ANDROID_AVD_HOME/$name.ini" ]]; then
  avdmanager create avd -n "$name" -k "$image" --device "$device" <<<no
  sed -i 's/^disk.dataPartition.size=.*/disk.dataPartition.size=8G/;s/^hw.cpu.ncore=.*/hw.cpu.ncore=3/;s/^sdcard.size=.*/sdcard.size=256M/' "$ANDROID_AVD_HOME/$name.avd/config.ini"
fi
if [[ $HIMOTOKU_FORM == desktop ]]; then
  # Preserve the desktop aspect ratio and keep the renderer within the VM budget.
  sed -i 's/^hw.keyboard=.*/hw.keyboard=yes/;s/^hw.lcd.width=.*/hw.lcd.width=1920/;s/^hw.lcd.height=.*/hw.lcd.height=1200/;s/^hw.cpu.ncore=.*/hw.cpu.ncore=3/' "$ANDROID_AVD_HOME/$name.avd/config.ini"
fi
if adb devices 9>&- | grep -q "^$ANDROID_SERIAL[[:space:]]"; then
  echo "Emulator port 5576 already occupied" >&2
  exit 1
fi
emulator -avd "$name" -no-window -no-snapshot -no-audio -no-boot-anim -gpu swiftshader_indirect -accel on -port 5576 -no-metrics -memory 2560 >boot.log 2>&1 &
emu=$!
cleanup() {
  set +e
  if kill -0 "$emu" 2>/dev/null; then
    timeout 10 adb exec-out screencap -p >emulator-results/last.png
    timeout 12 adb logcat -d -t 1500 >logcat.txt
    timeout 10 adb emu kill >/dev/null 2>&1 || kill "$emu"
  fi
  wait "$emu"
}
trap cleanup EXIT
boot() {
  timeout 300 adb wait-for-device
  timeout 360 bash -c 'until adb shell getprop sys.boot_completed | grep -q 1; do sleep 3; done'
}
boot
test "$(adb emu avd name | head -1 | tr -d '\r')" = "$name"
sdk=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
echo "$name API $sdk"
test "$sdk" = 37
if [[ $HIMOTOKU_FORM == phone && $(adb shell settings get global enable_freeform_support | tr -d '\r') != 1 ]]; then
  adb shell settings put global enable_freeform_support 1
  sleep 5
  adb shell sync
  adb reboot
  sleep 4
  boot
fi
# The launcher and System UI start asynchronously even after sys.boot_completed.
adb shell input keyevent 82
sleep 60
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell wm size reset
if [[ $HIMOTOKU_FORM == phone ]]; then
  adb shell wm fixed-to-user-rotation default
  adb shell wm user-rotation free
fi
adb install -t -r "$apk"
adb shell am force-stop "$app"
adb shell am start -W -n "$app/.MainActivity"
pid=$(adb shell pidof -s "$app" | tr -d '\r')
export HIMOTOKU_TEST_APP="$app"
HIMOTOKU_TEST_PORT=$(adb forward tcp:0 "localabstract:webview_devtools_remote_$pid" | tr -d '\r')
export HIMOTOKU_TEST_PORT
node "$root/tests/android-emulator.mjs" 2>&1 | tee test.log
