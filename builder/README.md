# PlumeCore Builder 0.1.0

PlumeCore Builder 是 Windows x64 本機打包工具。它把 PlumeCore 瀏覽器編輯器匯出的單檔 HTML 遊戲，封裝成桌面 Windows 程式。

## 下載與啟動

推薦從 PlumeCore GitHub Release 下載 PlumeCore Builder 可攜 EXE。使用 Builder 建置遊戲時，電腦仍需安裝 Node.js 22 或更新版本。

也可以下載 Source ZIP，解壓後執行：

1. 安裝 Node.js 22 或更新版本。
2. 雙擊 START_PlumeCoreBuilder.bat。
3. 第一次啟動會執行 npm install，需連線下載 Electron 及 electron-builder 套件。
4. Builder 視窗開啟後，將遊戲 HTML 拖進來源區，或按「選擇遊戲 HTML」。

## 建置遊戲

1. 在 PlumeCore 編輯器按「匯出遊戲」→「匯出 Windows 建置檔」。
2. Builder 載入該 HTML。
3. 設定遊戲名稱、版本、視窗寬高與可選的 Windows .ico 圖示。遊戲內部仍維持編輯器的 520×340 邏輯攝影機視野，顯示時依視窗等比例縮放置中。
4. 選擇輸出格式：
   - 單檔可攜 EXE：適合直接分享；第一次啟動會從 EXE 內部解出執行所需檔案。
   - 安裝程式 Setup.exe：提供安裝流程、開始功能表與桌面捷徑。
   - 未封裝資料夾：輸出完整執行資料夾，適合測試與自行發佈。
5. 設定輸出資料夾並按「開始建置」。

完成後的遊戲 EXE 內含 Electron/Chromium 執行環境。遊戲玩家不需要 Node.js；Node.js 22+ 是本機建置者的需求。第一次建置會在使用者資料夾的 PlumeCore Builder\toolchain 安裝 Windows 封裝工具，並下載 Electron 45.7.0。

## 建置 Builder 本身

在 Windows x64 電腦解壓來源，雙擊 BUILD_PlumeCoreBuilder_EXE.bat，或在此資料夾執行：

    npm install
    npm test
    npm run dist:win:portable

輸出位置是 builder/dist/。

## 安全與限制

- 編輯器匯出的 HTML 在本機打包；專案不會自動傳到 PlumeCore 伺服器。
- 遊戲視窗啟用 Electron 的 context isolation、sandbox、webSecurity，並關閉 Node.js integration。
- 外部 HTTPS 網址會交給系統瀏覽器開啟，不允許遊戲頁直接呼叫 Node.js API。
- EXE 封裝不是程式碼加密或防逆向工具；HTML、JavaScript 與素材仍可被有技術能力的人檢視。
- 第一版只支援 Windows x64，不支援 macOS、Linux、Android。
- Windows 未簽章 EXE 可能出現 SmartScreen 或防毒軟體警告；正式公開發佈仍建議使用可信任的程式碼簽章憑證。
