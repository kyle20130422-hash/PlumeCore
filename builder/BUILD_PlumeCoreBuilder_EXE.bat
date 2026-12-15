@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 找不到 Node.js 22+。請先安裝 Node.js。
  pause
  exit /b 1
)
if not exist "node_modules\electron\dist\electron.exe" (
  call npm install --no-audit --no-fund
  if errorlevel 1 goto failed
)
call npm run test
if errorlevel 1 goto failed
call npm run dist:win:all
if errorlevel 1 goto failed
echo.
echo Builder 免安裝 EXE 與正式安裝版 Setup.exe 已輸出到 builder\dist。
explorer "%~dp0dist"
pause
endlocal
exit /b 0
:failed
echo.
echo 建置失敗，請檢查上方錯誤訊息。
pause
endlocal
exit /b 1
