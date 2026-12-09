@echo off
chcp 65001 >nul
cd /d "%~dp0"
setlocal
set "WRITURN_NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not exist "%WRITURN_NODE%" set "WRITURN_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%WRITURN_NODE%" set "WRITURN_NODE=node.exe"
"%WRITURN_NODE%" scripts/interview/direct-host.mjs %*
if errorlevel 1 pause
