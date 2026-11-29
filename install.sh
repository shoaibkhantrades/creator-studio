#!/usr/bin/env bash
# Creator Studio one-command installer / updater (Windows Git Bash, macOS Terminal, Linux terminal)
#   curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash
# Safe to re-run: it updates the app and opens it again.
# Needs only bash 3.2 or newer (the bash that ships with macOS is fine).

REPO_URL="https://github.com/shoaibkhantrades/creator-studio.git"
START_DIR="$PWD"
APP_DIR="${CS_INSTALL_DIR:-}"

say()  { printf '\n==> %s\n' "$*"; }
ok()   { printf '    OK: %s\n' "$*"; }
warn() { printf '    NOTE: %s\n' "$*"; }
fail() { printf '\n    PROBLEM: %s\n\n' "$*" >&2; exit 1; }

# This block is also in tools/os.sh (install.sh runs before the app exists, so it needs its own copy).
# >>> CS-OS-HELPERS (keep identical in install.sh and tools/os.sh)
MIN_MAJOR=22
MIN_MINOR=13
CS_NODE_MAJOR="${CS_NODE_MAJOR:-22}"   # Node.js line used for NodeSource on Linux

hidden() { case " ${CS_HIDE_CMDS:-} " in *" $1 "*) return 0 ;; esac; return 1; }
have() { hidden "$1" && return 1; command -v "$1" >/dev/null 2>&1; }
cs_say() { printf '    %s\n' "$*"; }

# Sets: CS_OS (windows|macos|linux|other), CS_OS_NAME, CS_SHELL_NAME, CS_DISTRO (debian|fedora|arch|other|"")
detect_os() {
  local u id like f
  u="$(uname -s 2>/dev/null)"
  CS_DISTRO=""
  case "$u" in
    MINGW*|MSYS*|CYGWIN*) CS_OS=windows; CS_OS_NAME="Windows"; CS_SHELL_NAME="Git Bash" ;;
    Darwin*)              CS_OS=macos;   CS_OS_NAME="macOS";   CS_SHELL_NAME="Terminal" ;;
    Linux*)
      CS_OS=linux; CS_OS_NAME="Linux"; CS_SHELL_NAME="terminal"
      id=""; like=""; f="${CS_OS_RELEASE:-/etc/os-release}"
      if [ -r "$f" ]; then
        id="$(sed -n 's/^ID=//p' "$f" | head -n 1 | tr -d "\"'" | tr 'A-Z' 'a-z')"
        like="$(sed -n 's/^ID_LIKE=//p' "$f" | head -n 1 | tr -d "\"'" | tr 'A-Z' 'a-z')"
      fi
      case " $id $like " in
        *" debian "*|*" ubuntu "*) CS_DISTRO=debian ;;
        *" fedora "*|*" rhel "*)   CS_DISTRO=fedora ;;
        *" arch "*)                CS_DISTRO=arch ;;
        *)                         CS_DISTRO=other ;;
      esac ;;
    *) CS_OS=other; CS_OS_NAME="your system"; CS_SHELL_NAME="terminal" ;;
  esac
}
[ -n "${CS_OS:-}" ] || detect_os

# ver_ge "v22.13.1" 22 13  ->  success when the version is at least 22.13
ver_ge() {
  local v="${1#v}" major rest minor
  case "$v" in *:*) v="${v#*:}" ;; esac
  case "$v" in *.*) ;; *) return 1 ;; esac
  major="${v%%.*}"; rest="${v#*.}"; minor="${rest%%.*}"
  case "$major$minor" in ''|*[!0-9]*) return 1 ;; esac
  [ "$major" -gt "$2" ] && return 0
  [ "$major" -eq "$2" ] && [ "$minor" -ge "$3" ] && return 0
  return 1
}
node_ok() { have node && ver_ge "$(node -v 2>/dev/null)" "$MIN_MAJOR" "$MIN_MINOR"; }
# On a Mac without developer tools, /usr/bin/git exists but only opens an install dialog
git_ok() { have git && git --version >/dev/null 2>&1; }

reopen_hint() {
  case "$CS_OS" in
    windows) echo "close and reopen Git Bash" ;;
    macos)   echo "close and reopen Terminal" ;;
    *)       echo "open a new terminal window" ;;
  esac
}

