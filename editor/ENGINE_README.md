# PlumeCore2D v12.6.10 — 內嵌指令

## Colyseus client bridge

- `js/multiplayer-network.js` 在編輯器／匯出遊戲載入，公開 `window.PlumeNetwork`。
- Server: Colyseus 0.18.12. Browser SDK: `@colyseus/sdk` 0.18.10，使用者按下連線時才從 unpkg CDN 載入。
- `network-server/` 是獨立 Node.js 20+ 伺服器範本，預設監聽 2567 埠；GitHub Pages 不會執行它。
- Engine Suite「網路多人」設定存入專案 JSON；HTML／ZIP 遊戲匯出包括客戶端 bridge，但不包含伺服器。
- Editor Play 可以依設定自動連線，Stop 時離開房間；獨立遊戲啟動後亦支援自動連線。
- 2D 主物件定義為 Player 的物件會被當作本地玩家；位置按設定頻率送往 server。遠端玩家以 `__runtimeGenerated` 暫存矩形顯示，離房時刪除，不會寫入場景 JSON。
- 自訂事件：`PlumeNetwork.sendEvent(name, data)`；遠端觸發 `PlumeEvents` 同名事件與 `NetworkEvent`。
- Server 端目前對客戶端傳來的位置做有限數值驗證，維護並複製房間狀態；這不是伺服器權威遊戲模擬。客戶端仍可偽造自己的座標。

## 第一階段限制

尚未實作 3D 同步、伺服器權威移動／碰撞／戰鬥、登入與身份驗證、權限／房間密碼、反作弊、配對大廳、預測／回滾、延遲補償、語音、斷線重連。正式競技環境需先實作伺服器端輸入驗證與遊戲規則，並配置 HTTPS/WSS、來源限制及連線速率限制。

## 外部程式碼編輯器與雙向同步

Engine Suite「程式碼編輯器」使用 `js/external-editor.js`。授權資料夾後，可將目前選取物件的 `scriptText`、`commandText`，或全域 `PlumeLowCode` 內容同步至相對檔案。檔案變更會匯入 PlumeCore，PlumeCore 編輯變更會寫回檔案；同步輪詢間隔為 0.9 秒。

第一次同步需明確選擇以 PlumeCore 或檔案內容為準。當兩側同時修改同一份內容時會暫停，要求使用者選擇保留哪一方。檔案路徑拒絕 `..` 越界，並禁止指定 `Project/current-project.json`、`autosave.json` 等專案自動儲存檔；工作區絕對路徑仍只保存在本機瀏覽器設定，不寫入專案 JSON。瀏覽器重新啟動後需重新授權資料夾。

外部編輯器同步不等同於 Git 版本控制；開始大型修改前仍建議提交版本控制或備份。VS Code 必須安裝並註冊 `vscode://` URI 協定。

## 獨立一次性引擎操作指令（12.6.9）

- `js/engine-commands.js` 提供 `window.PlumeEngineCommands`，與遊戲內 `PlumeCommands`／`PlumeLowCode` 完全獨立。
- 控制台輸入單一 JSON 物件：`{"command":"node.create","parameters":{"node_type":"rect","name":"Player","x":80,"y":120}}`。每次只執行一項，不接受陣列、批次或任意 JavaScript。
- 使用 `system.catalog` 查看目錄；結果包含命令分類、參數格式、必填欄位及 AI 可用標記。所有操作均有型別與參數白名單檢查。
- AI function tools：`engine_command_catalog` 與 `engine_execute_command`。AI 可用命令受 PlumeCoreAI 權限限制；專案修改轉為待確認修改提案，必須由使用者確認後才套用。外部程式啟動、房間切換、音訊播放等只開放給控制台的指令不會暴露給 AI。
- 控制台日誌區只用來顯示引擎訊息與指令結果；指令輸入獨立置於日誌下方。底部代碼切換按鈕保持獨立，不會遮住控制台。

常用命令：

```json
{"command":"scene.inspect","parameters":{}}
{"command":"node.create","parameters":{"node_type":"rect","name":"Player","x":80,"y":120}}
{"command":"node.update","parameters":{"node_id":123,"properties":{"x":160,"y":120,"color":"#47a3ff"}}}
{"command":"editor.play","parameters":{}}
{"command":"editor.save","parameters":{}}
{"command":"room.list","parameters":{}}
{"command":"suite.stats","parameters":{}}
{"command":"3d.inspect","parameters":{}}
```


## UI 按鈕內嵌指令（12.6.10）

選取 UI 按鈕，在 Inspector 將「點擊動作」設為「執行內嵌指令」，再把 JSON 陣列填入「內嵌指令」欄位。Play、HTML、瀏覽器 ZIP 與 Windows 遊戲執行時，玩家按下按鈕會依序執行指令。

支援命令：`room.create`、`room.switch`、`node.create`、`node.add_component`、`node.update`、`tilemap.create`。建立步驟可設定 `save_as`，後續以 `$名稱` 引用新房間或物件 ID。整組指令會先驗證，最多 64 條／64 KB；只允許白名單操作及安全屬性，不執行 JavaScript，也不開放編輯器控制台、檔案或網路操作。

範例：

