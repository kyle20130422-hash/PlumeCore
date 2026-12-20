# PlumeCore — 2D 與 3D 遊戲製作平台

PlumeCore 整合瀏覽器遊戲編輯器、AI 協作、專案管理與發佈工具。每個專案可建立多個房間，並在房間設定中分別選擇 2D 或實驗性 3D WebGL 編輯模式。PlumeCore 12.6.21／3D 0.6.0 支援房間獨立保存 3D 場景、場景內三軸移動／旋轉／縮放操作器、吸附、材質、點光源與 OBJ 網格匯入。

## 公開入口與文件
- `index.html`：PlumeCore 產品首頁，介紹 2D／3D 工作區與整體功能。
- `editor/js/i18n.js`：首頁、編輯器、Hub、使用手冊及 Builder 共用的繁體中文／英文／日文／韓文介面語言層；自動模式採 IP 國家推測，並以時區與瀏覽器語言備援。
- `guide/index.html`：完整使用手冊，含功能目錄、逐步操作、組件清單、AI 權限與技術限制。
- `llms.txt`：供 AI 助手讀取的結構化產品參考與功能成熟度說明。
- `hub/index.html`：PlumeCore Hub Web，專案管理、引擎入口、JSON 存放區、匯出中心與雲端同步。
- `editor/index.html`：PlumeCore 12.6.21 房間式 2D／3D 編輯器。
- `builder/index.html`：Windows Builder 下載與使用說明。
- `editor/ENGINE_README.md`：2D 引擎材質、渲染與 Engine Suite 技術說明。
- `builder/README.md`：Windows Builder 安裝、建置與安全限制。
- `network-server/README.md`：Colyseus 多人伺服器範本啟動、區域網路與部署說明。
- `hub/README.md`：Google OAuth 與雲端同步設定。

## 網站搜尋與說明文件
- Hub Web 1.4.36：首頁已改為完整產品入口，不再以 2D 單一定位介紹 PlumeCore；公開首頁加入 2D／3D 成熟度區分、功能索引與快速開始流程。
- 新增 `guide/` 作為可搜尋的完整使用手冊，新增 `llms.txt` 作為 AI 可讀文字索引；Sitemap 收錄首頁、使用手冊與 Builder 指南。
- Hub／互動編輯器維持 noindex，避免工作區頁面與產品說明頁競爭搜尋結果。GitHub Pages 專案站位於 github.io 子路徑，請透過 Search Console 提交 Sitemap；網域根目錄 robots.txt 不由本專案資料夾控制。

## 範本程式語言相容（12.6.21）

匯入內嵌 `templateManifest` 的 JSON 範本時，編輯器會檢查最低引擎版本、引擎／腳本 API、可攜語法設定檔、相對路徑及程式語言宣告。轉換到目標專案語言時，所有節點主程式與生命週期腳本會先在副本中整批轉換並驗證；任一段失敗就中止載入，不會部分寫入。Manifest 會隨專案儲存，專案語言變更與備份還原也會同步更新 Manifest。舊專案與沒有 Manifest 的 JSON 仍維持相容載入。

## 專案全域程式語言（12.6.20）

Engine Studio → 設定中的程式語言現在是**專案級設定**。JavaScript、C#、C++ 或 Python 的選擇會套用至全部房間、全域物件與所有節點；新節點也會繼承專案語言。變更時同時轉換主程式與 `onStart`、`onFixedUpdate`、`onStop` 生命週期腳本。PlumeCore 命令語言、全域底層代碼及組件欄位不會被轉換。

系統轉換先執行整專案預檢，任何節點或生命週期腳本出現不支援語法／語法檢查錯誤，都會取消整批轉換。AI 轉換會先生成原始碼與轉換後程式碼的預覽，通過 PlumeCore JavaScript 語法驗證後，仍需使用者按下「套用整批轉換」。套用過程建立專案級腳本快照；編譯失敗會回復整批腳本，最多保留五份快照並可還原。

這些語言是 PlumeCore 可攜語法子集的輸入形式，不是完整 C#／C++／Python 編譯器或原生執行階段。所有腳本最終仍轉成 PlumeCore JavaScript 執行環境。語法轉換不保證任意程式的語意完全等價，請以預覽、Play 測試與版本備份驗證遊戲行為。

