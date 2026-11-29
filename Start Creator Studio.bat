@echo off
title Creator Studio
cd /d "%~dp0"
rem Node.js installed a minute ago may not be on PATH yet in this window
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js was not found. Run the Creator Studio installer again ^(see README.md^), then try again.
  echo.
  pause
  exit /b 1
)
node --disable-warning=ExperimentalWarning server.js --open
if errorlevel 1 pause
