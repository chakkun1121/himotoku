#!/bin/sh
set -eu
case ":${PATH:-}:" in
  *:"$HOME/.local/bin":*) exit 0 ;;
esac

case "${SHELL:-}" in
  */fish)
    fish -c 'fish_add_path "$HOME/.local/bin"'
    exit 0 ;;
  */zsh) profile="${ZDOTDIR:-$HOME}/.zshrc" ;;
  */bash) profile="$HOME/.bashrc" ;;
  *) profile="$HOME/.profile" ;;
esac

if ! grep -Fqx '# himotoku: user commands' "$profile" 2>/dev/null; then
  cat >> "$profile" <<'PROFILE'

# himotoku: user commands
case ":$PATH:" in
  *:"$HOME/.local/bin":*) ;;
  *) export PATH="$HOME/.local/bin:$PATH" ;;
esac
PROFILE
fi
echo "次に端末を開くと himotoku が使えます。"