```json
[
  { "command": "room.create", "parameters": { "name": "玩家自創地圖" }, "save_as": "map" },
  { "command": "node.create", "parameters": { "node_type": "rect", "name": "地板", "x": 0, "y": 300, "width": 520, "height": 40 }, "save_as": "floor" },
  { "command": "node.add_component", "parameters": { "node_type": "wall_collider", "parent_id": "$floor" } },
  { "command": "node.create", "parameters": { "node_type": "rect", "name": "Player", "x": 80, "y": 180, "width": 40, "height": 40 }, "save_as": "player" },
  { "command": "node.add_component", "parameters": { "node_type": "wasd", "parent_id": "$player" } },
  { "command": "node.add_component", "parameters": { "node_type": "gravity", "parent_id": "$player" } }
]
```

這些指令建立的是遊戲執行期間的場景內容；編輯器 Play 停止後會依既有 Play 快照還原，獨立遊戲也不會自動把玩家建立的地圖寫回開發者原始專案。


## 進階 2D 物理查詢與約束（12.6.11）

- js/physics-advanced.js 提供 swept AABB time-of-impact、穿透位置修正、線性距離約束、彈簧約束，以及多次迭代約束管理器。
- js/physics-query.js 的 PlumePhysics 查詢物件新增 shapeCast(rect, displacement, options)，回傳依命中時間排序的候選物件、接觸法線、穿透狀態及掃掠到達位置。
- 目前這是可供腳本使用的進階查詢／約束 API，並未把現有所有剛體與角色移動自動切換成完整 CCD 或全角度關節求解。旋轉慣量、鉸鏈馬達、接觸流形與完整 Box2D 等級求解仍未完成。


## 伺服器權威多人移動（第一階段）

- Colyseus 自架伺服器可在 network-server/server.config.json 將 authoritative 設為 true；預設 false，保持舊版座標中繼相容。
- 權威模式中，客戶端只傳方向輸入軸與遞增序號；伺服器以固定速度和模擬頻率計算玩家座標，忽略客戶端傳來的 move 座標。對角線輸入會正規化，輸入逾時會停止，座標限制由伺服器設定。
- 客戶端會使用 Colyseus 同步狀態修正本地 Player 位置。模式由伺服器房間狀態協商，不需要玩家端安裝額外服務。
- 這只讓方向移動和座標由伺服器控制；伺服器尚未處理碰撞、重力、傷害、技能、帳號、反作弊、預測／回滾或延遲補償。Supabase Realtime 與 Steam P2P 仍是位置／事件中繼，不會因這項更新變成權威模式。


## PlumeCore Extension SDK v1

The trusted extension runtime is loaded from editor/js/extension-sdk.js and exposed as window.PlumeExtensionSDK. Register an extension with a JSON manifest, a developer-authored activate(context) function and an explicit grantedPermissions array. Manifest permissions must be both recognized and granted before the extension can access the corresponding capability.

Supported permission names: scene.read, scene.write, events.subscribe, events.emit, storage.read, storage.write, physics.query, network.events. The context exposes limited scene summary/node snapshots, safe node create/update/remove operations, event subscribe/emit, namespaced IndexedDB key/value storage, physics overlap/raycast/shapeCast queries and PlumeNetwork custom events. Node reads omit script text and command text; node writes reject code-bearing and prototype-related fields.

An extension can be unregistered to run cleanup functions and remove event subscriptions. The API is a capability-oriented integration contract, not a JavaScript sandbox: extension code is still trusted code loaded by the developer and can access the page's JavaScript environment. Do not load unknown extension source. There is no online extension marketplace, automatic third-party code download or per-extension visual manager in this release.


## 玩家自創地圖：保存、載入與分享（12.6.11）

- js/player-map-system.js 提供 window.PlumePlayerMaps，使用獨立 IndexedDB 命名空間保存玩家地圖，不寫回開發者原始專案。
- 遊戲中的 UI Button 可使用內嵌命令 player_map.open_manager 開啟「玩家地圖管理」。面板可保存目前房間、載入既有地圖、刪除保存檔、匯出 JSON 或匯入分享檔。
- 內嵌指令也支援 player_map.save、player_map.load、player_map.list、player_map.delete、player_map.export。保存與載入只在 Play／獨立遊戲執行期使用。
- 地圖格式為 PlumeCorePlayerMap v1。載入時建立新房間，重新生成物件 ID 並重新連接父子階層；不會覆蓋目前房間或開發者原始場景。
- 匯出／匯入為 JSON 檔案，可由玩家互相分享；目前是檔案分享，不包含官方線上地圖伺服器或公開地圖瀏覽市集。
- 安全限制：每張地圖最多 2,000 個節點／4 MB；每個遊戲最多 24 張保存地圖／20 MB。匯入時驗證節點類型、屬性、父子引用與循環；移除任意 JavaScript、指令字串及執行期內部欄位。
- 玩家地圖只保存目前房間及其非全域物件樹。全域物件不會複製到玩家地圖，避免玩家地圖改寫跨房間開發者物件。
- 匯出遊戲需包含 js/player-map-system.js，並提供瀏覽器 IndexedDB 或 localStorage 備援。玩家刪除已保存的地圖，不會刪除已經載入場景中的房間。

UI Button 範例：將「點擊動作」設為「執行內嵌指令」，指令 JSON 設定為：

    [{"command":"player_map.open_manager","parameters":{}}]
