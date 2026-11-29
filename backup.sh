#!/usr/bin/env bash
# Back up your Creator Studio data to YOUR OWN private GitHub repo.
#   ./backup.sh          saves a JSON export of your ideas/documents/settings
#   ./backup.sh --all    also saves the app's backups/ folder
# First run: installs GitHub CLI if needed, logs you in (browser), creates the private repo.
# This never touches the Creator Studio source repo.

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_NAME="${CS_BACKUP_REPO:-creator-studio-data}"
WORK_DIR="${CS_BACKUP_DIR:-$HOME/.creator-studio-backup}"
PORT="${CS_PORT:-4787}"
SRC_BACKUPS="${CS_BACKUPS:-$APP_DIR/backups}"
WITH_ALL=0
[ "${1:-}" = "--all" ] && WITH_ALL=1

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    OK: %s\n' "$*"; }
fail() { printf '\n    PROBLEM: %s\n\n' "$*" >&2; exit 1; }

SERVER_PID=""
TMP_EXPORT=""
cleanup() {
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" >/dev/null 2>&1
  [ -n "$TMP_EXPORT" ] && rm -f "$TMP_EXPORT"
}
trap cleanup EXIT

main() {
  echo
  echo "  Creator Studio backup"
  echo "  ---------------------"

  [ "$REPO_NAME" = "creator-studio" ] && fail "The backup repo cannot be named 'creator-studio' (that is the app's own repo). Use another name."
  command -v git  >/dev/null 2>&1 || fail "Git is not installed. Install \"Git for Windows\" from https://git-scm.com/download/win"
  command -v node >/dev/null 2>&1 || fail "Node.js was not found. Run the Creator Studio installer first."
  command -v curl >/dev/null 2>&1 || fail "curl was not found (it comes with Git Bash)."

  # 1. GitHub CLI
  say "Checking for GitHub CLI..."
  if ! command -v gh >/dev/null 2>&1; then
    for d in "/c/Program Files/GitHub CLI" "$(cygpath -u "${PROGRAMFILES:-C:\\Program Files}" 2>/dev/null)/GitHub CLI"; do
      [ -x "$d/gh.exe" ] && PATH="$d:$PATH" && break
    done
  fi
  if ! command -v gh >/dev/null 2>&1; then
    command -v winget >/dev/null 2>&1 || fail "GitHub CLI is missing and winget is not available. Install it from https://cli.github.com , reopen Git Bash and run ./backup.sh again."
    say "Installing GitHub CLI, this may take a minute..."
    winget install --id GitHub.cli -e --silent --accept-package-agreements --accept-source-agreements </dev/null || true
    for d in "/c/Program Files/GitHub CLI" "$(cygpath -u "${PROGRAMFILES:-C:\\Program Files}" 2>/dev/null)/GitHub CLI"; do
      [ -d "$d" ] && PATH="$d:$PATH"
    done
    export PATH; hash -r
    command -v gh >/dev/null 2>&1 || fail "GitHub CLI did not install. Install it from https://cli.github.com , reopen Git Bash and run ./backup.sh again."
  fi
  ok "GitHub CLI found"

  # 2. Login
  say "Checking your GitHub login..."
  if ! gh auth status >/dev/null 2>&1; then
    echo "    A code will appear. Your browser opens; paste the code there and approve."
    gh auth login --hostname github.com --git-protocol https --web || fail "GitHub login did not finish. Run ./backup.sh to try again."
  fi
  gh auth setup-git >/dev/null 2>&1
  GH_USER="$(gh api user --jq .login 2>/dev/null)"
  [ -n "$GH_USER" ] || fail "Could not read your GitHub account. Run: gh auth login"
  ok "Logged in as $GH_USER"
  FULL="$GH_USER/$REPO_NAME"

  # 3. Private repo
  say "Checking your private backup repo ($FULL)..."
  if gh repo view "$FULL" >/dev/null 2>&1; then
    [ "$(gh repo view "$FULL" --json isPrivate --jq .isPrivate 2>/dev/null)" = "true" ] \
      || fail "The repo $FULL exists but is PUBLIC. Make it private on GitHub (or set CS_BACKUP_REPO to another name), then run again."
    ok "Found it"
  else
    gh repo create "$FULL" --private --description "Private backup of my Creator Studio data" >/dev/null \
      || fail "Could not create $FULL on GitHub."
    ok "Created private repo $FULL"
  fi

  # 4. Local working copy (kept outside the app folder)
  say "Preparing the backup folder..."
  if [ ! -d "$WORK_DIR/.git" ]; then
    [ -e "$WORK_DIR" ] && fail "$WORK_DIR exists but is not a backup folder. Move it and run again."
    gh repo clone "$FULL" "$WORK_DIR" >/dev/null 2>&1 || fail "Could not download your backup repo."
  fi
  expected="https://github.com/$FULL"
  actual="$(git -C "$WORK_DIR" config --get remote.origin.url 2>/dev/null | sed 's/\.git$//')"
  [ "$actual" = "$expected" ] || fail "The backup folder points to '$actual', not your private repo. Delete $WORK_DIR and run again."
  if git -C "$WORK_DIR" ls-remote --exit-code --heads origin >/dev/null 2>&1; then
    git -C "$WORK_DIR" pull --ff-only >/dev/null 2>&1 || fail "Could not sync with your backup repo. Check $WORK_DIR."
  fi
  git -C "$WORK_DIR" config user.name  >/dev/null 2>&1 || git -C "$WORK_DIR" config user.name  "$GH_USER"
  git -C "$WORK_DIR" config user.email >/dev/null 2>&1 || git -C "$WORK_DIR" config user.email "$GH_USER@users.noreply.github.com"
  printf '*.db binary\n*.json -text\n' > "$WORK_DIR/.gitattributes"
  ok "Ready"

  # 5. Export (start the app briefly if it is not running)
  say "Exporting your data..."
  if ! curl -fs "http://localhost:$PORT/api/health" 2>/dev/null | grep -q creator-studio; then
    echo "    Creator Studio is not running; starting it quietly for a moment..."
    (cd "$APP_DIR" && node --disable-warning=ExperimentalWarning server.js >/dev/null 2>&1) &
    SERVER_PID=$!
    for _ in $(seq 1 30); do
      curl -fs "http://localhost:$PORT/api/health" 2>/dev/null | grep -q creator-studio && break
      sleep 1
    done
    curl -fs "http://localhost:$PORT/api/health" 2>/dev/null | grep -q creator-studio || fail "Could not start Creator Studio to export your data."
  fi
  TMP_EXPORT="$(mktemp)"
  curl -fsS "http://localhost:$PORT/api/export" -o "$TMP_EXPORT" || fail "Export failed."
  node -e '
    const fs = require("fs");
    JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  ' "$TMP_EXPORT" 2>/dev/null || fail "The export was not valid. Nothing was backed up."

  # Only replace the saved export if the real content changed (ignores timestamps)
  OLD="$WORK_DIR/creator-studio-export.json"
  SAME="$(node -e '
    const fs = require("fs");
    const norm = f => { try { const d = JSON.parse(fs.readFileSync(f, "utf8")); delete d.exported_at;
      d.settings = (d.settings || []).filter(s => !["last_backup_at", "last_auto_backup_day"].includes(s.key));
      return JSON.stringify(d); } catch (e) { return null; } };
    const a = norm(process.argv[1]), b = norm(process.argv[2]);
    console.log(a !== null && a === b ? "same" : "diff");
  ' "$TMP_EXPORT" "$OLD")"
  [ "$SAME" = "same" ] || cp "$TMP_EXPORT" "$OLD"
  ok "Export ready"

  # 6. Optional: raw backups folder
  if [ "$WITH_ALL" -eq 1 ]; then
    say "Copying the backups folder..."
    rm -rf "$WORK_DIR/backups"; mkdir -p "$WORK_DIR/backups"
    if [ -d "$SRC_BACKUPS" ]; then
      for f in "$SRC_BACKUPS"/*.db; do [ -f "$f" ] && cp "$f" "$WORK_DIR/backups/"; done
    fi
    ok "Done"
  fi

  # 7. Commit and push only if something changed
  say "Saving to GitHub..."
  git -C "$WORK_DIR" add -A
  if git -C "$WORK_DIR" diff --cached --quiet; then
    ok "Nothing new since your last backup"
  else
    git -C "$WORK_DIR" commit -q -m "Backup $(date '+%Y-%m-%d %H:%M')" || fail "Could not save the backup commit."
    git -C "$WORK_DIR" branch -M main >/dev/null 2>&1
    git -C "$WORK_DIR" push -q -u origin main || fail "Could not upload to GitHub. Check your internet and run ./backup.sh again."
    ok "Backed up"
  fi
  echo
  echo "  All safe! Your private backup: https://github.com/$FULL"
  echo
}

main "$@"
