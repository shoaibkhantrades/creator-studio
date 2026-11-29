#!/usr/bin/env bash
# Tests the cross-platform logic (OS detection, OS-specific messages, auto-install choices) WITHOUT installing anything.
# Fake `uname`, `sudo`, `apt-get`, `brew`, `winget` ... are put first in PATH and only write to a log file.
# Run from the app folder:  bash tests/test-os.sh      (also runs at the end of tests/test-scripts.sh)
# Works on Linux, macOS (bash 3.2) and Windows Git Bash. Nothing real is installed, contacted or deleted.
APP="$(cd "$(dirname "$0")/.." && pwd)"
REAL_OS="$(uname -s)"
NODE_REAL="$(command -v node)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
pass=0; bad=0
check() { if [ "$1" = 0 ]; then pass=$((pass+1)); echo "  PASS  $2"; else bad=$((bad+1)); echo "  FAIL  $2"; fi; }
ok_if() { local d="$1"; shift; if "$@" >/dev/null 2>&1; then check 0 "$d"; else check 1 "$d"; fi; }
has() { case "$1" in *"$2"*) return 0 ;; esac; return 1; }          # has "text" "needle"
lacks() { case "$1" in *"$2"*) return 1 ;; esac; return 0; }

# ---------- fake commands (they only log) ----------
STUB="$T/stub"; NSTUB="$T/nstub"; mkdir -p "$STUB" "$NSTUB" "$T/empty" "$T/w"
export STUB_LOG="$T/log" CYG_LOG="$T/cyglog"; : > "$STUB_LOG"; : > "$CYG_LOG"
mkstub() { printf '#!/usr/bin/env bash\n%s\n' "$2" > "$1/$3"; chmod +x "$1/$3"; }
mkstub "$STUB" 'if [ "$1" = -m ]; then echo "${STUB_MACHINE:-x86_64}"; else echo "${STUB_UNAME:-Linux}"; fi' uname
mkstub "$STUB" 'echo "${STUB_UID:-1000}"' id
mkstub "$STUB" 'echo "sudo $*" >> "$STUB_LOG"
case "$1" in apt-get|env|dnf|pacman|bash|brew) exec "$@" ;; esac
exit 0' sudo
for n in apt-get dnf pacman winget installer; do mkstub "$STUB" 'echo "'"$n"' $*" >> "$STUB_LOG"; exit "${STUB_FAIL:-0}"' "$n"; done
mkstub "$STUB" 'echo "brew $*" >> "$STUB_LOG"
[ "$1" = list ] && { [ -n "$STUB_BREW_HAS_NODE" ] && exit 0; exit 1; }
[ "$1" = "--prefix" ] && { echo /opt/brewstub; exit 0; }
exit 0' brew
mkstub "$STUB" 'printf "nodejs:\n  Installed: (none)\n  Candidate: %s\n" "${STUB_APT_CAND:-18.19.1+dfsg-6}"' apt-cache
mkstub "$STUB" 'echo "xcode-select $*" >> "$STUB_LOG"
if [ "$1" = -p ]; then [ -n "$STUB_CLT" ] && { echo "$STUB_CLT"; exit 0; }; exit 2; fi
exit "${STUB_FAIL:-0}"' xcode-select
# fake curl: every download gets the same small body; checksum lists (nodejs.org, GitHub) list that body's real SHA-256
mkstub "$STUB" 'echo "curl $*" >> "$STUB_LOG"
[ -n "$STUB_CURL_FAIL" ] && exit 22
out=""; url=""; weff=""
while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift ;; -w) weff=1; shift ;; http*) url="$1" ;; esac; shift; done
if [ -n "$weff" ]; then case "$url" in *releases/latest) printf "https://github.com/cli/cli/releases/tag/v2.99.0" ;; esac; exit 0; fi
if [ -n "$out" ]; then if [ -n "$STUB_BAD_DL" ]; then echo damaged > "$out"; else echo "echo downloaded-script-ran >> \"\$STUB_LOG\"" > "$out"; fi; exit 0; fi
case "$url" in
  *SHASUMS256.txt) printf "%s  node-v22.99.0-darwin-arm64.tar.gz\n%s  node-v22.99.0.pkg\n%s  node-v22.99.0-x64.msi\n" "$STUB_SUM" "$STUB_SUM" "$STUB_SUM" ;;
  *checksums.txt)  printf "%s  gh_2.99.0_linux_amd64.tar.gz\n%s  gh_2.99.0_macOS_amd64.zip\n%s  gh_2.99.0_macOS_arm64.zip\n" "$STUB_SUM" "$STUB_SUM" "$STUB_SUM" ;;