專案 JSON 保存專案語言、節點程式語言、生命週期腳本、備份及 `plumecore-portable-v1` Profile／API 版本；舊專案沒有全域語言欄位時會保留節點原本語言，混合語言專案可先檢查再統一。新範本可使用 `templates/template-manifest.schema.json` 描述最低引擎版本、腳本語言、可攜 Profile、API 版本與依賴；範本匯入系統接入時可讀取其腳本語言中繼資料；目前支援專案 JSON 與載入器中的內嵌語言欄位，範本網站／ZIP 封裝匯入流程尚未接入。未來局部節點匯入時只轉換匯入內容的流程也尚未實作。
## 房間式 2D／3D 工作流程

Hub 建立一般 PlumeCore 專案，不再要求整個專案先選 2D 或 3D。編輯器的「房間設定」可選擇房間、設定該房間使用 2D 或 3D 模式，並刪除房間。每個 3D 房間保存自己的 Mesh、組件與編輯相機；切換房間會自動切換工作區。刪除房間會永久移除該房間的 2D 物件與 3D 場景，最後一個房間不可刪除。

PlumeCore3D 0.6.0 保留 Q／W／E／R 三軸變形工具、吸附、材質、點光源與 OBJ 匯入，並加入第一階段 3D Play 行為：組件驅動的 WASD 移動、重力、落地跳躍，以及對靜態碰撞箱和世界地面的 AABB 阻擋碰撞。旋轉網格仍採軸對齊近似；Trigger 事件、完整剛體解算與 3D 遊戲匯出尚未完成。

## 玩家自創地圖保存與分享

PlumeCore2D 12.6.11 加入遊戲執行期玩家地圖保存。UI Button 可透過內嵌命令開啟玩家地圖管理面板；玩家可將目前房間保存至獨立 IndexedDB，建立新房間載入、刪除保存地圖，或匯出／匯入 JSON 檔案分享。匯入會驗證節點類型、資料大小與父子階層，清除腳本、命令字串及執行期內部資料。每款遊戲最多 24 張地圖，每張 2,000 個物件／4 MB，合計 20 MB。這是本機／檔案分享流程，不是線上地圖市集。

## 2D 引擎上限提升基礎（12.6.11）

本次更新優先補足 2D 與擴充能力，完整 3D 執行引擎維持最後階段、不在此版本改動。

- 玩家自創地圖：保存目前房間、載入為新房間、刪除、匯入／匯出 JSON 分享檔；玩家資料與開發者原始專案分離。
- 進階 2D 物理 API：swept shapeCast、距離與彈簧線性約束、穿透修正；目前是腳本可用的進階原語，不是完整物理後端。
- 多人伺服器權威移動：Colyseus 可選擇讓伺服器接收方向輸入並計算位置；仍未涵蓋完整物理、戰鬥或反作弊。
- Extension SDK v1：具明確權限的場景、事件、儲存、物理和網路能力 API；擴充仍屬可信任程式碼。
- 大型場景查詢與效能分析：均勻網格索引、shapeCast 查詢、P95 和超時幀比例。

## 多語系介面

首頁、2D 編輯器、Hub、使用手冊與 Builder 已接入繁體中文、英文、日文、韓文的共用翻譯層。首次使用可依 IP 國家／地區自動選擇語言（國家代碼快取 24 小時），無法判斷時再使用裝置時區與瀏覽器語言；使用者手動選擇會保存在本機並優先於自動判斷。此模式只做國家層級推測，不請求精確 GPS；IP 地理資訊請求會傳送至 ipwho.is。尚未建立翻譯條目的長篇技術文件或動態訊息會保留原始文字，語言覆蓋率可持續擴充。

## PlumeCore3D（房間式實驗編輯模式 0.6.0）

