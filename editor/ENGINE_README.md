## v12.3.0 大世界效能管理

- 引擎工作區新增「大世界效能管理」，以指定的 Player 矩形主物件中心追蹤移動正方形載入區，並將根物件與其子節點視為同一個管理群組。
- 區域外模式：完全靜止（停止組件、命令、JS、物理、動畫與粒子更新）、低頻模擬（以設定 Hz 分批更新外圍群組）、完全卸載（物件樹序列化至執行期間記憶體快取，進入載入區時還原）、低解析模糊快照（以簡化 Canvas 2D 點陣圖取代遠方物件繪製）。
- Player 所在群組永久活動；房間切換會先復原前一房間的卸載群組。停止 Play 會復原執行快照，卸載快取不會寫入專案或雲端存檔。
- 模糊快照屬於簡化渲染近似，不會重現原本完整材質、反射／折射、光照、影片、粒子與後處理。區域外低頻模擬也不與活動區物件進行跨區碰撞或房間傳送。

# PlumeCore2D v12.2.5 — 圖片／影片顏色替換

本版以 PlumeCore Hub 0.2.0 內嵌的 PlumeCore2D v11.4.3 為基礎整合，保留既有 Canvas 2D Renderer、光照、陰影、UI Canvas、相機、後製、指令、組件、房間、Hub 專案橋接與 AI 編輯流程。專案 JSON 仍維持 v9，舊專案不需要手動升級格式。

## v12.2.5 指定顏色替換

- 外觀組件與細部編輯可在原始圖片／影片預覽上取樣原色。
- 檢測強度可擴大相近色比對範圍，讓較深或較淺的同色系也一起替換。
- 可設定目標顏色與目標透明度；影像與影片會在實際 2D 渲染路徑中套用，影片逐幀快取並以較低解析度處理。
- 舊專案未設定顏色替換時預設關閉，不改變既有畫面。

## v12.2.4 最終穩定化

- IndexedDB 開啟失敗或被其他分頁阻塞後會清除失效連線狀態，允許使用者關閉重複分頁後再次儲存；資料庫版本變更時會關閉舊連線，避免長期沿用過期資料庫 handle。
- 統一核心執行階段、編輯器介面與獨立 HTML／Windows 建置匯出的引擎版本標記為 12.2.4。
- 保留 v12.2.3 的入口觸發式傳送與無縫房間邊界防誤切，以及 v12.2.2 的背景自動對齊 Tilemap。

## 新增材質模型

- **Standard 標準**：沿用原本物件外觀與透明度行為。
- **Mirror 鏡面**：使用場景畫面擷取做 2D 螢幕空間反射近似，可調反射率、粗糙度、鏡面模糊與透明塗層。
- **Emissive 強光**：自發光顏色、強度與光暈半徑；沿用 Canvas 2D glow/shadow blur 管線。
- **Glass 玻璃**：可調 IOR、折射強度、透射率、厚度、色調與 X/Y 折射偏移。
- **Metal 金屬**：金屬度、反射率、粗糙度、透明塗層。
- **Matte 霧面**：高粗糙度、低反射的霧面預設。
- **Frosted 磨砂玻璃**：半透明、霧化模糊與折射近似。

材質參數包含 opacity、emission、emissionColor、roughness、metallic、reflectivity、ior、refraction、transmission、frost、thickness、tint、clearcoat、clearcoatRoughness、mirrorBlur、glowRadius、distortionX、distortionY、castsShadow 與 blendMode。材質參數由 C++ 核心正規化，JS wrapper 在 WASM 無法載入時使用相同範圍的安全備援。

## 細部圖形編輯

細部編輯器新增的每個方塊、圓形與三角形都可獨立設定：

- 外觀圖片，上傳後縮放到最大邊 1024 px 並以 PNG data URL 內嵌於專案資料。
- 圖片呈現方式：裁切填滿、完整顯示、拉伸。
- 獨立材質模型與完整材質參數，包括鏡面、玻璃、金屬、強光、磨砂、透明塗層、厚度與折射偏移。
- 各圖形保留自己的顏色、尺寸、位置、外觀與材質；套用材質不會改變幾何尺寸或座標。

舊版 `detailShapes` 沒有材質欄位時，載入會以父物件材質作為遷移來源；沒有父材質時使用標準預設。碰撞輪廓仍是獨立資料，新增外觀或材質不會自動改寫碰撞；需要時仍可使用「依外觀生成碰撞箱」。

## 技術架構與限制

- 原引擎仍以 **Canvas 2D** 為主要 Renderer，原有 Canvas、光照與後製管線未被替換。
- `native/material_core.cpp` 是 C++17 材質資料核心，編譯為 `native/plume_material_core.wasm` 後由 `js/material-core.js` 呼叫。
- C++ 負責參數正規化、Schlick Fresnel、發光半徑與折射偏移計算；畫面效果由 `js/material-renderer.js` 使用 Canvas 2D 完成。
- 鏡面是畫面擷取的螢幕空間反射近似；玻璃是畫面偏移、模糊和色調合成；金屬／磨砂同樣是 2D 視覺近似。**本版不是 3D PBR、不是光線追蹤，也沒有 WebGL 材質管線。**
- 材質目前直接保存於物件或細部圖形 JSON；尚未建立跨物件共用的獨立 Material Asset 資源庫。
- 若 WASM 不可用，材質資料驗證與預覽會使用 JavaScript 備援，不會阻止舊專案開啟。

