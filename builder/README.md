# PlumeCore Builder 0.1.2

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

### Steamworks 多人連線（選用）

當 Engine Suite「網路多人」選擇 Steamworks，匯出的 Windows HTML 會攜帶 Steam App ID。Builder 偵測到 Steam 設定後會顯示原生封裝區：

1. 從 Valve Steamworks SDK 的 `redistributable_bin\win64\steam_api64.dll` 選取 64 位元 DLL。Builder 會檢查 PE 標頭必須為 AMD64；PlumeCore 不代下載 Valve SDK。
2. Steam 遊戲建置需要 Node.js 22.18 或更新版本；Builder 會安裝 `@node-3d/steam-api` 原生 Node.js 綁定，並將原生模組解包，將 `steam_api64.dll` 放在遊戲 EXE 旁。 此綁定使用 Node-API，官方套件提供預編譯原生二進位檔，支援 Electron 所使用的 Node-API ABI；Builder 不需自行編譯 Valve SDK。
3. Steamworks 在 Electron 主程序初始化，Renderer 只能透過受控 Preload IPC 使用有限 API。遊戲視窗保持 `contextIsolation`、`sandbox`、`webSecurity`，並關閉 Node.js integration。
4. 玩家需要安裝並執行 Steam 用戶端。正式遊戲必須使用自己的 Steamworks App ID；App ID 480 是 Valve Spacewar 測試應用，不可作為正式遊戲 ID。

支援 Steam Lobby 建立、搜尋／加入、好友可見／公開／私人、Steam Overlay 好友邀請、玩家清單，以及 Steam P2P Messages 的玩家位置與自訂事件傳輸。HTML／ZIP／瀏覽器預覽不載入 Steamworks；Colyseus 與 Supabase 模式不受影響。Steam P2P 是客戶端同步，不是權威遊戲伺服器或反作弊系統。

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