- 3D 不再是獨立 Studio 專案；在同一個 PlumeCore 專案的「房間設定」中，為每個房間選擇 2D 或 3D。各 3D 房間獨立保存 Mesh、組件資料與編輯相機。
- 使用 Three.js r187 WebGLRenderer、PerspectiveCamera、GPU Mesh、深度緩衝、視錐剔除與陰影；Three.js 以本機 vendor 檔隨專案供應。
- 場景提供 Box／Sphere／Plane Geometry、地面、3D Grid、座標軸、方向光、半球環境光與程序化環境反射；支援標準、金屬、鏡面、玻璃、磨砂及自發光材質。
- 可新增立方體、球體、平面與點光源；可匯入 Wavefront OBJ，並在 Inspector 編輯 XYZ 位置／旋轉／縮放、顏色與材質。
- Mesh Renderer 可控制顯示、投射陰影與接收陰影；3D 光源使用 Three.js PointLight；3D 碰撞盒提供 BoxHelper 輪廓預覽；實驗性剛體組件保存質量、重力及運動學參數。
- 支援複製／刪除物件、Ctrl+D、Delete，及滾輪推近／拉遠、右鍵旋轉和飛行、中鍵平移、Alt+左鍵環繞、F 聚焦。
- OBJ 目前只匯入網格幾何，不含 UV、貼圖、完整 PBR 貼圖組、骨架與動畫；不支援 GLTF／GLB。
- 尚未接入 3D 剛體物理求解、碰撞解算、關節、完整 3D Play、Transform Gizmo、可執行 3D 腳本或正式 3D 發佈流程。碰撞盒目前只是編輯器輪廓預覽，剛體目前只保存設定。

## 外部工具中心與交換流程

- 編輯器頂端「外部工具」可搜尋 3D 建模、2D 像素美術、地圖關卡、音訊、程序材質、特效、字型與程式除錯工具，並開啟官方網站。
- 圖片／音訊／字型可直接從工具中心送到既有 Engine Suite 資源庫；3D 工作區可直接選擇 OBJ 檔匯入。
- Tiled／LDtk 第一階段使用 PNG 背景圖＋PlumeCore Tilemap「對齊背景」工作流程；地圖 JSON、圖層與碰撞資料尚未原生解析。
- 像素動畫工具需先輸出 PNG；精靈影格切格與外部動畫專案格式尚未原生匯入。Material Maker 貼圖目前先作為一般圖片素材，尚未直接綁定 3D 模型 UV／PBR 材質。
- 外部工具不會自動取得或上傳 PlumeCore 專案內容；所有網站連結都由使用者自行開啟。

### 外觀組件附加音效

選取場景中的「外觀組件」，在 Inspector 的「附加音效」區上傳 MP3、WAV、OGG、M4A、AAC、FLAC 或 OPUS（單檔最多 20 MB）。音檔存於獨立的 `audioData`／`audioName` 欄位，可試播、停止、移除，並設定 Play 自動播放、循環及音量；不會改動外觀的 `srcData`、`srcType`、圖片／影片預覽或顏色替換。原本圖片／影片上傳按鈕也接受音檔，會自動分流到附加音效，不會覆蓋外觀。資源庫的音訊指定會直接附加到外觀組件；獨立「音效組件」已從新增選單隱藏，舊專案中的既有節點仍保留播放相容性。瀏覽器 ZIP 會將附加音檔封裝到 `assets/audio/`。

### 外部程式碼編輯器（PlumeCore2D 12.6.8）

Engine Suite「程式碼編輯器」可使用 VS Code 官方 `vscode://file/{full path}` URI 開啟本機專案資料夾，並授權資料夾讀寫以同步檔案。同步來源可選目前選取物件的 JavaScript、單行指令，或全域底層代碼；可選第一次同步方向，之後每 0.9 秒檢查檔案與 PlumeCore 內容，雙方同時修改時暫停並要求使用者決定保留哪個版本。同步路徑會拒絕寫入 PlumeCore 專案自動儲存 JSON，避免破壞目前專案。

操作：先按「選擇／授權專案資料夾」，設定檔案相對路徑（例如 `scripts/player.js`），再選同步來源並按「開始雙向同步」。節點程式碼同步前，先在左側選取對應物件。設定路徑只存在本機，不會寫入專案 JSON；瀏覽器重新啟動後，需重新授權資料夾。Chrome／Edge 可能詢問是否允許啟動 VS Code；需安裝 VS Code 並註冊 `vscode://` 協定。

## 網路多人連線（PlumeCore2D 12.6.7）

Engine Suite「網路多人」提供伺服器位址、房間類型、玩家名稱、建立房間與使用房間連線碼加入。請注意：`roomName` 是伺服器註冊的房間類型；房主建立房間後回傳的 `roomId` 才是玩家要分享的連線碼。專案設定會保存伺服器位址與房間類型，HTML／ZIP 匯出包含客戶端模組。

