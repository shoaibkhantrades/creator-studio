# Creator Studio: User Guide (Windows, macOS, Linux)

Creator Studio runs **only on your own computer**. Your ideas and documents are stored in a folder on your computer. Nobody else can see them.

**Jump to your system:** [Windows](#part-1-windows) · [macOS](#part-2-macos) · [Linux](#part-3-linux) · [Same on every system](#part-4-same-on-every-system)

The install line is the same everywhere:

```bash
curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash
```

---

# Part 1: Windows

## 1. Before you start (one time)

Install **Git for Windows** from https://git-scm.com/download/win (keep all default options). This gives you **Git Bash**, the black terminal window used below.

## 2. Install Creator Studio

1. Make or choose a folder where you want the app (for example `D:\Apps\CreatorStudio`). An empty folder is best.
2. Open that folder in Windows Explorer, right-click empty space, choose **Open Git Bash here**. (Windows 11: right-click, then **Show more options**, then **Open Git Bash here**.)
3. Copy the install line above, paste it into the window (right-click, Paste), press Enter.
4. Wait. It checks Git, installs Node.js if needed (about a minute, Windows may ask for permission), downloads the app, and opens it in your browser.
5. Creator Studio opens at **http://localhost:4787**.

**Where are the files?** Right in the folder where you opened Git Bash. If that folder is empty, the app files go directly into it. If it already has other files, the installer makes a `creator-studio` subfolder inside it instead, so nothing of yours is touched. When it finishes, it prints the exact folder.

**Keep the Git Bash window open while you work.** To stop the app, press **Ctrl + C** in that window or close it.

## 3. Open it again later

Either:
- Open the app folder, right-click, **Open Git Bash here**, and run: `./start.sh`
- Or just double-click **Start Creator Studio.bat** in the app folder

Tip: right-click `Start Creator Studio.bat` and choose Send to > Desktop to make a shortcut.

## 4. Get updates

Open Git Bash inside the app folder and run the install line from step 2 again. It updates the app and opens it. Your data is never touched.

## 5. Back up and sync your data with your own GitHub (optional)

You need a free GitHub account (https://github.com/signup). Your data goes to a **private** repo on **your** account that only you can see.

1. Open Git Bash inside the app folder and run:
```bash
./backup.sh
```
2. First time only: it installs GitHub CLI if needed (with winget), then shows a short code and opens your browser. Paste the code, log in to your GitHub, and approve.
3. It creates a private repo named `creator-studio-data` and saves your data there.

From then on, run `./backup.sh` whenever you want to save. If nothing changed, it says so and does nothing.

To also save the app's own `backups/` folder: `./backup.sh --all`

## 6. If something goes wrong (Windows)

| Problem | What to do |
|---|---|
| "Git is not installed" | Install Git for Windows (step 1), reopen Git Bash, run again. |
| "Could not install Node.js" | Install the LTS version from https://nodejs.org, **close and reopen Git Bash**, run the install line again. |
| "Node.js was not found" right after installing | Close Git Bash and open it again, then retry. |
| "Port 4787 is busy" | Creator Studio may already be running. Check your browser at http://localhost:4787. |
| "GitHub CLI is missing and winget is not available" | Install it from https://cli.github.com, close and reopen Git Bash, run `./backup.sh` again. |
| Backup login did not finish | Run `./backup.sh` again. |
| Sync stopped with a problem | Read the message, fix it, run `./backup.sh` again. Your data on this PC is not lost. |
| "repo is PUBLIC" | Make `creator-studio-data` private on GitHub, then run again. |

---

# Part 2: macOS

## 1. Before you start (one time)

Nothing is required first. The installer installs Git and Node.js for you, with or without **Homebrew** (https://brew.sh):

- **Git:** with Homebrew it runs `brew install git`. Without Homebrew, macOS opens a window to install Apple's developer tools (they include Git). Click **Install**; the installer waits and then carries on by itself.
- **Node.js:** with Homebrew it runs `brew install node`. Without Homebrew, it downloads the official macOS installer from nodejs.org, checks that the file is not damaged, and installs it. macOS asks for **your Mac password** (the one you use to log in). Nothing appears on the screen while you type it. That is normal: type it and press Enter.

You will use the **Terminal** app: press **Cmd + Space**, type `Terminal`, press Enter.

## 2. Install Creator Studio

1. Make a folder and go into it. Paste this in Terminal and press Enter (you can use another folder name):
```bash
mkdir -p ~/CreatorStudio && cd ~/CreatorStudio
```
2. Paste the install line from the top of this guide and press Enter.
3. Wait. It checks Git and Node.js, downloads the app, and opens it in your browser.
   - If a window asks to install **developer tools**, click **Install** and wait. The installer continues by itself when it is done (this can take 5 to 15 minutes).
   - If it asks for a **Password**, type your Mac login password (nothing shows while you type) and press Enter. This is for installing Node.js.
4. Creator Studio opens at **http://localhost:4787**.

**Where are the files?** In the folder where you ran the line (here `~/CreatorStudio`). If that folder already has other files, the installer makes a `creator-studio` subfolder inside it. When it finishes, it prints the exact folder. To see it in Finder: `open ~/CreatorStudio`.

**Keep the Terminal window open while you work.** To stop the app, press **Ctrl + C** in that window.

## 3. Open it again later

Either:
- Double-click **Start Creator Studio.command** in the app folder (in Finder).
- Or open Terminal, go to the app folder (`cd ~/CreatorStudio`), and run: `./start.sh`

If double-click says "permission denied", run this once in the app folder: `chmod +x "Start Creator Studio.command"`.
If macOS says the file "cannot be opened because it is from an unidentified developer" (this only happens if you downloaded the app as a zip file instead of using the install line), right-click the file, choose **Open**, then **Open** again.

Tip: drag `Start Creator Studio.command` to your Dock or make an alias for it on the Desktop.

## 4. Get updates

Open Terminal, go to the app folder (`cd ~/CreatorStudio`) and run the install line again. It updates the app and opens it. Your data is never touched.

## 5. Back up and sync your data with your own GitHub (optional)

You need a free GitHub account (https://github.com/signup). Your data goes to a **private** repo on **your** account that only you can see.

1. In Terminal, go to the app folder and run:
```bash
./backup.sh
```
2. First time only: it installs GitHub CLI if needed (with Homebrew if you have it; otherwise it downloads it from GitHub into `~/.local/bin`, no password needed), then shows a short code and opens your browser. Paste the code, log in to your GitHub, and approve.
3. It creates a private repo named `creator-studio-data` and saves your data there.

From then on, run `./backup.sh` whenever you want to save. If nothing changed, it says so and does nothing.

To also save the app's own `backups/` folder: `./backup.sh --all`

## 6. If something goes wrong (macOS)

| Problem | What to do |
|---|---|
| A window asks to install developer tools | Click **Install** and wait. The installer continues by itself when it is done. If it says it stopped waiting (after 30 minutes), run the install line again when the install has finished. |
| You want to use the `gh` command yourself in Terminal | `./backup.sh` finds it by itself. If you installed it without Homebrew it is in `~/.local/bin`; run it as `~/.local/bin/gh`. |
| "Git is not installed" | Run `xcode-select --install` (or `brew install git`), then close and reopen Terminal and run the install line again. |
| "Node.js did not install correctly" or the password was refused | Check your internet, run the install line again and type your Mac login password carefully. If your Mac account is not an administrator, install Node.js LTS from https://nodejs.org yourself, **close and reopen Terminal**, then run the install line again. |
| "Could not install Node.js automatically" | Install Node.js LTS from https://nodejs.org, **close and reopen Terminal**, run the install line again. |
| "Node.js was not found" right after installing | Close Terminal and open it again, then retry. |
| Double-click on the `.command` file: "permission denied" | Run `chmod +x "Start Creator Studio.command"` in the app folder. |
| "cannot be opened because it is from an unidentified developer" | Right-click the file, choose **Open**, then **Open**. |
| The browser did not open | Open http://localhost:4787 yourself. |
| "Port 4787 is busy" | Creator Studio may already be running. Check your browser at http://localhost:4787. |
| "GitHub CLI is missing and could not be downloaded automatically" | Install GitHub CLI from https://cli.github.com, close and reopen Terminal, run `./backup.sh` again. |
| `./start.sh: Permission denied` | Run it as `bash start.sh` instead. |
| Backup login did not finish | Run `./backup.sh` again. |
| Sync stopped with a problem | Read the message, fix it, run `./backup.sh` again. Your data on this Mac is not lost. |
| "repo is PUBLIC" | Make `creator-studio-data` private on GitHub, then run again. |

---

# Part 3: Linux

The installer knows Ubuntu, Debian and Linux Mint (apt), Fedora and Rocky/Alma (dnf), Arch and Manjaro (pacman). Other types need a little manual help (see the table at the end of this part).

## 1. Before you start (one time)

You need **curl** to run the install line. Most systems already have it. If not:

- Ubuntu / Debian / Mint: `sudo apt-get install -y curl`
- Fedora: `sudo dnf install -y curl`
- Arch: `sudo pacman -S curl`

Git and Node.js are installed for you by the installer (it may ask for your password, because installing software needs `sudo`). If your system's Node.js is older than 22.13, the installer adds a current one from NodeSource.

## 2. Install Creator Studio

1. Open a terminal (often **Ctrl + Alt + T**). Make a folder and go into it:
```bash
mkdir -p ~/CreatorStudio && cd ~/CreatorStudio
```
2. Paste the install line from the top of this guide and press Enter.
3. Wait. It checks Git and Node.js (installing them if needed), downloads the app, and opens it in your browser.
4. Creator Studio opens at **http://localhost:4787**. If your computer has no browser or no screen (a server, for example), it prints the address. Open it from another browser or use the address shown.

**Where are the files?** In the folder where you ran the line (here `~/CreatorStudio`). If that folder already has other files, the installer makes a `creator-studio` subfolder inside it. When it finishes, it prints the exact folder.

**Keep the terminal window open while you work.** To stop the app, press **Ctrl + C**.

## 3. Open it again later

Open a terminal, go to the app folder and run:

```bash
cd ~/CreatorStudio
./start.sh
```

(You can also run `./"Start Creator Studio.command"`; it does the same thing.)

## 4. Get updates

Open a terminal, go to the app folder and run the install line again. It updates the app and opens it. Your data is never touched.

## 5. Back up and sync your data with your own GitHub (optional)

You need a free GitHub account (https://github.com/signup). Your data goes to a **private** repo on **your** account that only you can see.

1. In a terminal, go to the app folder and run:
```bash
./backup.sh
```
2. First time only: it installs GitHub CLI if needed (Ubuntu/Debian: from GitHub's own apt repository; Fedora: dnf; Arch: pacman; it asks for your password). Then it shows a short code and a web address. Open the address (it opens by itself if you have a browser), paste the code, log in to your GitHub, and approve.
3. It creates a private repo named `creator-studio-data` and saves your data there.

From then on, run `./backup.sh` whenever you want to save. If nothing changed, it says so and does nothing.

To also save the app's own `backups/` folder: `./backup.sh --all`

## 6. If something goes wrong (Linux)

| Problem | What to do |
|---|---|
| `curl: command not found` | Install curl (step 1), then run the install line again. |
| It asks for a password | Normal. It needs `sudo` to install Git, Node.js or GitHub CLI. Type your login password (nothing shows while you type) and press Enter. |
| "needs administrator rights, and neither root nor sudo is available" | Run it from an account that can use `sudo`, or install Git and Node.js 22.13+ yourself, then run the install line again. |
| "your Linux type is not one I know how to set up" (openSUSE, Alpine, ...) | Install Git and Node.js 22.13 or newer yourself (see https://nodejs.org/en/download), open a new terminal, run the install line again. |
| "Node.js did not install correctly" or Node.js is still too old | Run `node -v`. If it is below v22.13, install a newer one from https://nodejs.org/en/download, open a new terminal, run the install line again. |
| "Git is not installed" | Install Git with the command the message shows (for example `sudo apt-get install -y git`), then run the install line again. |
| The browser did not open | Open http://localhost:4787 yourself. |
| "Port 4787 is busy" | Creator Studio may already be running. Check your browser at http://localhost:4787. |
| `./start.sh: Permission denied` | Run it as `bash start.sh` instead. |
| "GitHub CLI is missing and could not be installed automatically" | Install it from https://github.com/cli/cli#installation, open a new terminal, run `./backup.sh` again. |
| Backup login did not finish | Run `./backup.sh` again. |
| Sync stopped with a problem | Read the message, fix it, run `./backup.sh` again. Your data on this computer is not lost. |
| "repo is PUBLIC" | Make `creator-studio-data` private on GitHub, then run again. |

---

# Part 4: Same on every system

## Using a second computer (or a new one)

You can mix Windows, Mac and Linux: the saved data is the same on all of them.

1. Install Creator Studio on the new computer (Part 1, 2 or 3, step 2).
2. Open the terminal (Git Bash on Windows) inside the new app folder and run `./backup.sh`.
3. Log in to the **same GitHub account**.
4. It joins your existing `creator-studio-data` repo. Your saved ideas and documents come into this computer, and anything already on this computer goes up to GitHub.
5. If Creator Studio is open in your browser, refresh the page.

**What to know:**
- **Nothing is deleted.** The two sides are merged. If the same idea or document was edited on both computers, the most recent edit wins. The older copy is not thrown away: it is saved in a `conflicts/` folder in your private data repo, and the sync tells you when that happens.
- Before changing anything, it saves a safety copy of this computer's data in the `backups/` folder (named `..._before-sync.db`).
- Ideas can only be archived in Creator Studio, so they always stay. A **document you delete** on one computer comes back from the other computer at the next sync.
- Run `./backup.sh` on computer 1 before switching to computer 2, and again when you finish on computer 2, so each one has the latest.

## Where is my data?

In the app folder: `data/` (your database) and `backups/` (automatic copies). These are never uploaded to the Creator Studio source code repo.
