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
for action in Return Escape cancel remove; do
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
    cancel|remove)
      # Coordinates are relative to the dialog in setup.rc, in dialog units.
      y=139
      [[ $action == remove ]] && y=53
      read -r WIDTH HEIGHT < <(xdotool getwindowgeometry --shell "$id" |
        awk -F= '/^WIDTH=/{w=$2} /^HEIGHT=/{print w,$2}')
      xdotool mousemove --window "$id" "$((WIDTH*212/238))" "$((HEIGHT*y/191))" click 1 ;;
  esac
  wait "$pid"
  if [[ $action == remove ]]; then
    test ! -e "$app/$product.exe"
  else
    test -f "$app/$product.exe"
  fi
  echo "$action OK"
done
