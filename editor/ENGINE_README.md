# PlumeCore2D v11.5.0 — C++ 材質核心與細部幾何材質

本版以 PlumeCore Hub 0.2.0 內嵌的 PlumeCore2D v11.4.3 為基礎整合，保留既有 Canvas 2D Renderer、光照、陰影、UI Canvas、相機、後製、指令、組件、房間、Hub 專案橋接與 AI 編輯流程。專案 JSON 仍維持 v9，舊專案不需要手動升級格式。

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
