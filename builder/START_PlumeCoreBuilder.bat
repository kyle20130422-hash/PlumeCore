@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 找不到 Node.js。請先安裝 Node.js 22 或更新版本。
  echo 官方下載：https://nodejs.org/
  pause
  exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<22)process.exit(1)" >nul 2>nul
if errorlevel 1 (
  echo 目前 Node.js 版本過舊，PlumeCore Builder 需要 Node.js 22 或更新版本。
  pause
  exit /b 1
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo [1/2] 首次安裝 Builder 執行環境…
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo 安裝失敗，請確認網路連線與 npm 設定。
    pause
    exit /b 1
  )
)
echo [2/2] 啟動 PlumeCore Builder…
call npm start
if errorlevel 1 (
  echo Builder 啟動失敗。
  pause
  exit /b 1
)
endlocal
