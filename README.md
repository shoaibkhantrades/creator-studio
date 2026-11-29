# Creator Studio

A personal YouTube-creator productivity tool. It runs **only on your own computer**; your data never leaves it.

Works on **Windows**, **macOS** and **Linux**. Pick your system below.

📖 **New here? Read the step-by-step [User Guide](GUIDE.md).** It has a full section for each system, with a troubleshooting table.

---

## ⚡ Quick Install (Windows)

Open **Git Bash inside the folder where you want Creator Studio** (in Windows Explorer: open the folder, right-click empty space, **Open Git Bash here**), paste this one line, press Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash
```

**What this does:**
1. Checks that Git is installed (if not, it tells you where to get "Git for Windows").
2. Checks for Node.js 22.13 or newer and installs it automatically if needed.
3. Downloads Creator Studio **into that folder** (if the folder already has other files, it makes a `creator-studio` subfolder instead). If you run it again inside the app folder, it updates the app.
4. Opens Creator Studio in your browser.

Running the line again later simply updates the app and opens it. Your data is never touched.

**Open it again later (no reinstall):**
```bash
./start.sh
```
(from inside the app folder), or double-click `Start Creator Studio.bat` in that folder.

---

## 🍎 Quick Install (macOS)

Open **Terminal** (press Cmd + Space, type `Terminal`, press Enter). Make a folder for the app and go into it, then paste the install line:

```bash
mkdir -p ~/CreatorStudio && cd ~/CreatorStudio
curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash
```

**What this does:**
1. Checks for Git. If it is missing, it uses Homebrew if you have it; otherwise macOS opens a window that offers to install Apple's developer tools (they include Git). Click **Install**; the installer waits and carries on by itself.
2. Checks for Node.js 22.13 or newer. If it is missing or too old, it installs it: with **Homebrew** (`brew install node`) if you have it, otherwise it downloads the official macOS installer from nodejs.org, checks it, and installs it. macOS asks for your Mac login password (nothing shows while you type; that is normal).
3. Downloads Creator Studio into that folder (or updates it if it is already there).
4. Opens Creator Studio in your browser.

**Open it again later:**
```bash
./start.sh
```
(from inside the app folder), or **double-click `Start Creator Studio.command`** in Finder.

---

## 🐧 Quick Install (Linux)

Open a terminal. You need `curl` to run the line (most systems have it; if not: `sudo apt-get install -y curl` on Ubuntu/Debian, `sudo dnf install -y curl` on Fedora, `sudo pacman -S curl` on Arch). Then:

```bash
mkdir -p ~/CreatorStudio && cd ~/CreatorStudio
curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash
```

**What this does:**
1. Checks for Git and installs it if needed (apt on Ubuntu/Debian/Mint, dnf on Fedora/RHEL, pacman on Arch). It may ask for your password (sudo).
2. Checks for Node.js 22.13 or newer. If your system's Node.js is older, it installs a current one from NodeSource (Ubuntu/Debian/Fedora) or pacman (Arch).
3. Downloads Creator Studio into that folder (or updates it).
4. Opens Creator Studio in your browser. (On a computer without a screen, it prints the address `http://localhost:4787` for you to open.)

Other Linux types (openSUSE, Alpine, and so on): install Git and Node.js 22.13 or newer yourself, then run the line. The installer tells you this if it cannot do it for you.

**Open it again later:**
```bash
./start.sh
```
(from inside the app folder).

---

## 💾 Back up and sync your data with your own private GitHub

Same on every system. From inside the app folder:

```bash
./backup.sh          # merge your GitHub data into this computer, then save everything to GitHub
./backup.sh --all    # also copy the app's backups/ folder to GitHub
```

The first time, it installs the GitHub CLI if needed (Windows: winget. macOS: Homebrew, or a download from GitHub if you have no Homebrew. Ubuntu/Debian: GitHub's apt repository. Fedora: dnf. Arch: pacman), opens your browser so you can log in to **your own** GitHub account, and creates a **private** repo called `creator-studio-data` there. After that, the same command works every time. If it cannot install the GitHub CLI for you, it tells you exactly where to get it.

**Using a second computer?** Install Creator Studio there (Quick Install above), then run `./backup.sh` and log in to the same GitHub account. Your saved data comes into the new computer, and anything already on it goes up to GitHub. **Nothing is deleted on either side.** (Windows, Mac and Linux computers can share the same data.)

Your data goes only to your own private repo. Nobody else, including the app's author, can see it.

---

## 🧪 Tests (for developers)

```bash
node --disable-warning=ExperimentalWarning test-api.js
node --disable-warning=ExperimentalWarning tests/test-sync.js
bash tests/test-scripts.sh        # also runs tests/test-os.sh (OS detection and auto-install logic)
```

The tests use fake GitHub and fake package managers. They never touch your real data and never install anything.
