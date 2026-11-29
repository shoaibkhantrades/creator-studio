#!/usr/bin/env bash
# One command: commit everything and push to GitHub
cd "$(dirname "$0")"
git add -A
git commit -m "Update $(date '+%Y-%m-%d %H:%M')" || echo "Nothing new to commit"
git push