## 啟動與使用

- NW.js／PlumeCore Hub：使用 `啟動PlumeCore.bat` 或 Hub 開啟專案。
- 純瀏覽器開啟：建議透過本機 HTTP 伺服器提供檔案，因瀏覽器對 `file://` 下 WASM 的載入限制可能不同；NW.js 會使用本機檔案備援讀取。
- 選取主物件、子矩形、文字或圖片節點時，Inspector 會顯示材質區。
- 選取矩形／子矩形並開啟「細部編輯」，即可新增方塊、圓形、三角形，並逐一設定外觀及材質。

## C++ 核心建置

已附編譯完成的 `native/plume_material_core.wasm`。如需重新編譯：

```bash
# macOS / Linux / Git Bash
npm run build:material-wasm

# Windows PowerShell
npm run build:material-wasm:win
```

需要支援 `wasm32-unknown-unknown` target 的 `clang++`。一般使用者不必重編，套件已附編譯好的 WASM。原生 CMake smoke test 可使用 CMake 3.20+ 與 C++17：

```bash
cmake -S native -B native/build
cmake --build native/build
./native/build/material_core_smoke
```

## 測試

```bash
npm test
```

涵蓋原有指令、執行階段、組件、優先權、光照、AI、UI、後製、Canvas 比例，以及新增 C++/WASM 材質正規化、Fresnel、發光、折射、材質效果繪製、幾何裁切、細部外觀／材質儲存載入整合。

已通過本次 Node 自動測試及 C++／WASM smoke tests。此執行環境未完成真實 Windows GPU／NW.js 視覺驗收，因此仍需在目標 Windows 電腦實際啟動檢查材質效果與效能。


## v12.1.0 Engine Suite

本版新增可由「引擎工作區」開啟的工具模組，並接入 Play／Render 主迴圈及專案 JSON；專案主格式仍為 v9，舊專案沒有 `engineSuite` 欄位時會載入預設狀態。

- **專案資源庫**：匯入圖片、音訊與字型，使用 Data URL 內嵌到專案；限制 100 個資源、單一 20 MB、總量 80 MB。圖片可套用到 Sprite／外觀組件，音訊可套用到 Audio 組件。
- **Tilemap**：格狀地圖繪製、圖塊調色盤、可碰撞圖塊、地圖尺寸調整、擦除與清空；Tilemap 資料會保存在專案中，Play 與匯出遊戲均會繪製並參與碰撞。
- **動畫時間軸**：X／Y／寬度／高度關鍵影格、線性／緩入／緩出／緩入緩出、循環與 Play 自動播放。
- **音訊混音器**：Master／Music／SFX 三個音量 Bus；`PlumeAudio.play`、`playMusic`、`stop`、`stopMusic`、`stopAll` 與 `setBusVolume` API。Audio 組件可使用資源 ID 自動播放。
- **2D 剛體與盒狀碰撞體**：動態／靜態／運動學、質量、重力倍率、阻尼、摩擦、彈性與 Trigger；可搭配現有重力／WASD 組件，但避免雙重積分。
- **場景繪製圖層**：每個場景物件可設定 Render Layer，數值較低者先繪製；Tilemap 預設在背景層。
- **事件匯流排與尋路**：`PlumeEvents.on/once/off/emit`、`PlumeEngineSuite.emit`，以及四方向 A* 格子尋路 `PlumeFindGridPath(tilemap,start,goal)`。
- **除錯與效能 HUD**：FPS、單幀耗時、物件、Tilemap、粒子、碰撞接觸、資源和動畫統計。

**物理範圍說明**：本版剛體是引擎原生的 2D 離散剛體工作流，沿用目前 Canvas2D／SAT 碰撞系統及 Tilemap 格子碰撞；不是 Box2D，亦未提供連續碰撞偵測、關節求解或剛體堆疊的完整商用物理解算器。高速物件需自行限制位移或使用較小時間步長。


## v12.1.0 工作流擴充

- **Prefab 預製物件庫**：可將選取節點及完整子階層保存為 Prefab，再於場景中生成副本；生成時會重新指派節點 ID，並在目前房間建立新階層，不會覆寫原物件。
- **Action Map 輸入映射**：可新增、修改與移除動作按鍵，映射資料寫回既有專案的 `actionMap`。
- **遊戲持久化資料**：`PlumeSave.set/get/has/remove/clear/keys` 提供依遊戲名稱隔離的瀏覽器本機 JSON 存檔 API，適合高分、進度與設定。這是瀏覽器本機儲存，尚不是跨裝置雲端存檔。
