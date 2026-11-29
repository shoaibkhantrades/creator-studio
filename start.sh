#!/usr/bin/env bash
# Start Creator Studio and open it in the browser (Windows Git Bash, macOS, Linux)
cd "$(dirname "$0")" || exit 1

INSTALL_LINE="curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash"

if [ ! -f ./tools/os.sh ]; then
  echo
  echo "  The file tools/os.sh is missing, so the app looks incomplete. Run the installer again to repair it:"
  echo "  $INSTALL_LINE"
  echo
  exit 1
fi
# shellcheck source=tools/os.sh
. ./tools/os.sh

# Node installed a minute ago (or by Homebrew / winget) may not be on PATH yet in an old terminal
cs_find_node

if ! have node; then
  echo
  echo "  Node.js was not found. Run the installer again:"
  echo "  $INSTALL_LINE"
  echo "  (If you just installed Node.js yourself, $(reopen_hint) first.)"
  echo
  exit 1
fi

if ! node_ok; then
  echo
  echo "  Your Node.js is $(node -v), but Creator Studio needs v$MIN_MAJOR.$MIN_MINOR or newer."
  echo "  Run the installer again to update it:"
  echo "  $INSTALL_LINE"
  echo
  exit 1
fi

node --disable-warning=ExperimentalWarning server.js --open
