# Creator Studio

A personal YouTube-creator productivity tool. It runs **only on your own PC**; your data never leaves it.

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

📖 **New here? Read the step-by-step [User Guide](GUIDE.md).**

## 💾 Back up and sync your data with your own private GitHub

From inside the app folder:

```bash
./backup.sh          # merge your GitHub data into this PC, then save everything to GitHub
./backup.sh --all    # also copy the app's backups/ folder to GitHub
```

The first time, it installs the GitHub CLI if needed, opens your browser so you can log in to **your own** GitHub account, and creates a **private** repo called `creator-studio-data` there. After that, the same command works every time.

**Using a second PC?** Install Creator Studio there (Quick Install above), then run `./backup.sh` and log in to the same GitHub account. Your saved data comes into the new PC, and anything already on the new PC goes up to GitHub. **Nothing is deleted on either side.**

Your data goes only to your own private repo. Nobody else, including the app's author, can see it.