### 開發者部署自己的伺服器

PlumeCore 不替每款遊戲代管多人伺服器。遊戲開發者可將 `network-server/` 複製到自己的 Windows 電腦、VPS 或 Node.js 主機。Windows 第一次執行「安裝伺服器依賴.bat」，再執行「啟動多人伺服器.bat」；也可使用終端機：

```powershell
cd network-server
npm install
npm start
```

伺服器設定在 `network-server/server.config.json`，預設監聽 `2567` 埠、房間類型為 `plume_room`。修改房間類型時，編輯器的「房間類型」也必須相同。公開遊戲需要可從網際網路連線的主機與 WebSocket 支援；GitHub Pages 只託管靜態檔案，不會執行 Node.js 伺服器。

### 玩家取得連線碼

開發者把自己的伺服器位址預先設定在遊戲中；房主建立房間後，遊戲取得 `PlumeNetwork.getStatus().roomId` 並顯示／分享給其他玩家。加入者輸入該代碼，再呼叫 `PlumeNetwork.joinById(code)`。玩家不需要安裝 Node.js 或自行啟動伺服器。若使用自動配對，玩家必須使用相同伺服器位址及房間類型。

### Steamworks（Windows x64 桌面版）

Engine Suite「連線方式」可選擇 Steamworks，設定自己的 Steam App ID、房間名稱、好友可見／公開／私人 Lobby 與最大玩家數。匯出 Windows 建置檔後，使用 PlumeCore Builder 0.1.3 載入，選取 Valve Steamworks SDK 的 `redistributable_bin\win64\steam_api64.dll`；Builder 會檢查 PE 架構並封裝原生模組。遊戲透過 Steam Lobby 建立／搜尋／加入房間，並開啟 Steam Overlay 邀請好友；玩家位置與自訂事件使用 Steam P2P Messages 傳送。Steam 用戶端必須正在執行，開發者需使用有效的 Steamworks App ID。App ID 480 是 Valve Spacewar 測試 App，不是正式遊戲 ID。

Steamworks 只適用於 Builder 封裝的 Windows x64 EXE；瀏覽器預覽、HTML 與 ZIP 不載入 Steam 原生 DLL，Colyseus 與 Supabase 仍可用於網頁／一般桌面遊戲。Steam P2P 目前是客戶端同步，不是權威遊戲伺服器或反作弊系統；正式發布前仍需以真實 App ID 和多個 Steam 帳戶測試。

### 目前範圍與安全限制

Colyseus 範本同步房間玩家加入／離開及 2D Player 座標，遠端玩家以臨時矩形物件顯示；客戶端回報座標，伺服器只做數值範圍驗證並同步房間狀態，並非伺服器權威移動／碰撞或防作弊系統。Supabase 私人頻道可提供匿名 Auth 身分與 topic 範圍 RLS，但不等於一般帳號登入，也沒有逐房間成員名單。這些傳輸尚未提供伺服器權威遊戲規則、反作弊、預測／回滾、延遲補償或 3D 同步。

自訂事件 API：`PlumeNetwork.sendEvent(name, data)`；接收端可用 `PlumeEvents.on(name, handler)` 訂閱。事件名稱限定 1～64 個英數字與 `_ . : -`，JSON 資料上限 8 KB。

### Supabase Realtime 連線方式

Engine Suite 可在「連線方式」切換到 Supabase Realtime。設定 Supabase Project URL 與 Publishable Key 後，使用 Broadcast 傳送玩家位置／自訂事件、Presence 顯示在線玩家；不需要額外部署 Node.js 遊戲伺服器或建立遊戲資料表。`@supabase/supabase-js@2.120.0` 由 CDN 載入。`roomName` 是快速配對共用頻道名稱；「建立房間」則在客戶端產生 96-bit 隨機房間碼，再透過相同頻道 topic 加入。HTML／ZIP 匯出會保存此設定與客戶端橋接。

