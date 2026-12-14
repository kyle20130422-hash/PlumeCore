@echo off
setlocal
cd /d "%~dp0"
echo ========================================
echo PlumeCore 多人伺服器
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
if not exist "node_modules\colyseus" (
  echo 首次啟動，正在安裝伺服器依賴...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo 依賴安裝失敗，請執行「安裝伺服器依賴.bat」查看錯誤。
    pause
    exit /b 1
  )
)
echo 正在啟動伺服器；請保持此視窗開啟。
call npm start
echo 伺服器已停止。
pause