# ---- OS-specific "what to do yourself" messages ----
hint_git() {
  case "$CS_OS" in
    windows) echo "Please install \"Git for Windows\" from https://git-scm.com/download/win , then open Git Bash and run this command again." ;;
    macos)   echo "Please install Git: type  xcode-select --install  in Terminal and click Install (or, if you use Homebrew, run  brew install git ). Then $(reopen_hint) and run this command again." ;;
    *)
      case "$CS_DISTRO" in
        debian) echo "Please install Git with:  sudo apt-get install -y git  Then run this command again." ;;
        fedora) echo "Please install Git with:  sudo dnf install -y git  Then run this command again." ;;
        arch)   echo "Please install Git with:  sudo pacman -S git  Then run this command again." ;;
        *)      echo "Please install Git with your system's package manager (see https://git-scm.com/downloads ), then run this command again." ;;
      esac ;;
  esac
}
hint_node() {
  case "$CS_OS" in
    windows) echo "Please install the LTS version from https://nodejs.org , $(reopen_hint), then run this command again." ;;
    macos)   echo "Please install the LTS version from https://nodejs.org (the macOS installer), or run  brew install node  if you use Homebrew (https://brew.sh). Then $(reopen_hint) and run this command again." ;;
    *)       echo "Please install Node.js $MIN_MAJOR.$MIN_MINOR or newer for your Linux (see https://nodejs.org/en/download and https://github.com/nodesource/distributions ), then $(reopen_hint) and run this command again." ;;
  esac
}

# ---- admin rights (Linux package managers) ----
can_root() { [ "$(id -u 2>/dev/null)" = "0" ] || have sudo; }
root_cmd() { if [ "$(id -u 2>/dev/null)" = "0" ]; then "$@"; else sudo "$@"; fi; }
apt_install() { root_cmd env DEBIAN_FRONTEND=noninteractive apt-get install -y "$@"; }

find_brew() {
  hidden brew && return 1
  have brew && return 0
  local d
  for d in /opt/homebrew/bin /usr/local/bin /home/linuxbrew/.linuxbrew/bin; do
    if [ -x "$d/brew" ]; then PATH="$d:$PATH"; export PATH; hash -r 2>/dev/null; return 0; fi
  done
  return 1
}

# Node.js installed a minute ago may not be on PATH yet in this window
add_node_to_path() {
  local d
  if [ "$CS_OS" = windows ]; then
    for d in "/c/Program Files/nodejs" "$(cygpath -u "${PROGRAMFILES:-C:\\Program Files}" 2>/dev/null)/nodejs"; do
      [ -d "$d" ] && PATH="$d:$PATH"
    done
  else
    for d in /opt/homebrew/bin /usr/local/bin /home/linuxbrew/.linuxbrew/bin "$HOME/.volta/bin"; do
      [ -x "$d/node" ] && case ":$PATH:" in *":$d:"*) ;; *) PATH="$PATH:$d" ;; esac
    done
  fi
  export PATH; hash -r 2>/dev/null
  return 0
}

# NodeSource installs a current Node.js on Linux when the distro's own Node.js is too old
nodesource_setup() {   # $1 = deb | rpm
  local tmp rc
  tmp="$(mktemp 2>/dev/null || echo "/tmp/cs-nodesource.$$")"
  if curl -fsSL "https://$1.nodesource.com/setup_${CS_NODE_MAJOR}.x" -o "$tmp"; then root_cmd bash "$tmp"; rc=$?; else rc=1; fi
  rm -f "$tmp"
  return $rc
}
apt_candidate_ok() {
  have apt-cache || return 1
  local c
  c="$(apt-cache policy nodejs 2>/dev/null | sed -n 's/^ *Candidate: *//p' | head -n 1)"
  [ -n "$c" ] && [ "$c" != "(none)" ] && ver_ge "$c" "$MIN_MAJOR" "$MIN_MINOR"
}