Supabase 可選擇「公開頻道」或「私人頻道（Auth + RLS）」。公開頻道不需登入，持有房間碼即可加入；私人模式會自動建立／恢復 Supabase 匿名 Auth Session，並使用 private Realtime Channel。私人模式需先在 Supabase Authentication → Providers 啟用 Anonymous Sign-Ins，並在 SQL Editor 執行 network-server/supabase-private-realtime.sql；Engine Suite 也提供複製 SQL 按鈕。若要讓整個 Supabase 專案只接受私人頻道，請在 Realtime Settings 關閉「Allow public access to channels」，注意這會影響同一專案所有頻道。範本的 RLS 只允許已登入使用者存取 plume:game:* topic，房間碼仍是加入憑證，並非逐房間成員名單；需要精確成員授權時，仍須加入資料表或可信任的邀請服務。Publishable Key／舊版 anon key 可放在瀏覽器；絕不可填入 `sb_secret_`、`service_role` 或其他伺服器秘密金鑰。兩種模式都不是權威遊戲伺服器或反作弊機制。Supabase Realtime 有連線、訊息與 Presence 額度，Broadcast 訊息會依訂閱者數量增加計量；目前客戶端將位置同步限制在每秒最多 5 次。

完整 Colyseus 自架伺服器操作見 [network-server/README.md](network-server/README.md)。Engine Suite 可選擇啟用遊戲內標準多人連線面板，讓玩家建立房間、分享連線碼或輸入代碼加入；此功能預設關閉。

## 瀏覽器編輯器

- v12.5.6 碰撞／粒子修正：爆發模式改用逐一碰撞物的接觸進入事件；角色貼著地板時撞上另一面牆仍會觸發。Sweep-and-Prune 廣相位改用實際 SAT 多邊形 AABB，不再因自訂／細部碰撞形狀超出父物件矩形而漏掉碰撞配對。

- v12.5.13 ZIP 顏色替換相容：啟用顏色替換的圖片／影片及對應資產庫項目保留內嵌 Data URL，避免 Canvas 像素讀取及 targetOpacity 失效；一般圖片、影片、音訊、字型仍外置並去重。材質 opacity 繼續使用既有 globalAlpha 合成，透明度設定不變。

- v12.5.12 ZIP 資源封裝：瀏覽器 ZIP 會將圖片、影片、音訊、字型及其他媒體轉成 assets/ 下的獨立原始檔，並以 manifest 索引；相同二進位資源只封裝一次。程式碼使用 DEFLATE，已壓縮媒體不做有損轉碼。執行期接受 ZIP 相對資源路徑；原專案資料與單檔 HTML 的 Data URL 相容性保留。

- v12.5.1 粒子系統修正：持續模式的觸發方式留空即可在 Play 後自動一直發射；Inspector 可保留空白觸發值。

- v12.5.0 核心建設：60 Hz 固定步進、2D 場景碰撞查詢、腳本生命週期、事件式動畫狀態機、獨立 IndexedDB 資產庫與 JSON 資產包、3D 相機視錐剔除。維持專案 JSON v9，資產仍保留內嵌備援以確保舊版與匯出相容。

- v12.4.0 輕量化核心：2D 碰撞加入 Sweep-and-Prune 廣相位以減少稀疏場景的 SAT 次數；Tilemap 碰撞與剛體更新改用場景索引；A* 改為二元堆積開放集合；3D 共用基礎幾何並降低行動裝置像素比與陰影記憶體。保留專案 JSON v9，沒有加入大型執行期依賴。

