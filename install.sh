#!/usr/bin/env bash
# Creator Studio one-command installer / updater (Windows, run in Git Bash)
#   curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash
# Safe to re-run: it updates the app and opens it again.

REPO_URL="https://github.com/shoaibkhantrades/creator-studio.git"
START_DIR="$PWD"
APP_DIR="${CS_INSTALL_DIR:-}"
MIN_MAJOR=22
MIN_MINOR=13

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    OK: %s\n' "$*"; }
warn() { printf '    NOTE: %s\n' "$*"; }
fail() { printf '\n    PROBLEM: %s\n\n' "$*" >&2; exit 1; }

node_ok() {
  command -v node >/dev/null 2>&1 || return 1
  local v major rest minor
  v="$(node -v 2>/dev/null | sed 's/^v//')"
  [ -n "$v" ] || return 1
  major="${v%%.*}"; rest="${v#*.}"; minor="${rest%%.*}"
  case "$major$minor" in *[!0-9]*) return 1 ;; esac
  [ "$major" -gt "$MIN_MAJOR" ] && return 0
  [ "$major" -eq "$MIN_MAJOR" ] && [ "$minor" -ge "$MIN_MINOR" ] && return 0
  return 1
}

add_node_to_path() {
  local d
  for d in "/c/Program Files/nodejs" "$(cygpath -u "${PROGRAMFILES:-C:\\Program Files}" 2>/dev/null)/nodejs"; do
    [ -d "$d" ] && PATH="$d:$PATH"
  done
  export PATH
}

main() {
  echo
  echo "  Creator Studio installer"
  echo "  ------------------------"

  # 1. Git
  say "Checking for Git..."
  if ! command -v git >/dev/null 2>&1; then
    fail "Git is not installed. Please install \"Git for Windows\" from https://git-scm.com/download/win , then open Git Bash and run this command again."
  fi
  ok "Git found ($(git --version | head -n1))"

  # 2. Node.js
  say "Checking for Node.js (version $MIN_MAJOR.$MIN_MINOR or newer)..."
  if node_ok; then
    ok "Node.js $(node -v) is good"
  else
    if command -v node >/dev/null 2>&1; then
      warn "Your Node.js ($(node -v)) is too old. Updating it..."
    else
      warn "Node.js is not installed."
    fi
    if ! command -v winget >/dev/null 2>&1; then
      fail "Could not install Node.js automatically (winget is not available). Please install the LTS version from https://nodejs.org , close and reopen Git Bash, then run this command again."
    fi
    say "Installing Node.js, this may take a minute..."
    winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements </dev/null \
      || winget upgrade --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements </dev/null \
      || true
    add_node_to_path
    hash -r
    if node_ok; then
      ok "Node.js $(node -v) installed"
    else
      fail "Node.js did not install correctly. Please install the LTS version from https://nodejs.org , close and reopen Git Bash, then run this command again."
    fi
  fi

  # Where to install: the folder you are standing in
  if [ -z "$APP_DIR" ]; then
    if [ -f "$START_DIR/server.js" ] && [ -d "$START_DIR/.git" ] && grep -q '"name": *"creator-studio"' "$START_DIR/package.json" 2>/dev/null; then
      APP_DIR="$START_DIR"                      # already inside Creator Studio: update it
    elif [ -z "$(ls -A "$START_DIR" 2>/dev/null)" ]; then
      APP_DIR="$START_DIR"                      # empty folder: install right here
    else
      APP_DIR="$START_DIR/creator-studio"       # folder has other files: use a subfolder
    fi
  fi

  # 3. Download or update the app
  if [ -d "$APP_DIR/.git" ]; then
    say "Creator Studio is already here. Checking for updates..."
    if git -C "$APP_DIR" pull --ff-only </dev/null; then
      ok "Up to date"
    else
      warn "Could not update (you may have changed app files). Continuing with the version you have."
    fi
  elif [ -e "$APP_DIR" ] && [ -n "$(ls -A "$APP_DIR" 2>/dev/null)" ]; then
    fail "The folder $APP_DIR already has other files in it and is not a Creator Studio copy. Use an empty folder, then run this command again."
  else
    say "Downloading Creator Studio..."
    git clone "$REPO_URL" "$APP_DIR" </dev/null || fail "Download failed. Check your internet connection and try again."
    ok "Downloaded to $APP_DIR"
  fi

  cd "$APP_DIR" || fail "Could not open the folder $APP_DIR."
  [ -f server.js ] || fail "The download looks incomplete (server.js is missing). Delete $APP_DIR and run this command again."

  # 4. Dependencies (none today; stays safe if that changes)
  say "Checking app dependencies..."
  if [ -f package-lock.json ] || grep -q '"dependencies"' package.json 2>/dev/null; then
    if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
      say "Installing app packages..."
      if [ -f package-lock.json ]; then npm ci </dev/null || npm install </dev/null || fail "Could not install the app packages."
      else npm install </dev/null || fail "Could not install the app packages."; fi
    fi
    ok "Packages ready"
  else
    ok "Nothing extra to install"
  fi

  # 5. Launch
  if curl -fs "http://localhost:${CS_PORT:-4787}/api/health" 2>/dev/null | grep -q creator-studio; then
    warn "Creator Studio is already running. If it just updated, close its Git Bash window, then run start.sh again to use the new version."
  fi
  say "All set! Opening Creator Studio now."
  WIN_DIR="$(cygpath -w "$APP_DIR" 2>/dev/null || echo "$APP_DIR")"
  echo "    Your app folder:  $WIN_DIR"
  echo "    To open it in Windows, run:  explorer \"$WIN_DIR\""
  echo "    Next time, just run:  bash \"$APP_DIR/start.sh\""
  bash ./start.sh
}

main "$@"