# ---- macOS without Homebrew: download the official installers ourselves ----
cs_sha256() {   # prints the SHA-256 of a file (macOS has shasum; Linux/Git Bash have sha256sum)
  if have shasum; then shasum -a 256 "$1" | cut -d' ' -f1
  elif have sha256sum; then sha256sum "$1" | cut -d' ' -f1
  else return 1; fi
}
cs_tmpdir() { local d; d="$(mktemp -d 2>/dev/null)" || { d="/tmp/cs-dl.$$"; mkdir -p "$d" || return 1; }; echo "$d"; }
# Node.js: the official macOS installer (.pkg, works on Intel and Apple chips) from nodejs.org, checked with nodejs.org's SHA-256 list
mac_install_node_pkg() {
  local base="https://nodejs.org/dist/latest-v${CS_NODE_MAJOR}.x" tmp sums name want got rc
  have curl || return 1
  [ "$(id -u 2>/dev/null)" = "0" ] || have sudo || return 1
  sums="$(curl -fsSL "$base/SHASUMS256.txt")" || { cs_say "Could not reach nodejs.org. Check your internet connection."; return 1; }
  name="$(printf '%s\n' "$sums" | sed -n 's/^[0-9a-f]\{64\}  *\(node-v[0-9][0-9.]*\.pkg\)$/\1/p' | head -n 1)"
  [ -n "$name" ] || return 1
  want="$(printf '%s\n' "$sums" | sed -n "s/^\([0-9a-f]\{64\}\)  *$name\$/\1/p" | head -n 1)"
  [ -n "$want" ] || return 1
  tmp="$(cs_tmpdir)" || return 1
  cs_say "Downloading $name from nodejs.org (about 75 MB, please wait)..."
  if ! curl -fSL --progress-bar "$base/$name" -o "$tmp/$name"; then rm -rf "$tmp"; cs_say "The download did not finish."; return 1; fi
  got="$(cs_sha256 "$tmp/$name")"
  if [ -z "$got" ] || [ "$got" != "$want" ]; then rm -rf "$tmp"; cs_say "The downloaded file is damaged (checksum does not match), so it was NOT installed. Run this command again."; return 1; fi
  cs_say "Download checked. Installing Node.js now."
  cs_say "macOS will ask for your Mac password (the one you use to log in to this Mac)."
  cs_say "While you type it, nothing appears on the screen. That is normal. Type it and press Enter."
  root_cmd installer -pkg "$tmp/$name" -target / </dev/null; rc=$?
  rm -rf "$tmp"
  return $rc
}
# Git on a Mac without Homebrew: Apple's developer tools. macOS shows its own window; we wait until it is done.
mac_clt_git_ok() { local d; d="$(xcode-select -p 2>/dev/null)" && [ -n "$d" ] && [ -x "$d/usr/bin/git" ]; }
mac_wait_for_clt() {
  local waited=0 limit="${CS_XCODE_WAIT:-1800}"
  while [ "$waited" -lt "$limit" ]; do
    mac_clt_git_ok && return 0
    sleep 5; waited=$((waited + 5))
    case $((waited % 60)) in 0) cs_say "Still waiting for the Apple developer tools to finish installing ($((waited / 60)) min)..." ;; esac
  done
  mac_clt_git_ok
}

# install_git / install_node: try to install; return non-zero when it is not possible.
# The caller re-checks afterwards and prints the OS-specific hint if it still did not work.
install_git() {
  case "$CS_OS" in
    macos)
      if find_brew; then brew install git </dev/null; return $?; fi
      have xcode-select || return 1
      mac_clt_git_ok && return 0
      if xcode-select --install >/dev/null 2>&1; then
        cs_say "A window opened asking to install the Apple developer tools (this includes Git)."
        cs_say "Click Install (and Agree). I will wait here and continue by myself when it is done. This can take 5 to 15 minutes."
        mac_wait_for_clt && return 0
        cs_say "A window may open asking to install the Apple developer tools (this includes Git). Click Install, wait until it finishes, then run this command again."
      fi
      return 1 ;;
    linux)
      can_root || return 1
      case "$CS_DISTRO" in
        debian) have apt-get || return 1; root_cmd apt-get update >/dev/null 2>&1; apt_install git ;;
        fedora) have dnf || return 1; root_cmd dnf install -y git ;;
        arch)   have pacman || return 1; root_cmd pacman -S --noconfirm --needed git ;;
        *)      return 1 ;;
      esac ;;
    *) return 1 ;;   # Windows: Git Bash itself needs Git, so this is not reached there
  esac
}
install_node() {
  case "$CS_OS" in
    windows)
      have winget || return 1
      winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements </dev/null \
        || winget upgrade --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements </dev/null \
        || true
      add_node_to_path
      return 0 ;;
    macos)
      if ! find_brew; then mac_install_node_pkg; return $?; fi
      if brew list --versions node >/dev/null 2>&1; then brew upgrade node </dev/null || true
      else brew install node </dev/null || return 1; fi
      PATH="$(brew --prefix 2>/dev/null)/bin:$PATH"; export PATH; hash -r 2>/dev/null
      return 0 ;;
    linux)
      can_root || return 1
      case "$CS_DISTRO" in
        debian)
          have apt-get || return 1
          root_cmd apt-get update >/dev/null 2>&1
          if apt_candidate_ok; then apt_install nodejs; return $?; fi
          have curl || apt_install curl ca-certificates || return 1
          nodesource_setup deb && apt_install nodejs ;;
        fedora)
          have dnf || return 1
          root_cmd dnf install -y nodejs || true
          hash -r 2>/dev/null
          node_ok && return 0
          have curl || root_cmd dnf install -y curl || return 1
          nodesource_setup rpm && root_cmd dnf install -y nodejs && { root_cmd dnf upgrade -y nodejs || true; } ;;
        arch)
          have pacman || return 1
          root_cmd pacman -S --noconfirm --needed nodejs npm ;;
        *) return 1 ;;
      esac ;;
    *) return 1 ;;
  esac
}
# <<< CS-OS-HELPERS

