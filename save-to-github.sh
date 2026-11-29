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
if git diff --cached --quiet; then
  echo "Nothing new to commit"
elif ! git commit -m "Update $(date '+%Y-%m-%d %H:%M')"; then
  # (a new Mac or Linux PC has no Git name/email yet, which is the usual reason a commit fails)
  echo
  echo "  The commit did not work. If Git says it does not know who you are, run these two lines once"
  echo "  (with your own name and email), then run this again:"
  echo "    git config --global user.name \"Your Name\""
  echo "    git config --global user.email \"you@example.com\""
  echo
  exit 1
fi
git push
