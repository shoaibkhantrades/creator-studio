#!/usr/bin/env bash
# Back up AND sync your Creator Studio data with YOUR OWN private GitHub repo.
#   ./backup.sh          merge GitHub data into this PC, then save everything to GitHub
#   ./backup.sh --all    also copy the app's backups/ folder to GitHub
# Works the same on a new PC: your GitHub data comes in, this PC's data goes up, nothing is deleted.
# First run: installs GitHub CLI if needed, logs you in (browser), creates the private repo.
# This never touches the Creator Studio source repo.

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_NAME="${CS_BACKUP_REPO:-creator-studio-data}"
WORK_DIR="${CS_BACKUP_DIR:-$HOME/.creator-studio-backup}"
PORT="${CS_PORT:-4787}"
DATA_PATH="${CS_DATA:-$APP_DIR/data}"
SRC_BACKUPS="${CS_BACKUPS:-$APP_DIR/backups}"
WITH_ALL=0
[ "${1:-}" = "--all" ] && WITH_ALL=1

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    OK: %s\n' "$*"; }
fail() { printf '\n    PROBLEM: %s\n\n' "$*" >&2; exit 1; }

SERVER_PID=""
cleanup() { [ -n "$SERVER_PID" ] && kill "$SERVER_PID" >/dev/null 2>&1; }
trap cleanup EXIT

find_gh() {
  command -v gh >/dev/null 2>&1 && return 0
  local d
  for d in "/c/Program Files/GitHub CLI" "$(cygpath -u "${PROGRAMFILES:-C:\\Program Files}" 2>/dev/null)/GitHub CLI" "$(cygpath -u "${LOCALAPPDATA:-}" 2>/dev/null)/Programs/GitHub CLI"; do
    [ -d "$d" ] && PATH="$d:$PATH"
  done
  export PATH; hash -r
  command -v gh >/dev/null 2>&1
}

app_up() { curl -fs "http://localhost:$PORT/api/health" 2>/dev/null | grep -q creator-studio; }

