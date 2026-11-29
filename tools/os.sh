#!/usr/bin/env bash
# Creator Studio: OS detection + auto-install helpers. This file is SOURCED by start.sh and backup.sh
# (install.sh carries an identical copy of the block below, because it runs before the app is downloaded;
#  tests/test-os.sh checks that both copies are the same). Works on bash 3.2 (macOS), Linux and Git Bash.
# It never exits and never changes shell options, so it is safe to source.
# Test-only switches: CS_HIDE_CMDS="git brew" (pretend a command is missing), CS_OS_RELEASE=<file> (fake /etc/os-release).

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

# ---- GitHub CLI (used by backup.sh only) ----
hint_gh() {
  case "$CS_OS" in
    windows) echo "Install it from https://cli.github.com , $(reopen_hint) and run ./backup.sh again." ;;
    macos)   echo "Install it with  brew install gh  (Homebrew: https://brew.sh) or from https://cli.github.com , then $(reopen_hint) and run ./backup.sh again." ;;
    *)       echo "Install it from https://github.com/cli/cli#installation (Linux instructions), then $(reopen_hint) and run ./backup.sh again." ;;
  esac
}
find_gh() {
  hidden gh && return 1
  have gh && return 0
  local d
  if [ "$CS_OS" = windows ]; then
    for d in "/c/Program Files/GitHub CLI" "$(cygpath -u "${PROGRAMFILES:-C:\\Program Files}" 2>/dev/null)/GitHub CLI" "$(cygpath -u "${LOCALAPPDATA:-}" 2>/dev/null)/Programs/GitHub CLI"; do
      [ -d "$d" ] && PATH="$d:$PATH"
    done
  else
    for d in /opt/homebrew/bin /usr/local/bin /home/linuxbrew/.linuxbrew/bin "$HOME/.local/bin"; do
      [ -x "$d/gh" ] && PATH="$d:$PATH"
    done
  fi
  export PATH; hash -r 2>/dev/null
  have gh
}
# GitHub CLI on a Mac without Homebrew: GitHub's own release zip, checked with GitHub's checksum file,
# put in ~/.local/bin (no password needed)
mac_install_gh_zip() {
  local tag ver arch name base want got tmp dest="$HOME/.local/bin"
  have curl && have unzip || return 1
  tag="$(curl -fsSLI -o /dev/null -w '%{url_effective}' https://github.com/cli/cli/releases/latest)" || { cs_say "Could not reach GitHub. Check your internet connection."; return 1; }
  ver="${tag##*/v}"
  case "$ver" in ''|*[!0-9.]*) return 1 ;; esac
  case "$(uname -m 2>/dev/null)" in arm64|aarch64) arch=arm64 ;; *) arch=amd64 ;; esac
  name="gh_${ver}_macOS_${arch}.zip"
  base="https://github.com/cli/cli/releases/download/v$ver"
  want="$(curl -fsSL "$base/gh_${ver}_checksums.txt" | sed -n "s/^\([0-9a-f]\{64\}\)  *$name\$/\1/p" | head -n 1)"
  [ -n "$want" ] || return 1
  tmp="$(cs_tmpdir)" || return 1
  cs_say "Downloading GitHub CLI $ver from github.com..."
  if ! curl -fsSL "$base/$name" -o "$tmp/$name"; then rm -rf "$tmp"; return 1; fi
  got="$(cs_sha256 "$tmp/$name")"
  if [ -z "$got" ] || [ "$got" != "$want" ]; then rm -rf "$tmp"; cs_say "The downloaded file is damaged (checksum does not match), so it was NOT installed."; return 1; fi
  if ! unzip -q -o "$tmp/$name" -d "$tmp" || [ ! -f "$tmp/gh_${ver}_macOS_${arch}/bin/gh" ]; then rm -rf "$tmp"; return 1; fi
  mkdir -p "$dest" && cp "$tmp/gh_${ver}_macOS_${arch}/bin/gh" "$dest/gh" && chmod +x "$dest/gh" || { rm -rf "$tmp"; return 1; }
  rm -rf "$tmp"
  PATH="$dest:$PATH"; export PATH; hash -r 2>/dev/null
  cs_say "GitHub CLI installed in $dest"
  return 0
}
install_gh() {
  local tmp arch
  case "$CS_OS" in
    windows)
      have winget || return 1
      winget install --id GitHub.cli -e --silent --accept-package-agreements --accept-source-agreements </dev/null || true
      return 0 ;;
    macos)
      if find_brew; then brew install gh </dev/null; return $?; fi
      mac_install_gh_zip ;;
    linux)
      can_root || return 1
      case "$CS_DISTRO" in
        debian)   # GitHub's own apt repository (the distro's gh can be very old)
          have apt-get && have curl || return 1
          tmp="$(mktemp 2>/dev/null || echo "/tmp/cs-gh.$$")"
          arch="$(dpkg --print-architecture 2>/dev/null || echo amd64)"
          root_cmd mkdir -p -m 755 /etc/apt/keyrings || return 1
          curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o "$tmp" || { rm -f "$tmp"; return 1; }
          root_cmd cp "$tmp" /etc/apt/keyrings/githubcli-archive-keyring.gpg && root_cmd chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg || { rm -f "$tmp"; return 1; }
          echo "deb [arch=$arch signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > "$tmp"
          root_cmd mkdir -p -m 755 /etc/apt/sources.list.d && root_cmd cp "$tmp" /etc/apt/sources.list.d/github-cli.list || { rm -f "$tmp"; return 1; }
          rm -f "$tmp"
          root_cmd apt-get update >/dev/null 2>&1
          apt_install gh ;;
        fedora)
          have dnf || return 1
          root_cmd dnf install -y gh && return 0
          root_cmd dnf config-manager --add-repo https://cli.github.com/packages/rpm/gh-cli.repo >/dev/null 2>&1 || true
          root_cmd dnf install -y gh ;;
        arch)
          have pacman || return 1
          root_cmd pacman -S --noconfirm --needed github-cli ;;
        *) return 1 ;;
      esac ;;
    *) return 1 ;;
  esac
}

# ---- start.sh: make sure Node.js can be found ----
cs_find_node() { have node || { add_node_to_path; have node; }; }