main() {
  echo
  echo "  Creator Studio installer"
  echo "  ------------------------"
  detect_os
  say "Detected: $CS_OS_NAME"

  # 1. Git
  say "Checking for Git..."
  if ! git_ok; then
    if [ "$CS_OS" != windows ]; then
      warn "Git is not installed. Trying to install it..."
      install_git </dev/null
      hash -r 2>/dev/null
    fi
    git_ok || fail "Git is not installed. $(hint_git)"
  fi
  ok "Git found ($(git --version | head -n1))"

  # 2. Node.js
  say "Checking for Node.js (version $MIN_MAJOR.$MIN_MINOR or newer)..."
  if node_ok; then
    ok "Node.js $(node -v) is good"
  else
    if have node; then
      warn "Your Node.js ($(node -v 2>/dev/null)) is too old. Updating it..."
    else
      warn "Node.js is not installed."
    fi
    case "$CS_OS" in
      windows)
        have winget || fail "Could not install Node.js automatically (winget is not available). $(hint_node)" ;;
      macos)
        find_brew || have curl || fail "Could not install Node.js automatically (Homebrew is not installed and curl is missing). $(hint_node)" ;;
      linux)
        can_root || fail "Could not install Node.js automatically (this needs administrator rights, and neither root nor sudo is available). $(hint_node)"
        [ "$CS_DISTRO" != other ] || fail "Could not install Node.js automatically (your Linux type is not one I know how to set up). $(hint_node)" ;;
      *)
        fail "Could not install Node.js automatically on this system. $(hint_node)" ;;
    esac
    say "Installing Node.js, this may take a minute..."
    [ "$CS_OS" = linux ] && warn "Linux may ask for your password (sudo) to install packages."
    install_node
    add_node_to_path
    hash -r 2>/dev/null
    if node_ok; then
      ok "Node.js $(node -v) installed"
    else
      fail "Node.js did not install correctly. $(hint_node)"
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

  # macOS / Linux: make sure the start files can be run (a zip download loses this; git keeps it)
  if [ "$CS_OS" = macos ] || [ "$CS_OS" = linux ]; then
    chmod +x ./*.sh ./*.command ./tools/*.sh 2>/dev/null
  fi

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
  if have curl && curl -fs "http://localhost:${CS_PORT:-4787}/api/health" 2>/dev/null | grep -q creator-studio; then
    warn "Creator Studio is already running. If it just updated, close its $CS_SHELL_NAME window, then run start.sh again to use the new version."
  fi
  say "All set! Opening Creator Studio now."
  case "$CS_OS" in
    windows)
      WIN_DIR="$(cygpath -w "$APP_DIR" 2>/dev/null || echo "$APP_DIR")"
      echo "    Your app folder:  $WIN_DIR"
      echo "    To open it in Windows, run:  explorer \"$WIN_DIR\"" ;;
    macos)
      echo "    Your app folder:  $APP_DIR"
      echo "    To open it in Finder, run:  open \"$APP_DIR\""
      echo "    Or double-click  Start Creator Studio.command  in that folder." ;;
    *)
      echo "    Your app folder:  $APP_DIR"
      echo "    To open it in your file manager, run:  xdg-open \"$APP_DIR\"" ;;
  esac
  echo "    Next time, just run:  bash \"$APP_DIR/start.sh\""
  bash ./start.sh
}

main "$@"
