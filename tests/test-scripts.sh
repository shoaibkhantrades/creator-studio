#!/usr/bin/env bash
# Tests install.sh, backup.sh and save-to-github.sh with a FAKE GitHub (local bare repos) and a fake `gh`.
# Nothing real is contacted. Run from the app folder:  bash tests/test-scripts.sh
# Works on Linux, macOS (bash 3.2) and Windows Git Bash. At the end it also runs tests/test-os.sh (OS detection + auto-install logic).
APP="$(cd "$(dirname "$0")/.." && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
if command -v cygpath >/dev/null 2>&1; then APPW="$(cygpath -m "$APP")"; TW="$(cygpath -m "$T")"; else APPW="$APP"; TW="$T"; fi
pass=0; bad=0
check() { if [ "$1" = 0 ]; then pass=$((pass+1)); echo "  PASS  $2"; else bad=$((bad+1)); echo "  FAIL  $2"; fi; }
ok_if() { local d="$1"; shift; if "$@" >/dev/null 2>&1; then check 0 "$d"; else check 1 "$d"; fi; }

# `git init -b main` needs Git 2.28+; this works on older Git too (the last argument is the folder)
ginit() { local d="${!#}"; git init -q "$@" && git -C "$d" symbolic-ref HEAD refs/heads/main; }
# `timeout` is GNU-only (not on macOS). Fallbacks: gtimeout (Homebrew coreutils), then perl (always on macOS).
# Set CS_TEST_NO_TIMEOUT=1 to force the perl fallback.
with_timeout() {
  local secs=$1; shift
  if [ -z "${CS_TEST_NO_TIMEOUT:-}" ] && command -v timeout >/dev/null 2>&1; then timeout "$secs" "$@"
  elif [ -z "${CS_TEST_NO_TIMEOUT:-}" ] && command -v gtimeout >/dev/null 2>&1; then gtimeout "$secs" "$@"
  else perl -e 'my $t=shift; my $pid=fork(); if(!$pid){ setpgrp(0,0); exec @ARGV or exit 127 } $SIG{ALRM}=sub{ kill "TERM", -$pid; waitpid($pid,0); exit 124 }; alarm $t; waitpid($pid,0); exit($? >> 8)' "$secs" "$@"
  fi
}

# ---- fake GitHub ----
mkdir -p "$T/gh/state" "$T/bin" "$T/srcrepo"
ginit --bare "$T/gh/app.git"; ginit --bare "$T/gh/data.git"
( cd "$APP" && tar cf - --exclude=data --exclude=backups --exclude=.git --exclude=tests . ) | ( cd "$T/srcrepo" && tar xf - )
( cd "$T/srcrepo" && ginit . && git add -A && git -c user.name=t -c user.email=t@t commit -qm app && git push -q "$T/gh/app.git" main )
cat > "$T/gitconfig" <<CFG
[url "$T/gh/app.git"]
	insteadOf = https://github.com/shoaibkhantrades/creator-studio.git
[url "$T/gh/data.git"]
	insteadOf = https://github.com/tester/creator-studio-data
[user]
	name = T
	email = t@example.com
[init]
	defaultBranch = main
CFG
cat > "$T/bin/gh" <<GH
#!/usr/bin/env bash
S="$T/gh/state"
case "\$1 \$2" in
  "auth status") [ -f \$S/loggedin ] ;;
  "auth login") touch \$S/loggedin ;;
  "auth setup-git") exit 0 ;;
  "api user") echo tester ;;
  "repo view") [ -f \$S/repo_exists ] || exit 1; if [[ "\$*" == *isPrivate* ]]; then [ -f \$S/public ] && echo false || echo true; fi ;;
  "repo create") [[ "\$*" == *--private* ]] || touch \$S/public; touch \$S/repo_exists ;;
  "repo clone") git clone -q "https://github.com/\$3" "\$4" ;;
  *) echo "unhandled gh \$*" >&2; exit 9 ;;
esac
GH
chmod +x "$T/bin/gh"; touch "$T/gh/state/loggedin" "$T/gh/state/repo_exists"
export GIT_CONFIG_GLOBAL="$T/gitconfig" GIT_CONFIG_NOSYSTEM=1 PATH="$T/bin:$PATH"

