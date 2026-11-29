#!/usr/bin/env bash
# macOS: double-click this file in Finder to start Creator Studio.
# Linux: run it from a terminal:  ./"Start Creator Studio.command"   (or just use ./start.sh)
# If double-click says "permission denied", run once in Terminal:  chmod +x "Start Creator Studio.command"
cd "$(dirname "$0")" || exit 1
bash ./start.sh
rc=$?
if [ "$rc" -ne 0 ]; then
  echo
  echo "  Creator Studio stopped with a problem (see the message above)."
  read -r -p "  Press Enter to close this window..." _
fi
exit "$rc"
