@echo off
setlocal
cd /d "%~dp0"
echo ========================================
echo PlumeCore 多人伺服器 - 安裝依賴
echo ========================================
where node >nul 2>nul
if errorlevel 1 (
  echo 找不到 Node.js。請先安裝 Node.js 20 或更新版本。
  echo https://nodejs.org/
  pause
  exit /b 1
)
node -e "if (Number(process.versions.node.split('.')[0]) < 20) process.exit(1)"
if errorlevel 1 (
  echo 目前 Node.js 版本過舊，請升級至 Node.js 20 或更新版本。
  pause
  exit /b 1
)
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo 依賴安裝失敗，請檢查網路與 npm 錯誤訊息。
  pause
  exit /b 1
)
echo 安裝完成。現在可執行「啟動多人伺服器.bat」。
pause