# ================= install.sh =================
inst() { ( cd "$1" && CS_PORT=$2 with_timeout 6 bash "$APP/install.sh" >"$1.log" 2>&1 ); }
echo "install.sh"
mkdir "$T/i1"; inst "$T/i1" 4831
ok_if "empty folder: installed right there" test -f "$T/i1/server.js" -a -d "$T/i1/.git"
ok_if "empty folder: app started (database created)" test -f "$T/i1/data/creator-studio.db"
inst "$T/i1" 4831
ok_if "re-run in app folder: updates, keeps data" grep -q "Up to date" "$T/i1.log"
ok_if "re-run: data file still there" test -f "$T/i1/data/creator-studio.db"
mkdir "$T/i2" && echo keep > "$T/i2/notes.txt"; inst "$T/i2" 4832
ok_if "non-empty folder: uses creator-studio subfolder, other files untouched" test -f "$T/i2/creator-studio/server.js" -a "$(cat "$T/i2/notes.txt")" = keep
mkdir "$T/i3 with space"; inst "$T/i3 with space" 4833
ok_if "folder name with spaces works" test -f "$T/i3 with space/server.js"
mkdir "$T/i4"; ( cd "$T/i4" && git init -q && echo mine > server.js && git add . && git commit -qm x )
inst "$T/i4" 4834
ok_if "FIX: someone else's repo that has a server.js is NOT treated as Creator Studio" test -f "$T/i4/creator-studio/server.js" -a "$(cat "$T/i4/server.js")" = mine