- v12.2.6 新增碰撞箱表面摩擦力：碰撞箱、角色碰撞箱與盒狀碰撞體可設定 0～2.5 摩擦係數；碰撞解算加入法線與切線衝量，支援斜面抓地與 WASD 上坡牽引。
- v12.2.9 高解析度渲染：2D 畫布使用 1920px 寬高解析度緩衝區，保留原本 520×340 攝影機與 UI 邏輯座標。
- v12.3.0 大世界效能管理：以 Player 為中心的移動正方形載入區，支援區域外靜止、低頻模擬、卸載後還原與低解析模糊快照；匯出與專案 JSON 同步支援。
- v12.3.1 文字排版：場景子文字與 UI 文字支援多行輸入、手動換行、文字框寬度自動折行及文字顏色設定；可調整場景文字框尺寸。
- v12.3.2 點擊傳送與滑鼠游標：新增點擊傳送組件，可指定 Player、目的物件／座標與目的房間；新增系統游標、自訂 32×32 圖案、熱點及隱藏設定，隨專案與遊戲匯出保存。
- v12.2.13 全格式 16:9：編輯器基準世界、單 HTML、瀏覽器 ZIP、Windows 桌面版皆使用 16:9 邏輯畫面及 1920×1080 Full HD 繪圖緩衝區。HTML 單檔置中保留黑邊；ZIP／Windows 在不同螢幕比例下擴展攝影機可視世界，不拉伸遊戲畫面。
- v12.2.15 全域物件房間範圍：房間勾選清單常駐顯示；未啟用全域物件時以停用狀態呈現，啟用後即可選擇出現房間。
- v12.2.15 物品定義與觸發區域：矩形主物件可指定 Object／Player／Trigger；Trigger 自動建立可編輯的感應碰撞範圍，碰撞只偵測、不阻擋；全域物件可勾選要出現的房間，設定會套用到整個子物件樹。
- v12.2.11 遊戲 ZIP 發布優化：ZIP 內先建立以遊戲名稱命名的資料夾，所有 HTML、專案資料、CSS、JavaScript 元件與資源都放在其中；文字與程式碼使用 DEFLATE 壓縮，解壓後從資料夾內的 index.html 啟動，維持與單檔 HTML 相同的遊戲執行內容。
- v12.2.8 本機 AI 連線修正：瀏覽器連接 Ollama 時宣告 Chrome Loopback Network Access 位址空間、檢查回送網路權限並提供 CORS／OLLAMA_ORIGINS 排錯說明；Ollama 預設模型改為 qwen3:8b。
- v12.2.7 PlumeCoreAI 雲端與引擎工具：新增 OpenAI Responses API、Gemini、OpenRouter、自訂相容端點與選用 Ollama；AI 可呼叫場景搜尋／節點檢視、選取節點、控制 Play 與儲存，並將場景變更整理為權限驗證後的確認提案。
- 同版保留圖片／影片指定顏色替換、檢測強度及目標透明度功能。
- 雲端 AI 的 API Key 僅留在目前頁面工作階段，不寫入專案或設定。公開多人使用的正式服務應改由後端代理安全管理金鑰，不要把長期服務金鑰放進瀏覽器程式。
- v12.2.4 最終穩定化：修正 IndexedDB 暫時開啟失敗後無法重試的問題，並在資料庫版本變更時釋放舊連線；同步修正執行階段與獨立遊戲匯出版本資訊。

- v12.2.4 Tilemap 背景對齊：依背景物件的世界座標與顯示尺寸自動選擇格數與單格寬高；編輯預覽同步顯示背景圖片與圖塊，並保留既有繪製內容。
- v12.2.4 低頻房間隔離：非活動房間使用自己的座標邊界，模擬結束後還原主房間攝影機縮放。

- v12.2.4 房間穩定化：各房間使用自己的預設世界座標；切房與傳送即時同步攝影機；傳送預設清除殘留速度，並保護重疊門口與巢狀角色階層。
- 場景層級、組件、房間、命令、低程式碼、材質、光照、後處理、細部幾何、PlumeCoreAI 與 v12 Engine Suite（資源、Tilemap、動畫、音訊、剛體、圖層、事件、尋路、Profiler、Prefab、Action Map、持久化存檔）。
- 專案 JSON 匯入／下載與 IndexedDB 自動儲存。
- 匯出單檔 HTML5 遊戲，或輸出 Windows Builder 使用的建置輸入檔。
- PWA 安裝與離線快取。

## Windows EXE 匯出
Windows 原生建置由獨立的 PlumeCore Builder 執行，不會讓公開網站取得使用者電腦的檔案權限，也不會把專案上傳到雲端。

1. 編輯器按「匯出遊戲」→「匯出 Windows 建置檔」。
2. 下載並啟動 PlumeCore Builder，選取剛匯出的 HTML。
3. 選擇「單檔可攜 EXE」、「安裝程式 Setup.exe」或「未封裝資料夾」。
4. 設定遊戲名稱、視窗尺寸與輸出位置，開始建置。

Builder 需要 Windows x64、Node.js 22+ 及首次建置時的網路連線。玩家執行完成的遊戲 EXE 不需要 Node.js。單檔可攜 EXE 會內含遊戲與 Electron/Chromium 執行環境，因此檔案較大；它不是將遊戲程式碼加密的保護措施。

