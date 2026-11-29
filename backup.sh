#!/usr/bin/env bash
# Back up AND sync your Creator Studio data with YOUR OWN private GitHub repo.
#   ./backup.sh          merge GitHub data into this PC, then save everything to GitHub
#   ./backup.sh --all    also copy the app's backups/ folder to GitHub
# Works the same on a new PC: your GitHub data comes in, this PC's data goes up, nothing is deleted.
# First run: installs GitHub CLI if needed, logs you in (browser), creates the private repo.
# This never touches the Creator Studio source repo.
# Works on Windows (Git Bash), macOS and Linux. Missing tools (Git, Node.js, GitHub CLI) are installed for you when possible.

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

[ -f "$APP_DIR/tools/os.sh" ] || { printf '\n    PROBLEM: %s\n\n' "tools/os.sh is missing. Update the app by running the installer command again (see README.md)." >&2; exit 1; }
# shellcheck source=tools/os.sh
. "$APP_DIR/tools/os.sh"

SERVER_PID=""
cleanup() { [ -n "$SERVER_PID" ] && kill "$SERVER_PID" >/dev/null 2>&1; }
trap cleanup EXIT

hint_curl() {
  case "$CS_OS" in
    windows) echo "It comes with Git Bash: reinstall Git for Windows from https://git-scm.com/download/win" ;;
    macos)   echo "It normally comes with macOS. Install it with  brew install curl  (Homebrew: https://brew.sh)." ;;
    *)       echo "Install it with your package manager, for example  sudo apt-get install -y curl  (Debian/Ubuntu) or  sudo dnf install -y curl  (Fedora)." ;;
  esac
}

app_up() { curl -fs "http://localhost:$PORT/api/health" 2>/dev/null | grep -q creator-studio; }

main() {
  echo
  echo "  Creator Studio backup and sync"
  echo "  ------------------------------"

  [ "$REPO_NAME" = "creator-studio" ] && fail "The backup repo cannot be named 'creator-studio' (that is the app's own repo). Use another name."
  detect_os
  if ! git_ok; then
    if [ "$CS_OS" != windows ]; then say "Git is missing. Trying to install it..."; install_git </dev/null; hash -r 2>/dev/null; fi
    git_ok || fail "Git is not installed. $(hint_git)"
  fi
  cs_find_node
  if ! have node && [ "$CS_OS" != windows ]; then
    say "Node.js is missing. Trying to install it..."
    install_node; add_node_to_path
  fi
  have node || fail "Node.js was not found. Run the Creator Studio installer first."
  node_ok || fail "Your Node.js ($(node -v 2>/dev/null)) is too old (need $MIN_MAJOR.$MIN_MINOR or newer). Run the Creator Studio installer again to update it."
  have curl || fail "curl was not found. $(hint_curl)"
  [ -f "$APP_DIR/tools/sync.js" ] || fail "tools/sync.js is missing. Update the app by running the installer command again."

  # 1. GitHub CLI
  say "Checking for GitHub CLI..."
  if ! find_gh; then
    say "Installing GitHub CLI, this may take a minute..."
    [ "$CS_OS" = linux ] && echo "    Linux may ask for your password (sudo) to install packages."
    if ! install_gh; then
      case "$CS_OS" in
        windows) fail "GitHub CLI is missing and winget is not available. $(hint_gh)" ;;
        macos)   fail "GitHub CLI is missing and could not be downloaded automatically. $(hint_gh)" ;;
        *)       fail "GitHub CLI is missing and could not be installed automatically (it needs sudo or root, and a Debian/Ubuntu, Fedora or Arch type of Linux). $(hint_gh)" ;;
      esac
    fi
    find_gh || fail "GitHub CLI did not install. $(hint_gh)"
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
