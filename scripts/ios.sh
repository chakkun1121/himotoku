#!/bin/bash
set -euo pipefail
# Run on a macOS runner with Xcode. Use the same viewer and file adapter as the PWA.
bun run build
version=$(node -p "require('./public/version.json').version")
id=$(node -p "require('./src-tauri/tauri.conf.json').identifier")
name=himotoku
output=himotoku-ios-unsigned.ipa
if [[ $version == *-beta.* ]]; then
  name=himotoku-beta
  output=himotoku-beta-v$version-ios-unsigned.ipa
fi
mkdir -p artifacts
work=$(mktemp -d)
app=$work/Payload/himotoku.app
mkdir -p "$app"
cp -R dist "$app/www"
for size in 120 152 167 180; do
  sips -z "$size" "$size" public/himotoku-192.png --out "$app/Icon$size.png" >/dev/null
done
python3 - "$app" "$name" "$id" "${version%%-*}" "${GITHUB_RUN_NUMBER:-1}" <<'PY'
import plistlib,sys
_,app,name,identity,version,number=sys.argv
with open(app+'/Info.plist','wb') as f:
    plistlib.dump(dict(CFBundleIdentifier=identity, CFBundleName=name, CFBundleDisplayName=name,
        CFBundleURLTypes=[dict(CFBundleURLName=identity,CFBundleURLSchemes=[name])],
        CFBundleExecutable='himotoku',CFBundlePackageType='APPL',CFBundleInfoDictionaryVersion='6.0',
        CFBundleDevelopmentRegion='ja',CFBundleShortVersionString=version,CFBundleVersion=number,
        CFBundleSupportedPlatforms=[], LSRequiresIPhoneOS=True, MinimumOSVersion='16.0',UIDeviceFamily=[1,2],
        CFBundleIconFiles=['Icon120','Icon152','Icon167','Icon180'],UILaunchScreen={},
        UISupportedInterfaceOrientations=['UIInterfaceOrientation'+x for x in
            ('LandscapeRight','LandscapeLeft','Portrait','PortraitUpsideDown')]),f)
PY
build() {
  xcrun --sdk "$1" swiftc -parse-as-library -swift-version 5 -O -target "$2" -sdk "$(xcrun --sdk "$1" --show-sdk-path)" \
    ios/App.swift -o "$app/himotoku"
  plutil -replace CFBundleSupportedPlatforms -json "[\"$3\"]" "$app/Info.plist"
}
build iphoneos arm64-apple-ios16.0 iPhoneOS
if codesign -dv "$app/himotoku" 2>/dev/null; then codesign --remove-signature "$app/himotoku"; fi
xcrun lipo "$app/himotoku" -verify_arch arm64
dest="$PWD/artifacts/$output"
(cd "$work" && zip -qr "$dest" Payload)
unzip -tq "$dest"

build iphonesimulator "$(uname -m)-apple-ios16.0-simulator" iPhoneSimulator
codesign --force --sign - "$app"
device=$(xcrun simctl list devices available -j | python3 -c '
import sys,json
devices=json.load(sys.stdin)["devices"]
print(next(d["udid"] for key,group in reversed(list(devices.items())) if ".iOS-" in key for d in group if d["name"].startswith("iPad")))')
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" "$id" --smoke
data=$(xcrun simctl get_app_container "$device" "$id" data)
for i in {1..60}; do
  if [[ -s "$data/tmp/ready" ]]; then echo "PASS: iPad open menu"; exit 0; fi
  sleep 1
done
xcrun simctl io "$device" screenshot /tmp/ipad.png
exit 1