## Hub Web
- 深色緊湊工作區：專案清單、引擎庫、JSON 存放區與匯出中心。
- Hub Web 1.4.28：回復至範本庫加入前的穩定介面，並加入專案自動存檔索引重建。
- 建立、搜尋、排序、開啟、匯入與匯出專案。
- Google OAuth 使用 Supabase Auth；登入後 Hub 預設顯示匿名名稱，並可自訂跨裝置同步的匿名顯示名稱；不顯示 Google 個人名稱或電子郵件。雲端資料採 Supabase Postgres + RLS。
- 雲端上傳／下載是明確手動操作，避免兩台裝置默默互相覆蓋。

## Google 登入與雲端同步設定
Hub Web 1.4.17 已內建 Supabase Project URL 與 Publishable Key，啟用後不必再於每台瀏覽器貼上金鑰。雲端專案資料表已建立並啟用 RLS，每個 Google 帳號只能存取自己的資料。

首次啟用仍須在 Google Cloud 建立 OAuth Web Client，並將 Client ID / Client Secret 設定到 Supabase Auth → Google Provider。Google Client Secret 只能放在 Supabase Dashboard，不可提交 GitHub。完整操作步驟與必要網址請看 `hub/README.md`。

## 本機執行
GitHub Pages 會以 HTTPS 執行；本機建議用任何靜態 HTTP Server（例如 `npx http-server .`），不要用 `file://`。編輯器主程式在 `/editor/`，Hub 在 `/hub/`。

## 2D 物理除錯
PlumeCore2D 12.5.6 在 2D 視窗工具列新增「物理除錯」開關，可於 Play 中檢視碰撞體形狀、Trigger、Tilemap 實心格、Broadphase 候選配對、SAT 接觸與世界邊界接觸方向。此功能只繪製編輯器診斷圖層，不會改變碰撞結果或寫入專案設定。

## 通用碰撞事件（12.5.7）
引擎使用同一套接觸追蹤器產生 `ContactEnter`、`ContactStay`、`ContactExit`。來源包含實體碰撞、isTrigger 非阻擋感應碰撞體、Tilemap、世界邊界與 Trigger Area；每組物件配對各自追蹤，分房間模擬也彼此隔離。JavaScript 可透過 `PlumeContactEvents.on('enter', handler)` 或 `PlumeEvents.on('ContactEnter', handler)` 監聽；命令及底層代碼可使用 `ContactEnter`、`ContactStay`、`ContactExit`，並可寫成 `ContactEnter(@Player,@Wall)` 限定物件。

## 碰撞圖層、遮罩、矩陣與即時預覽（12.5.11）
每個碰撞組件可設定 Collision Layer 與 Collision Mask；只有雙方 Mask 都允許對方 Layer 才會產生接觸。內建圖層：預設、玩家、敵人、玩家子彈、敵方子彈、環境、道具、感應器。設定涵蓋實體碰撞、isTrigger 感應、Trigger Area、Tilemap 與世界邊界。引擎工作區新增 8×8 專案級碰撞矩陣，可用「全部允許、平台跳躍、PvE、俯視角、全部停用」預設快速配置；矩陣雙向同步並保存於專案 JSON，且會與物件個別 Mask 同時生效。矩陣頁面提供雙圖層即時試算，可分別調整兩個測試物件的 Layer 與 Mask，顯示全域矩陣、A Mask、B Mask 三項判定與具體阻擋原因；也可直接選取場景中的 Tilemap、碰撞箱、角色碰撞箱、盒狀碰撞體與 Trigger Area，讀取真實物件設定進行試算。預覽不會修改場景或實際碰撞體。舊專案沒有矩陣時預設全部允許，Tilemap 仍預設使用 Environment。


## 手機觸控 UI（12.5.11）
UI 細部編輯器新增「手機虛擬搖桿」與「手機觸控按鈕」。搖桿可自訂左／右／上／下輸出按鍵、尺寸、錨點、外觀與死區比例；觸控按鈕可自訂 Space、E、Q 等輸出鍵、文字、顏色與圓角。兩種控制預設只在觸控裝置顯示，編輯器預覽仍可配置及拖曳。觸控輸入會接入同一套鍵盤／命令狀態，因此現有 WASD、跳躍、技能與按鍵指令可直接使用。支援多指同時按住，並於放開、取消觸控、切換分頁／失焦或停止遊戲時釋放輸入。
