#!/usr/bin/env bash
# Run inside Xvfb with an isolated Wine prefix and an absolute path to setup.exe.
set -euo pipefail
: "${WINEPREFIX:?Use a disposable Wine prefix}"
wine=${WINELOADER:-wine}
product=${2:-himotoku}
[[ $product == himotoku || $product == himotoku-beta ]]
app="$WINEPREFIX/drive_c/users/$(whoami)/AppData/Local/$product"
[[ ! -e $app ]]
"$wine" "$1" /S
test -f "$app/uninstall.exe"
user="$WINEPREFIX/drive_c/users/$(whoami)"
id_dir="com.chakkun1121.${product/-/}"
settings="$user/.config/$id_dir/settings.json"
grep -Eq '"manual-updates": *"0"' "$settings"
recent="$user/AppData/Roaming/$id_dir/recent"
profile="$user/AppData/Local/$id_dir/EBWebView"
mkdir -p "$recent" "$profile"
echo "test" > "$recent/123456789abcdef0.json"
echo "test" > "$profile/History"
for action in Return Escape cancel remove purge; do
  if [[ $action == purge ]]; then
    "$wine" "$1" /S /NoAutoUpdate
    grep -Eq '"manual-updates": *"1"' "$settings"
  fi
  "$wine" "$app/uninstall.exe" &
  pid=$!
  for _ in {1..60}; do
    id=$(xdotool search --onlyvisible --name "^$product " 2>/dev/null | tail -1 || true)
    [[ -n $id ]] && break
    sleep .2
  done
  test -n "$id"
  sleep .4
  if [[ $action == Return && -n ${SHOT:-} ]]; then
    import -window "$id" "$SHOT"
  fi
  case "$action" in
    Return|Escape) xdotool key "$action" ;;
    cancel|remove|purge)
      # Coordinates are relative to the dialog in setup.rc, in dialog units.
      y=139
      [[ $action != cancel ]] && y=53
      read -r WIDTH HEIGHT < <(xdotool getwindowgeometry --shell "$id" |
        awk -F= '/^WIDTH=/{w=$2} /^HEIGHT=/{print w,$2}')
      if [[ $action == purge ]]; then
        xdotool mousemove --window "$id" "$((WIDTH*100/238))" "$((HEIGHT*140/191))" click 1
      fi
      xdotool mousemove --window "$id" "$((WIDTH*26/238))" "$((HEIGHT*y/191))" click 1 ;;
  esac
  wait "$pid"
  if [[ $action == purge ]]; then
    test ! -e "$app/$product.exe"
    test ! -e "$user/.config/$id_dir/settings.json"
    test ! -e "$recent/123456789abcdef0.json"
    test ! -e "$profile/History"
  elif [[ $action == remove ]]; then
    test -f "$recent/123456789abcdef0.json"
    test -f "$profile/History"
    test ! -e "$app/$product.exe"
  else
    test -f "$app/$product.exe"
  fi
  echo "$action OK"
done
