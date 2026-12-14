# PlumeCore Colyseus Server

這是 PlumeCore 2D 多人連線的獨立伺服器範本。伺服器使用 Colyseus 0.18.12，瀏覽器客戶端使用 @colyseus/sdk 0.18.10，提供房間、玩家清單、位置同步與自訂網路事件。

## 本機啟動

需要 Node.js 20 或更新版本。

```powershell
cd network-server
npm install
npm start
```

伺服器預設監聽 `2567` 埠。回到 PlumeCore 的「引擎工作區 → 網路多人」，伺服器位址填：

```
http://localhost:2567
```

按「自動配對／建立房間」。再開另一個瀏覽器分頁，使用同一個伺服器位址與房間名稱，即可加入同一個房間。

## 區域網路／公開部署

其他裝置不能使用自己的 `localhost` 連到你的電腦；請改填伺服器主機的 LAN IP。公開部署時，伺服器必須能接受 WebSocket 連線，正式 HTTPS 網站請使用 HTTPS/WSS 服務位址。

GitHub Pages 只託管靜態網站，不能執行這個 Node.js 房間伺服器。請把此資料夾部署到支援 Node.js 的主機，再把伺服器 URL 填回 PlumeCore。

## 目前同步範圍

- 房間內玩家加入／離開。
- 2D 場景中物件定義為 Player 的玩家位置。
- 遠端玩家以臨時矩形場景物件顯示，不會寫進專案 JSON。
- `PlumeNetwork.sendEvent(name, data)` 可傳送一般網路事件；遠端接收時會觸發 `PlumeEvents` 的 `NetworkEvent` 以及同名事件。

目前客戶端回報自身座標，伺服器僅驗證座標為有限數值且落在 ±100000 範圍內，並將它寫入房間狀態同步給其他玩家。這是伺服器維護的房間狀態，不是伺服器權威移動、碰撞或戰鬥規則；有惡意客戶端時，仍可偽造自己的位置。

此範本是第一階段的即時同步基礎，不包含帳號驗證、反作弊、遊戲規則權威判定、回滾／預測、配對大廳或 3D 同步。正式上線前請加上房間驗證、來源限制、速率限制與伺服器端遊戲規則。
