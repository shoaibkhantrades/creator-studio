#!/usr/bin/env bash
# One command: commit everything and push to GitHub
# This is the PUBLIC app repo: it refuses to publish your personal data files.
cd "$(dirname "$0")" || exit 1
git add -A
bad="$(git diff --cached --name-only | grep -Ei '\.(db|db-journal|sqlite3?)$|creator-studio-(sync|export)|^(data|backups|conflicts)/|(^|/)\.env$')"
if [ -n "$bad" ]; then
  git reset -q   # only un-stages; no file is changed or deleted
  echo
  echo "  STOPPED: these look like personal data files and must not go to the public repo:"
  echo "$bad" | sed 's/^/    /'
  echo "  Move them out of this folder (or add them to .gitignore), then run this again."
  echo
  exit 1
fi
git commit -m "Update $(date '+%Y-%m-%d %H:%M')" || echo "Nothing new to commit"
git push
