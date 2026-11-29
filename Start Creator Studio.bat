@echo off
title Creator Studio
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning server.js --open
if errorlevel 1 pause
