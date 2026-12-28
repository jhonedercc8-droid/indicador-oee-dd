@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js 22 LTS o superior: https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules call npm ci --omit=dev
node server.js
pause
