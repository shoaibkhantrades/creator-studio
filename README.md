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

## 💾 Back up your data to your own private GitHub

From inside the app folder:

```bash
./backup.sh          # saves a JSON export of your ideas, documents and settings
./backup.sh --all    # also saves the app's backups/ folder
```

The first time, it installs the GitHub CLI if needed, opens your browser so you can log in to **your own** GitHub account, and creates a **private** repo called `creator-studio-data` there. After that, the same command saves your latest data in one step (and does nothing if nothing changed).

Your data goes only to your own private repo. Nobody else, including the app's author, can see it.
