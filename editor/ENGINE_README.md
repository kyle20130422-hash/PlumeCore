# PlumeCore2D v12.6.0 — 網路多人連線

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

[object Object]