esac
exit 0' curl
# fake unzip: makes the folder layout of GitHub CLI's macOS zip
mkstub "$STUB" 'echo "unzip $*" >> "$STUB_LOG"
z=""; d="."
while [ $# -gt 0 ]; do case "$1" in -d) d="$2"; shift ;; *.zip) z="$1" ;; esac; shift; done
b="$(basename "$z" .zip)"; mkdir -p "$d/$b/bin" && printf "#!/bin/sh\necho gh-stub\n" > "$d/$b/bin/gh"' unzip
mkstub "$STUB" 'echo "cygpath $*" >> "$CYG_LOG"; exit 1' cygpath
export PATH="$STUB:$PATH"
printf '%s\n' 'echo downloaded-script-ran >> "$STUB_LOG"' > "$T/body"
if command -v shasum >/dev/null 2>&1; then STUB_SUM="$(shasum -a 256 "$T/body" | cut -d' ' -f1)"; else STUB_SUM="$(sha256sum "$T/body" | cut -d' ' -f1)"; fi
export STUB_SUM CS_XCODE_WAIT=0     # never really wait for Apple's developer tools in tests
mkdir -p "$T/clt/usr/bin" && printf '#!/bin/sh\n' > "$T/clt/usr/bin/git" && chmod +x "$T/clt/usr/bin/git"

printf 'ID=ubuntu\nID_LIKE=debian\n' > "$T/rel-ubuntu"
printf 'ID=debian\n' > "$T/rel-debian"
printf 'ID=linuxmint\nID_LIKE="ubuntu debian"\n' > "$T/rel-mint"
printf 'ID=fedora\n' > "$T/rel-fedora"
printf 'ID="rocky"\nID_LIKE="rhel centos fedora"\n' > "$T/rel-rocky"
printf 'ID=arch\n' > "$T/rel-arch"
printf 'ID=manjaro\nID_LIKE=arch\n' > "$T/rel-manjaro"
printf 'ID="opensuse-leap"\nID_LIKE="suse opensuse"\n' > "$T/rel-suse"

det() { ( export STUB_UNAME="$1" CS_OS_RELEASE="$2"; . "$APP/tools/os.sh"; detect_os; echo "$CS_OS/$CS_DISTRO/$CS_SHELL_NAME" ); }
# in_os <uname> <release-file> <commands...>: source the helpers as that OS and run commands; output = what they print
in_os() { local u="$1" r="$2"; shift 2; ( export STUB_UNAME="$u" CS_OS_RELEASE="$r"; . "$APP/tools/os.sh"; detect_os; eval "$*" ); }
logged() { has "$(cat "$STUB_LOG")" "$1"; }
reset() { : > "$STUB_LOG"; }

echo "OS detection"
[ "$(det MINGW64_NT-10.0-22631 "")" = "windows//Git Bash" ]; check $? "Git Bash (MINGW64) is Windows"
[ "$(det MSYS_NT-10.0 "")" = "windows//Git Bash" ]; check $? "MSYS is Windows"
[ "$(det Darwin "")" = "macos//Terminal" ]; check $? "Darwin is macOS"
[ "$(det Linux "$T/rel-ubuntu")" = "linux/debian/terminal" ]; check $? "Ubuntu -> debian family"
[ "$(det Linux "$T/rel-debian")" = "linux/debian/terminal" ]; check $? "Debian -> debian family"
[ "$(det Linux "$T/rel-mint")" = "linux/debian/terminal" ]; check $? "Linux Mint (ID_LIKE with quotes) -> debian family"
[ "$(det Linux "$T/rel-fedora")" = "linux/fedora/terminal" ]; check $? "Fedora -> fedora family"
[ "$(det Linux "$T/rel-rocky")" = "linux/fedora/terminal" ]; check $? "Rocky (ID_LIKE rhel) -> fedora family"
[ "$(det Linux "$T/rel-arch")" = "linux/arch/terminal" ]; check $? "Arch -> arch family"
[ "$(det Linux "$T/rel-manjaro")" = "linux/arch/terminal" ]; check $? "Manjaro (ID_LIKE arch) -> arch family"
[ "$(det Linux "$T/rel-suse")" = "linux/other/terminal" ]; check $? "openSUSE -> unknown family (manual instructions)"
[ "$(det Linux "$T/does-not-exist")" = "linux/other/terminal" ]; check $? "missing os-release -> unknown family"
[ "$(det FreeBSD "")" = "other//terminal" ]; check $? "unknown system does not crash"

echo "Node.js version check"
vt() { ( . "$APP/tools/os.sh"; ver_ge "$1" 22 13 ); }
for v in v22.13.0 v22.13.1 v22.20.4 v23.0.0 v24.1.0 v100.0.0 22.13.0-1nodesource1 2:22.14.0-1; do ok_if "$v is accepted" vt "$v"; done
for v in v22.12.9 v22.0.0 v20.19.0 v18 v9.99.0 "" abc v 18.19.1+dfsg-6ubuntu5; do vt "$v"; [ $? -ne 0 ]; check $? "'$v' is refused"; done
mkstub "$NSTUB" 'echo v20.1.0' node; ( PATH="$NSTUB:$PATH"; . "$APP/tools/os.sh"; node_ok ); [ $? -ne 0 ]; check $? "node_ok refuses a too-old node"
mkstub "$NSTUB" 'echo v22.13.0' node; ( PATH="$NSTUB:$PATH"; . "$APP/tools/os.sh"; node_ok ); check $? "node_ok accepts exactly 22.13.0"

echo "OS-aware messages"
W="Git for Windows"
[ "$(in_os MINGW64_NT "" hint_git)" = 'Please install "Git for Windows" from https://git-scm.com/download/win , then open Git Bash and run this command again.' ]; check $? "Windows Git message is exactly the old text"
[ "$(in_os MINGW64_NT "" hint_node)" = "Please install the LTS version from https://nodejs.org , close and reopen Git Bash, then run this command again." ]; check $? "Windows Node message is exactly the old text"
all_ok=0
for combo in "Darwin|" "Linux|$T/rel-ubuntu" "Linux|$T/rel-fedora" "Linux|$T/rel-arch" "Linux|$T/rel-suse" "FreeBSD|"; do
  m="$(in_os "${combo%%|*}" "${combo#*|}" 'hint_git; hint_node; hint_gh; reopen_hint')"
  for bad_word in "Git for Windows" "winget" "Git Bash" "cygpath" "explorer" "Windows"; do has "$m" "$bad_word" && { all_ok=1; echo "    (found '$bad_word' for $combo)"; }; done
done
check $all_ok "no Windows words in Mac/Linux messages (hint_git, hint_node, hint_gh)"
has "$(in_os Darwin "" hint_git)" "xcode-select --install"; check $? "Mac Git message names xcode-select"
has "$(in_os Darwin "" hint_node)" "brew install node"; check $? "Mac Node message names brew"
has "$(in_os Darwin "" reopen_hint)" "Terminal"; check $? "Mac says Terminal (not Git Bash)"
has "$(in_os Linux "$T/rel-ubuntu" hint_git)" "apt-get install"; check $? "Ubuntu Git message uses apt-get"
has "$(in_os Linux "$T/rel-fedora" hint_git)" "dnf install"; check $? "Fedora Git message uses dnf"
has "$(in_os Linux "$T/rel-arch" hint_git)" "pacman -S"; check $? "Arch Git message uses pacman"

echo "auto-install choices (fake package managers, nothing is installed)"
reset; in_os MINGW64_NT "" install_node; rc=$?
[ $rc = 0 ] && logged "winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements"; check $? "Windows: winget command is unchanged"
reset; CS_HIDE_CMDS=winget in_os MINGW64_NT "" install_node; [ $? -ne 0 ]; check $? "Windows without winget: reports it cannot (caller prints instructions)"
reset; in_os Darwin "" install_node; logged "brew install node"; check $? "macOS: brew install node"
reset; STUB_BREW_HAS_NODE=1 in_os Darwin "" install_node; logged "brew upgrade node"; check $? "macOS with old brew node: brew upgrade node"
reset; out="$(CS_HIDE_CMDS=brew in_os Darwin "" install_node)"; rc=$?; L="$(cat "$STUB_LOG")"
[ $rc = 0 ] && has "$L" "https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt" && has "$L" "https://nodejs.org/dist/latest-v22.x/node-v22.99.0.pkg" && has "$L" "sudo installer -pkg" && has "$L" "node-v22.99.0.pkg -target /"; check $? "macOS without Homebrew: downloads the official Node.js .pkg from nodejs.org and installs it"
has "$out" "Mac password" && has "$out" "nothing appears"; check $? "macOS without Homebrew: explains the password prompt"
reset; CS_NODE_MAJOR=24 CS_HIDE_CMDS=brew in_os Darwin "" install_node >/dev/null; logged "latest-v24.x"; check $? "macOS: CS_NODE_MAJOR changes the Node.js line"
reset; out="$(STUB_BAD_DL=1 CS_HIDE_CMDS=brew in_os Darwin "" install_node)"; rc=$?
[ $rc -ne 0 ] && ! logged "installer" && has "$out" "damaged"; check $? "macOS: a damaged Node.js download is NOT installed"
reset; out="$(STUB_CURL_FAIL=1 CS_HIDE_CMDS=brew in_os Darwin "" install_node)"; rc=$?
[ $rc -ne 0 ] && ! logged "installer" && has "$out" "internet"; check $? "macOS: no internet gives a clear message, nothing installed"
reset; STUB_UID=0 CS_HIDE_CMDS=brew in_os Darwin "" install_node >/dev/null; L="$(cat "$STUB_LOG")"
has "$L" "installer" && lacks "$L" "sudo "; check $? "macOS as root: installer runs without sudo"
reset; CS_HIDE_CMDS="brew curl" in_os Darwin "" install_node; rc=$?; [ $rc -ne 0 ] && [ ! -s "$STUB_LOG" ]; check $? "macOS without Homebrew and curl: nothing is run, instructions are shown"
reset; in_os Darwin "" install_git; logged "brew install git"; check $? "macOS: brew install git"
reset; CS_HIDE_CMDS=brew in_os Darwin "" install_git >/dev/null; rc=$?; [ $rc -ne 0 ] && logged "xcode-select --install"; check $? "macOS without Homebrew: asks for Apple developer tools"
reset; out="$(STUB_CLT="$T/clt" CS_HIDE_CMDS=brew in_os Darwin "" install_git)"; rc=$?
[ $rc = 0 ] && ! logged "xcode-select --install"; check $? "macOS: developer tools already there: nothing to install"
# the tools appear while we wait (fake: the folder shows up after the first check)
reset; ( sleep 3; touch "$T/clt-ready" ) &
out="$(CS_XCODE_WAIT=30 CS_HIDE_CMDS=brew in_os Darwin "" 'xcode-select() { echo "xcode-select $*" >> "$STUB_LOG"; if [ "$1" = -p ]; then [ -f "$T/clt-ready" ] && { echo "$T/clt"; return 0; }; return 2; fi; return 0; }; install_git')"; rc=$?
[ $rc = 0 ] && logged "xcode-select --install" && has "$out" "I will wait here"; check $? "macOS: waits for the Apple developer tools window, then continues by itself"
reset; STUB_APT_CAND=18.19.1+dfsg-6 in_os Linux "$T/rel-ubuntu" install_node
L="$(cat "$STUB_LOG")"
has "$L" "curl -fsSL https://deb.nodesource.com/setup_22.x" && has "$L" "downloaded-script-ran" && has "$L" "apt-get install -y nodejs"; check $? "Ubuntu with old distro Node: NodeSource setup, then apt-get install nodejs"
n1="$(grep -n 'downloaded-script-ran' "$STUB_LOG" | head -1 | cut -d: -f1)"; n2="$(grep -n 'apt-get install -y nodejs' "$STUB_LOG" | head -1 | cut -d: -f1)"
[ -n "$n1" ] && [ -n "$n2" ] && [ "$n1" -lt "$n2" ]; check $? "NodeSource is set up BEFORE nodejs is installed"
has "$L" "sudo " ; check $? "normal user: uses sudo"
reset; CS_NODE_MAJOR=24 STUB_APT_CAND=18.0.0 in_os Linux "$T/rel-ubuntu" install_node; logged "setup_24.x"; check $? "CS_NODE_MAJOR changes the NodeSource line"
reset; STUB_APT_CAND=22.14.0-1 in_os Linux "$T/rel-ubuntu" install_node; L="$(cat "$STUB_LOG")"
has "$L" "apt-get install -y nodejs" && lacks "$L" "nodesource"; check $? "Ubuntu with new enough distro Node: no NodeSource needed"
reset; STUB_UID=0 STUB_APT_CAND=18.0.0 in_os Linux "$T/rel-ubuntu" install_node; L="$(cat "$STUB_LOG")"
has "$L" "apt-get install -y nodejs" && lacks "$L" "sudo "; check $? "running as root: no sudo used"
reset; CS_HIDE_CMDS=sudo in_os Linux "$T/rel-ubuntu" install_node; rc=$?; [ $rc -ne 0 ] && [ ! -s "$STUB_LOG" ]; check $? "no root and no sudo: nothing is run, instructions are shown"
reset; CS_HIDE_CMDS=node in_os Linux "$T/rel-fedora" install_node; L="$(cat "$STUB_LOG")"
has "$L" "dnf install -y nodejs" && has "$L" "rpm.nodesource.com/setup_22.x"; check $? "Fedora: dnf first, NodeSource if still too old"
reset; in_os Linux "$T/rel-arch" install_node; logged "pacman -S --noconfirm --needed nodejs npm"; check $? "Arch: pacman -S nodejs npm"
reset; in_os Linux "$T/rel-suse" install_node; rc=$?; [ $rc -ne 0 ] && [ ! -s "$STUB_LOG" ]; check $? "unknown Linux: nothing is run, instructions are shown"
reset; in_os Linux "$T/rel-ubuntu" install_git; logged "apt-get install -y git"; check $? "Ubuntu: apt-get install git"
reset; in_os Linux "$T/rel-fedora" install_git; logged "dnf install -y git"; check $? "Fedora: dnf install git"
reset; in_os Linux "$T/rel-arch" install_git; logged "pacman -S --noconfirm --needed git"; check $? "Arch: pacman -S git"
reset; in_os MINGW64_NT "" install_gh; logged "winget install --id GitHub.cli -e --silent --accept-package-agreements --accept-source-agreements"; check $? "Windows: winget GitHub.cli command is unchanged"
reset; in_os Darwin "" install_gh; logged "brew install gh"; check $? "macOS: brew install gh"
mkdir -p "$T/home"
reset; out="$(HOME="$T/home" CS_HIDE_CMDS=brew in_os Darwin "" 'install_gh && command -v gh')"; rc=$?; L="$(cat "$STUB_LOG")"
[ $rc = 0 ] && [ -x "$T/home/.local/bin/gh" ] && has "$L" "releases/download/v2.99.0/gh_2.99.0_macOS_amd64.zip" && has "$L" "gh_2.99.0_checksums.txt" && lacks "$L" "sudo" && has "$out" "$T/home/.local/bin/gh"; check $? "macOS without Homebrew: GitHub CLI from GitHub's release zip, no password needed"
rm -rf "$T/home/.local"
reset; HOME="$T/home" STUB_MACHINE=arm64 CS_HIDE_CMDS=brew in_os Darwin "" install_gh >/dev/null; logged "gh_2.99.0_macOS_arm64.zip"; check $? "macOS Apple chip: arm64 GitHub CLI"
rm -rf "$T/home/.local"
reset; out="$(HOME="$T/home" STUB_BAD_DL=1 CS_HIDE_CMDS=brew in_os Darwin "" install_gh)"; rc=$?
[ $rc -ne 0 ] && [ ! -e "$T/home/.local/bin/gh" ] && has "$out" "damaged"; check $? "macOS: a damaged GitHub CLI download is NOT installed"
mkdir -p "$T/home/.local/bin" && printf '#!/bin/sh\n' > "$T/home/.local/bin/gh" && chmod +x "$T/home/.local/bin/gh"
HOME="$T/home" CS_HIDE_CMDS=brew in_os Darwin "" 'PATH="$STUB:/usr/bin:/bin"; find_gh'; check $? "macOS: next run finds GitHub CLI in ~/.local/bin"
rm -rf "$T/home/.local"
reset; in_os Linux "$T/rel-arch" install_gh; logged "github-cli"; check $? "Arch: pacman github-cli"
reset; in_os Linux "$T/rel-fedora" install_gh; logged "dnf install -y gh"; check $? "Fedora: dnf install gh"
reset; in_os Linux "$T/rel-ubuntu" install_gh; L="$(cat "$STUB_LOG")"
has "$L" "githubcli-archive-keyring.gpg" && has "$L" "apt-get install -y gh"; check $? "Ubuntu: GitHub's own apt repository, then apt-get install gh"

echo "scripts on a fake Mac / Linux (they stop early with the right message)"
: > "$CYG_LOG"   # (earlier Windows-only unit tests may have used cygpath on purpose)
runs() { ( cd "$T/w" && "$@" 2>&1 ); }
reset; out="$(STUB_UNAME=Darwin CS_HIDE_CMDS="git brew" runs bash "$APP/install.sh")"; rc=$?
has "$out" "xcode-select --install" && lacks "$out" "Git for Windows" && lacks "$out" "winget"; check $? "install.sh on Mac without Git: Mac instructions only"
reset; out="$(STUB_UNAME=Linux CS_OS_RELEASE="$T/rel-ubuntu" CS_HIDE_CMDS="git" runs bash "$APP/install.sh")"
has "$out" "sudo apt-get install -y git" && lacks "$out" "Git for Windows" && logged "apt-get install -y git"; check $? "install.sh on Ubuntu without Git: tries apt-get, then shows the apt command"
reset; out="$(STUB_UNAME=Darwin CS_HIDE_CMDS="node brew" runs bash "$APP/install.sh")"; rc=$?
[ $rc -ne 0 ] && logged "sudo installer -pkg" && has "$out" "Mac password" && has "$out" "did not install correctly" && lacks "$out" "winget"; check $? "install.sh on Mac without Homebrew: installs Node.js from nodejs.org by itself, then checks again"
reset; out="$(STUB_UNAME=Darwin CS_HIDE_CMDS="node brew curl" runs bash "$APP/install.sh")"; rc=$?
[ $rc -ne 0 ] && has "$out" "Homebrew is not installed" && has "$out" "https://nodejs.org" && lacks "$out" "winget"; check $? "install.sh on Mac without Node, Homebrew and curl: clear Mac instructions"
reset; out="$(STUB_UNAME=Linux CS_OS_RELEASE="$T/rel-suse" CS_HIDE_CMDS="node" runs bash "$APP/install.sh")"; rc=$?
[ $rc -ne 0 ] && has "$out" "nodesource" && lacks "$out" "winget" && [ ! -s "$STUB_LOG" ]; check $? "install.sh on unknown Linux without Node: manual instructions, nothing run"
reset; out="$(STUB_UNAME=Linux CS_OS_RELEASE="$T/rel-ubuntu" CS_HIDE_CMDS="node sudo" runs bash "$APP/install.sh")"
has "$out" "administrator rights" && lacks "$out" "winget"; check $? "install.sh on Linux without Node, root or sudo: says why"
reset; out="$(STUB_UNAME=Darwin CS_HIDE_CMDS="node" runs bash "$APP/install.sh")"
has "$out" "brew install node" && has "$out" "did not install correctly"; check $? "install.sh on Mac with Homebrew: runs brew install node, then checks again"
reset; out="$(HOME="$T/home" STUB_CURL_FAIL=1 STUB_UNAME=Darwin CS_HIDE_CMDS="gh brew" runs bash "$APP/backup.sh")"; rc=$?
[ $rc -ne 0 ] && has "$out" "could not be downloaded" && has "$out" "cli.github.com" && lacks "$out" "winget" && lacks "$out" "Git Bash"; check $? "backup.sh on Mac without gh/Homebrew and no internet: Mac instructions"
reset; out="$(STUB_UNAME=Linux CS_OS_RELEASE="$T/rel-ubuntu" CS_HIDE_CMDS="gh sudo" runs bash "$APP/backup.sh")"
has "$out" "could not be installed automatically" && lacks "$out" "winget"; check $? "backup.sh on Linux without gh/sudo: explains it"
reset; out="$(STUB_UNAME=Darwin CS_HIDE_CMDS="git brew" runs bash "$APP/backup.sh")"
has "$out" "xcode-select --install" && lacks "$out" "Git for Windows"; check $? "backup.sh on Mac without Git: Mac instructions"
# start.sh and the .command file
mkstub "$NSTUB" 'echo v20.1.0' node
reset; out="$(STUB_UNAME=Darwin PATH="$NSTUB:$PATH" runs bash "$APP/start.sh")"; rc=$?
[ $rc -ne 0 ] && has "$out" "needs v22.13 or newer" && has "$out" "install.sh | bash"; check $? "start.sh: too-old Node gives a clear message"
reset; out="$(STUB_UNAME=Darwin CS_HIDE_CMDS=node runs bash "$APP/start.sh")"; rc=$?
[ $rc -ne 0 ] && has "$out" "Node.js was not found" && has "$out" "Terminal" && lacks "$out" "Git Bash"; check $? "start.sh on Mac without Node: says Terminal, not Git Bash"
reset; out="$(STUB_UNAME=Linux PATH="$NSTUB:$PATH" runs bash "$APP/Start Creator Studio.command" < /dev/null)"; rc=$?
[ $rc -ne 0 ] && has "$out" "stopped with a problem"; check $? ".command file: shows a problem message and keeps the window until Enter"
mkstub "$NSTUB" 'if [ "$1" = "-v" ]; then echo v22.13.0; else echo "node $*" >> "$STUB_LOG"; fi' node
reset; out="$(STUB_UNAME=Darwin PATH="$NSTUB:$PATH" runs bash "$APP/Start Creator Studio.command" < /dev/null)"; rc=$?
[ $rc = 0 ] && logged "node --disable-warning=ExperimentalWarning server.js --open" && lacks "$out" "stopped"; check $? ".command file starts the server with --open (fake node)"
reset; out="$(STUB_UNAME=Linux PATH="$NSTUB:$PATH" runs bash "$APP/start.sh")"; rc=$?
[ $rc = 0 ] && logged "server.js --open"; check $? "start.sh on Linux starts the server (fake node)"

[ ! -s "$CYG_LOG" ]; check $? "no Windows-only 'cygpath' call on Mac/Linux (install.sh, backup.sh, start.sh)"
: > "$CYG_LOG"
# Windows must behave as before
reset; out="$(STUB_UNAME=MINGW64_NT CS_HIDE_CMDS="git" runs bash "$APP/install.sh")"
has "$out" 'Git is not installed. Please install "Git for Windows"' && [ ! -s "$STUB_LOG" ]; check $? "install.sh on Windows without Git: old message, no install attempt"
reset; out="$(STUB_UNAME=MINGW64_NT CS_HIDE_CMDS="node winget" runs bash "$APP/install.sh")"
has "$out" "winget is not available). Please install the LTS version from https://nodejs.org , close and reopen Git Bash, then run this command again." ; check $? "install.sh on Windows without winget: old message"
reset; out="$(STUB_UNAME=MINGW64_NT CS_HIDE_CMDS="gh winget" runs bash "$APP/backup.sh")"
has "$out" "GitHub CLI is missing and winget is not available. Install it from https://cli.github.com" ; check $? "backup.sh on Windows without winget: old message"
reset; out="$(STUB_UNAME=MINGW64_NT CS_HIDE_CMDS=node runs bash "$APP/start.sh")"
has "$out" "Git Bash" ; check $? "start.sh on Windows without Node: still says Git Bash"

echo "browser opening (server.js)"
if [ "$REAL_OS" = Linux ] || [ "$REAL_OS" = Darwin ]; then
  OPENER=xdg-open; [ "$REAL_OS" = Darwin ] && OPENER=open
  srv() { # srv <port> <path>: start the real server with the given PATH, wait for it, stop it, print its output
    local port=$1 p=$2 pid i
    PATH="$p" CS_PORT=$port CS_DATA="$T/d$port" CS_BACKUPS="$T/b$port" "$NODE_REAL" --disable-warning=ExperimentalWarning "$APP/server.js" --open > "$T/srv$port.log" 2>&1 &
    pid=$!
    for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30; do grep -q "running at" "$T/srv$port.log" 2>/dev/null && break; sleep 0.5; done
    sleep 1
    kill "$pid" >/dev/null 2>&1; wait "$pid" 2>/dev/null; cat "$T/srv$port.log"
  }
  out="$(srv 4871 "$T/empty")"
  has "$out" "Could not open the browser by itself" && has "$out" "http://localhost:4871"; check $? "no browser opener: server prints the address instead of failing silently"
  printf '#!/bin/sh\necho "opener $*" >> "$STUB_LOG"\n' > "$T/empty/$OPENER"; chmod +x "$T/empty/$OPENER"
  reset; out="$(srv 4872 "$T/empty")"
  logged "opener http://localhost:4872" && lacks "$out" "Could not open"; check $? "uses '$OPENER' with the right address when it exists"
else
  echo "  SKIP  browser opening (only checked on Linux and macOS)"
fi

echo "timeout fallback (macOS has no GNU timeout)"
sed -n '/^with_timeout()/,/^}/p' "$APP/tests/test-scripts.sh" > "$T/wt.sh"
( . "$T/wt.sh"; export CS_TEST_NO_TIMEOUT=1; with_timeout 5 true ); check $? "perl fallback: passes success through"
( . "$T/wt.sh"; export CS_TEST_NO_TIMEOUT=1; with_timeout 5 bash -c 'exit 3' ); [ $? = 3 ]; check $? "perl fallback: passes the exit code through"
( . "$T/wt.sh"; export CS_TEST_NO_TIMEOUT=1; with_timeout 1 bash -c 'sleep 7 & echo $! > "'"$T"'/pid"; wait' ); rc=$?
alive() { local st; st="$(ps -o stat= -p "$1" 2>/dev/null)"; if [ -n "$st" ]; then case "$st" in Z*) return 1 ;; esac; return 0; fi; kill -0 "$1" 2>/dev/null; }   # a zombie counts as stopped
sleep 0.5; [ $rc = 124 ] && ! alive "$(cat "$T/pid")"; check $? "perl fallback: stops slow commands AND what they started"

echo "files and line endings"
for f in install.sh start.sh backup.sh save-to-github.sh tools/os.sh "Start Creator Studio.command" tests/test-scripts.sh tests/test-os.sh; do
  ok_if "syntax ok (bash -n): $f" bash -n "$APP/$f"
  [ "$(head -c 2 "$APP/$f")" = '#!' ]; check $? "starts with #! : $f"
  ! grep -q "$(printf '\r')" "$APP/$f"; check $? "no Windows line endings (CRLF): $f"
done
# count raw bytes (awk on Git Bash reads in text mode and hides the \r, so it always looked like LF)
bat="$APP/Start Creator Studio.bat"; bat_cr=$(( $(tr -cd '\r' < "$bat" | wc -c) )); bat_lf=$(( $(tr -cd '\n' < "$bat" | wc -c) ))
[ "$bat_lf" -gt 0 ] && [ "$bat_cr" -eq "$bat_lf" ]; check $? ".bat keeps its Windows line endings (CRLF)"
grep -q '^\*\.command text eol=lf' "$APP/.gitattributes" && grep -q '^\*\.sh *text eol=lf' "$APP/.gitattributes"; check $? ".gitattributes keeps .sh and .command as LF"
a="$(sed -n '/^# >>> CS-OS-HELPERS/,/^# <<< CS-OS-HELPERS/p' "$APP/install.sh")"; b="$(sed -n '/^# >>> CS-OS-HELPERS/,/^# <<< CS-OS-HELPERS/p' "$APP/tools/os.sh")"
[ -n "$a" ] && [ "$a" = "$b" ]; check $? "helper block in install.sh is identical to tools/os.sh"
# GNU-only / Windows-only habits that break on macOS (bash 3.2, BSD tools) in the files users run
lint() { # lint <description> <regex>: no matches allowed (comment lines are ignored)
  local hits f
  hits=""; for f in install.sh start.sh backup.sh save-to-github.sh tools/os.sh "Start Creator Studio.command"; do
    hits="$hits$(grep -nE "$2" "$APP/$f" | grep -vE '^[0-9]+:[[:space:]]*#' | sed "s|^|$f:|")"
  done
  if [ -z "$hits" ]; then check 0 "no $1"; else echo "$hits" | head -3; check 1 "no $1"; fi
}
lint "sed -i (differs on macOS)" 'sed +(-[a-zA-Z]+ +)*-i'
lint "readlink -f / realpath (missing on old macOS)" 'readlink +-f|realpath'
lint "grep -P (not on macOS)" 'grep +(-[a-zA-Z]+ +)*-[a-zA-Z]*P'
lint "date -d (GNU only)" 'date +(-[a-zA-Z]+ +)*-d '
lint "stat -c / xargs -r / sort -V / cp --  (GNU only)" 'stat +-c|xargs +-r|sort +-V|cp +--|ls +--|mv +--'
lint "echo -e / sed -r (not portable)" 'echo +-e|sed +-r'
lint "bash 4+ features (declare -A, mapfile, \${x,,}, |&, &>)" 'declare +-A|mapfile|readarray|\$\{[a-zA-Z_]+(,,|\^\^)\}|\|&|[^>&]&>[^>]'
lint "GNU 'timeout' (not on macOS)" '(^|[ (;|&])timeout +[0-9]'
# executable bit inside git (needed on macOS/Linux; Windows cannot set it with chmod)
if git -C "$APP" rev-parse --git-dir >/dev/null 2>&1; then
  for f in install.sh start.sh backup.sh save-to-github.sh "Start Creator Studio.command" tests/test-scripts.sh tests/test-os.sh; do
    mode="$(git -C "$APP" ls-files -s -- "$f" 2>/dev/null | cut -d' ' -f1)"
    if [ -z "$mode" ]; then echo "  SKIP  git executable bit for $f (not added to git yet)"
    else [ "$mode" = 100755 ]; check $? "git has the executable bit for $f (fix: git update-index --chmod=+x \"$f\")"; fi
  done
fi

echo; echo "$pass passed, $bad failed"; [ "$bad" = 0 ]
