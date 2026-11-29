# Creator Studio: User Guide (Windows)

Creator Studio runs **only on your own PC**. Your ideas and documents are stored in a folder on your computer. Nobody else can see them.

## 1. Before you start (one time)

Install **Git for Windows** from https://git-scm.com/download/win (keep all default options). This gives you **Git Bash**, the black terminal window used below.

## 2. Install Creator Studio

1. Press the Windows key, type **Git Bash**, press Enter.
2. Copy this line, paste it into the window (right-click, Paste), press Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/shoaibkhantrades/creator-studio/main/install.sh | bash
```

3. Wait. It checks Git, installs Node.js if needed (about a minute, Windows may ask for permission), downloads the app, and opens it in your browser.
4. Creator Studio opens at **http://localhost:4787**.

**Keep the Git Bash window open while you work.** To stop the app, press **Ctrl + C** in that window or close it.

## 3. Open it again later

Either:
- Open Git Bash and run: `bash ~/creator-studio/start.sh`
- Or open the `creator-studio` folder (in your user folder) and double-click **Start Creator Studio.bat**

Tip: right-click `Start Creator Studio.bat` and choose Send to > Desktop to make a shortcut.

## 4. Get updates

Run the install line from step 2 again. It updates the app and opens it. Your data is never touched.

## 5. Back up your data to your own GitHub (optional)

You need a free GitHub account (https://github.com/signup). Backups go to a **private** repo on **your** account that only you can see.

1. Open Git Bash and run:
```bash
cd ~/creator-studio
./backup.sh
```
2. First time only: it installs GitHub CLI if needed, then shows a short code and opens your browser. Paste the code, log in to your GitHub, and approve.
3. It creates a private repo named `creator-studio-data` and saves your data there.

From then on, run `./backup.sh` whenever you want to save. If nothing changed, it says so and does nothing.

To also save the app's own `backups/` folder: `./backup.sh --all`

## 6. Where is my data?

In the `creator-studio` folder: `data/` (your database) and `backups/` (automatic copies). These are never uploaded to the Creator Studio source code repo.

## 7. If something goes wrong

| Problem | What to do |
|---|---|
| "Git is not installed" | Install Git for Windows (step 1), reopen Git Bash, run again. |
| "Could not install Node.js" | Install the LTS version from https://nodejs.org, **close and reopen Git Bash**, run the install line again. |
| "Node.js was not found" right after installing | Close Git Bash and open it again, then retry. |
| "Port 4787 is busy" | Creator Studio may already be running. Check your browser at http://localhost:4787. |
| Backup login did not finish | Run `./backup.sh` again. |
| "repo is PUBLIC" | Make `creator-studio-data` private on GitHub, then run again. |
