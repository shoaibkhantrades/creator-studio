#!/usr/bin/env bash
# Start Creator Studio and open it in the browser
cd "$(dirname "$0")" || exit 1

# Node installed by winget may not be on PATH yet in an old terminal
if ! command -v node >/dev/null 2>&1; then
  for d in "/c/Program Files/nodejs" "$(cygpath -u "${PROGRAMFILES:-C:\\Program Files}" 2>/dev/null)/nodejs"; do
    [ -x "$d/node.exe" ] && PATH="$d:$PATH" && break
  done
fi

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Node.js was not found. Run the installer again:"
  echo "  curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash"
  echo
  exit 1
fi

ver="$(node -v | sed 's/^v//')"
major="${ver%%.*}"; rest="${ver#*.}"; minor="${rest%%.*}"
if [ "$major" -lt 22 ] || { [ "$major" -eq 22 ] && [ "$minor" -lt 13 ]; }; then
  echo
  echo "  Your Node.js is v$ver, but Creator Studio needs v22.13 or newer."
  echo "  Run the installer again to update it:"
  echo "  curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash"
  echo
  exit 1
fi

node --disable-warning=ExperimentalWarning server.js --open