# ================= backup.sh (two PCs) =================
echo "backup.sh"
mkpc() { rm -rf "$T/$1" "$T/h$1"; mkdir -p "$T/h$1"; ( cd "$APP" && tar cf - --exclude=data --exclude=backups --exclude=.git --exclude=tests . ) | ( mkdir "$T/$1" && cd "$T/$1" && tar xf - ); }
bk() { local pc=$1 port=$2; shift 2; ( cd "$T/$pc" && HOME="$T/h$pc" CS_PORT=$port bash backup.sh "$@" 2>&1 ); }
dbq() { node --disable-warning=ExperimentalWarning -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[1],{readOnly:true});for(const r of d.prepare(process.argv[2]).all())console.log(Object.values(r).join('|'))" "$1" "$2"; }
mkidea() { node --disable-warning=ExperimentalWarning -e "
const {DatabaseSync}=require('node:sqlite');const fs=require('fs');fs.mkdirSync('$TW/$1/data',{recursive:true});
const d=new DatabaseSync('$TW/$1/data/creator-studio.db');
d.exec(fs.readFileSync('$APPW/server.js','utf8').match(/const MIGRATIONS = \[\s*\`([\s\S]*?)\`\s*\];/)[1]);
const n=new Date().toISOString();const r=d.prepare('insert into ideas(title,created_at,updated_at) values(?,?,?)').run('$2',n,n);
d.prepare('insert into documents(idea_id,type,title,content,created_at,updated_at) values(?,?,?,?,?,?)').run(Number(r.lastInsertRowid),'Script','Script','<p>$2 text</p>',n,n);d.exec('PRAGMA user_version=1');"; }
mkpc p1; mkpc p2; mkidea p1 "Idea one"; sleep 0.05; mkidea p2 "Idea two"
out=$(bk p1 4841); echo "$out" | grep -q "Saved to GitHub"; check $? "PC1 first run saves to GitHub"
n1=$(git -C "$T/gh/data.git" rev-list --count main)
bk p1 4841 >/dev/null; bk p1 4841 >/dev/null
[ "$(git -C "$T/gh/data.git" rev-list --count main)" = "$n1" ]; check $? "repeated runs create no extra commits"
bk p2 4842 >/dev/null; bk p1 4841 >/dev/null; bk p2 4842 >/dev/null
[ "$(dbq "$T/p1/data/creator-studio.db" 'select count(*) from ideas')" = 2 -a "$(dbq "$T/p2/data/creator-studio.db" 'select count(*) from ideas')" = 2 ]; check $? "two PCs converge to 2 ideas each (ids collided, nothing lost)"
n2=$(git -C "$T/gh/data.git" rev-list --count main); bk p1 4841 >/dev/null; bk p2 4842 >/dev/null
[ "$(git -C "$T/gh/data.git" rev-list --count main)" = "$n2" ]; check $? "converged PCs: still no extra commits"
git -C "$T/gh/data.git" ls-tree -r --name-only main | grep -qE '\.db$|^data/'; [ $? -ne 0 ]; check $? "no .db / data files in the data repo (only the JSON)"
touch "$T/gh/state/public"; bk p1 4841 | grep -q "PUBLIC"; check $? "PUBLIC data repo is refused"; rm "$T/gh/state/public"

# --- FIX: first push fails on a brand-new repo ---
rm -rf "$T/gh/data.git" && ginit --bare "$T/gh/data.git"
printf '#!/bin/sh\nexit 1\n' > "$T/gh/data.git/hooks/pre-receive"; chmod +x "$T/gh/data.git/hooks/pre-receive"
mkpc p3; mkidea p3 "Idea three"
out=$(bk p3 4843); echo "$out" | grep -q "Could not upload"; check $? "failed upload is reported as a problem"
rm "$T/gh/data.git/hooks/pre-receive"
out=$(bk p3 4843); echo "$out" | grep -q "Saved to GitHub"; check $? "FIX: after a failed first push, the next run really uploads (was: 'already has everything')"
[ "$(git -C "$T/gh/data.git" rev-list --count main 2>/dev/null)" -ge 1 ]; check $? "FIX: remote really has the commit now"

# --- FIX: offline must not claim success ---
mv "$T/gh/data.git" "$T/gh/data.off"
out=$(bk p3 4843); echo "$out" | grep -q "Could not reach GitHub"; check $? "FIX: unreachable GitHub is reported (was: 'already has everything')"
mv "$T/gh/data.off" "$T/gh/data.git"

# --- FIX: crash left a damaged file in the working copy ---
: > "$T/hp3/.creator-studio-backup/creator-studio-sync.json"
out=$(bk p3 4843); echo "$out" | grep -q "PROBLEM"; [ $? -ne 0 ]; check $? "FIX: damaged leftover file in the backup folder heals itself"
export GIT_SSH_COMMAND="ssh -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"; unset SSH_ASKPASS
# --- FIX: gh set to ssh protocol ---
git -C "$T/hp3/.creator-studio-backup" remote set-url origin git@github.com:tester/creator-studio-data.git
out=$(bk p3 4843); echo "$out" | grep -q "points to"; [ $? -ne 0 ]; check $? "FIX: ssh-style origin URL is accepted"
git -C "$T/hp3/.creator-studio-backup" remote set-url origin https://github.com/someone/else
out=$(bk p3 4843); echo "$out" | grep -q "points to"; check $? "a wrong origin is still refused"

# ================= save-to-github.sh (public repo guard) =================
echo "save-to-github.sh"
rm -rf "$T/pub" && mkdir "$T/pub" && cp "$APP/save-to-github.sh" "$T/pub/" && printf 'data/\nbackups/\n' > "$T/pub/.gitignore"   # an OLD .gitignore, to prove the guard works on its own
( cd "$T/pub" && ginit . && git add -A && git commit -qm init && git remote add origin "$T/gh/app.git" )
cp "$T/p1/data/creator-studio.db" "$T/pub/my-copy.db"; echo '{}' > "$T/pub/creator-studio-export_2026.json"; echo '{}' > "$T/pub/creator-studio-sync.json"
( cd "$T/pub" && bash save-to-github.sh >"$T/pub.log" 2>&1 ); rc=$?
[ $rc -ne 0 ] && grep -q STOPPED "$T/pub.log" && ! git -C "$T/pub" log --oneline | grep -q Update; check $? "FIX: guard STOPS the push when personal data files would be published"
ok_if "guard deleted nothing and un-staged everything" test -f "$T/pub/my-copy.db" -a -f "$T/pub/creator-studio-export_2026.json" -a -z "$(git -C "$T/pub" diff --cached --name-only)"
cp "$APP/.gitignore" "$T/pub/.gitignore"
git -C "$T/pub" check-ignore -q my-copy.db; check $? ".gitignore covers *.db"
git -C "$T/pub" check-ignore -q creator-studio-export_2026.json; check $? ".gitignore covers export JSON"


# ================= extra checks for the new cross-platform logic =================
echo "cross-platform: tools/os.sh, .command file, line endings"
bash "$APP/tests/test-os.sh"; check $? "all OS tests (tests/test-os.sh) pass"

echo; echo "$pass passed, $bad failed"; [ "$bad" = 0 ]