main() {
  echo
  echo "  Creator Studio backup and sync"
  echo "  ------------------------------"

  [ "$REPO_NAME" = "creator-studio" ] && fail "The backup repo cannot be named 'creator-studio' (that is the app's own repo). Use another name."
  command -v git  >/dev/null 2>&1 || fail "Git is not installed. Install \"Git for Windows\" from https://git-scm.com/download/win"
  command -v node >/dev/null 2>&1 || fail "Node.js was not found. Run the Creator Studio installer first."
  command -v curl >/dev/null 2>&1 || fail "curl was not found (it comes with Git Bash)."
  [ -f "$APP_DIR/tools/sync.js" ] || fail "tools/sync.js is missing. Update the app by running the installer command again."

  # 1. GitHub CLI
  say "Checking for GitHub CLI..."
  if ! find_gh; then
    command -v winget >/dev/null 2>&1 || fail "GitHub CLI is missing and winget is not available. Install it from https://cli.github.com , reopen Git Bash and run ./backup.sh again."
    say "Installing GitHub CLI, this may take a minute..."
    winget install --id GitHub.cli -e --silent --accept-package-agreements --accept-source-agreements </dev/null || true
    find_gh || fail "GitHub CLI did not install. Install it from https://cli.github.com , reopen Git Bash and run ./backup.sh again."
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

  # 3. Private repo (created once, reused on every PC)
  say "Checking your private backup repo ($FULL)..."
  if gh repo view "$FULL" >/dev/null 2>&1; then
    [ "$(gh repo view "$FULL" --json isPrivate --jq .isPrivate 2>/dev/null)" = "true" ] \
      || fail "The repo $FULL exists but is PUBLIC. Make it private on GitHub (or set CS_BACKUP_REPO to another name), then run again."
    ok "Found your existing backup repo"
  else
    gh repo create "$FULL" --private --description "Private backup of my Creator Studio data" >/dev/null \
      || fail "Could not create $FULL on GitHub. Check your internet connection and run ./backup.sh again."
    ok "Created private repo $FULL"
  fi

  # 4. Local working copy (kept outside the app folder; holds nothing you cannot rebuild)
  say "Preparing the backup folder..."
  if [ ! -d "$WORK_DIR/.git" ]; then
    [ -e "$WORK_DIR" ] && fail "$WORK_DIR exists but is not a backup folder. Move it and run again."
    gh repo clone "$FULL" "$WORK_DIR" >/dev/null 2>&1 || fail "Could not download your backup repo."
  fi
  expected="https://github.com/$FULL"
  actual="$(git -C "$WORK_DIR" config --get remote.origin.url 2>/dev/null | sed 's/\.git$//')"
  case "$actual" in
    "$expected"|"git@github.com:$FULL"|"ssh://git@github.com/$FULL") ;;
    *) fail "The backup folder points to '$actual', not your private repo. Delete $WORK_DIR and run again." ;;
  esac
  git -C "$WORK_DIR" config user.name  >/dev/null 2>&1 || git -C "$WORK_DIR" config user.name  "$GH_USER"
  git -C "$WORK_DIR" config user.email >/dev/null 2>&1 || git -C "$WORK_DIR" config user.email "$GH_USER@users.noreply.github.com"

  # 5. Make sure this PC has a database (a brand-new PC gets an empty one first)
  if [ ! -f "$DATA_PATH/creator-studio.db" ]; then
    say "Setting up Creator Studio on this PC..."
    if app_up; then :; else
      node --disable-warning=ExperimentalWarning "$APP_DIR/server.js" >/dev/null 2>&1 &
      SERVER_PID=$!
      for _ in $(seq 1 30); do app_up && break; sleep 1; done
      app_up || fail "Could not start Creator Studio to set up this PC."
      kill "$SERVER_PID" >/dev/null 2>&1; SERVER_PID=""; sleep 1
    fi
    [ -f "$DATA_PATH/creator-studio.db" ] || fail "Could not create the Creator Studio database."
  fi

  # 6. Merge + save (retries once if another PC saved at the same moment)
  say "Syncing your data with GitHub..."
  local attempt
  for attempt in 1 2 3; do
    git -C "$WORK_DIR" fetch -q origin >/dev/null 2>&1 \
      || fail "Could not reach GitHub (no internet, or your login expired). Nothing was changed. Check your connection and run ./backup.sh again."
    if git -C "$WORK_DIR" rev-parse -q --verify origin/main >/dev/null 2>&1; then
      # -f: this folder only holds copies, so drop any half-written file left by an earlier crash
      git -C "$WORK_DIR" checkout -q -f -B main origin/main >/dev/null 2>&1 || git -C "$WORK_DIR" reset -q --hard origin/main
    elif git -C "$WORK_DIR" rev-parse -q --verify HEAD >/dev/null 2>&1; then
      git -C "$WORK_DIR" reset -q --hard HEAD >/dev/null 2>&1
    fi
    node --disable-warning=ExperimentalWarning "$APP_DIR/tools/sync.js" "$WORK_DIR" || fail "Sync stopped. Your PC's data was not lost. Fix the problem above and run ./backup.sh again."
    printf '*.db binary\n*.json -text\n' > "$WORK_DIR/.gitattributes"
    printf '*.tmp\n' > "$WORK_DIR/.gitignore"
    if [ "$WITH_ALL" -eq 1 ] && [ -d "$SRC_BACKUPS" ]; then
      mkdir -p "$WORK_DIR/backups"
      for f in "$SRC_BACKUPS"/*.db; do [ -f "$f" ] && cp -n "$f" "$WORK_DIR/backups/" 2>/dev/null; done
      # keep only the 10 newest copies on GitHub so the repo stays small
      ls -1 "$WORK_DIR"/backups/*.db 2>/dev/null | sort -r | tail -n +11 | while read -r old; do rm -f "$old"; done
    fi
    git -C "$WORK_DIR" add -A
    # A commit that was never uploaded (for example the very first push failed) must still be pushed
    unpushed=0
    if ! git -C "$WORK_DIR" rev-parse -q --verify origin/main >/dev/null 2>&1 && git -C "$WORK_DIR" rev-parse -q --verify HEAD >/dev/null 2>&1; then unpushed=1; fi
    if git -C "$WORK_DIR" diff --cached --quiet && [ "$unpushed" -eq 0 ]; then
      ok "GitHub already has everything"
      break
    fi
    if ! git -C "$WORK_DIR" diff --cached --quiet; then
      git -C "$WORK_DIR" commit -q -m "Sync $(date '+%Y-%m-%d %H:%M')" || fail "Could not save the sync commit."
    fi
    git -C "$WORK_DIR" branch -M main >/dev/null 2>&1
    if git -C "$WORK_DIR" push -q -u origin main 2>/dev/null; then
      ok "Saved to GitHub"
      break
    fi
    [ "$attempt" -eq 3 ] && fail "Could not upload to GitHub. Check your internet and run ./backup.sh again."
    echo "    Upload did not work (another PC may have saved at the same moment); trying again..."
  done

  echo
  echo "  All safe! Your private data repo: https://github.com/$FULL"
  echo "  If Creator Studio is open in your browser, refresh the page to see merged data."
  echo
}

main "$@"
