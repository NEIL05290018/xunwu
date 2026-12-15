@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
title Xunwu - Buyer / Seller / Admin
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 20+ is required.
  pause
  exit /b 1
)
node "scripts\open-roles.mjs"
if errorlevel 1 pause

