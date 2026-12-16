# PlumeCore 多人伺服器範本

這是交給**遊戲開發者自行部署**的 Node.js 伺服器範本，不是 PlumeCore 平台共用伺服器。PlumeCore 不會替每款遊戲代管房間；開發者可使用自己的電腦、VPS 或支援 Node.js 的主機部署一份。玩家不需要安裝 Node.js，也不需要啟動伺服器。

## Windows 快速啟動

需求：Windows x64 與 Node.js 20 或更新版本。

1. 將整個 `network-server` 資料夾複製到要長時間運作的主機。
2. 第一次執行 `安裝伺服器依賴.bat`。
3. 編輯 `server.config.json`，設定連線埠與房間類型（預設值可直接使用）。
4. 執行 `啟動多人伺服器.bat`。視窗保持開啟時，伺服器就會持續提供房間連線。

也可直接使用終端機：

```powershell
cd network-server
npm install
npm start
```

預設連接埠為 `2567`，房間類型為 `plume_room`。伺服器設定檔：

```json
{
  "port": 2567,
  "roomType": "plume_room",
  "authoritative": false,
  "moveSpeed": 220,
  "simulationRate": 20,
  "worldLimit": 100000
}
```

若修改 `roomType`，PlumeCore Engine Suite 的「房間類型」也必須填入相同值。環境變數 `PORT` 與 `PLUME_ROOM_TYPE` 可以覆蓋設定檔，方便雲端主機部署。

## 玩家如何加入

1. 開發者先把遊戲的伺服器位址設定成自己的公開位址（例如 `https://game.example.com`），並在遊戲內提供房間建立／加入介面。
2. 房主建立房間後，Colyseus 會回傳房間 ID；這個 ID 就是要分享給其他玩家的**房間連線碼**。
3. 其他玩家在遊戲內輸入該連線碼，客戶端使用 `PlumeNetwork.joinById(code)` 加入。若使用自動配對，所有玩家必須使用相同伺服器位址及房間類型。

`roomType` 是伺服器註冊的房間種類，不是玩家分享的連線碼；真正的連線碼是伺服器產生的 `roomId`。伺服器位址可由開發者預先寫入遊戲設定，所以玩家通常只需輸入房間連線碼。

## 網際網路部署注意事項

其他裝置不能用自己的 `localhost` 連到你的電腦。區域網路測試要使用伺服器主機的 LAN IP；跨網際網路遊玩則需把伺服器部署到可公開連線的主機，並設定防火牆／反向代理及 WebSocket。公開 HTTPS 網站請使用 HTTPS/WSS 伺服器位址。GitHub Pages 只託管靜態網站，不會執行 Node.js 伺服器。

伺服器主機需要持續運作，玩家才能連線。這是開發者自己的遊戲服務，不需要 PlumeCore 引擎作者為所有遊戲維護中央伺服器。若想完全不自架伺服器，則必須另選第三方託管服務或採用具備訊號服務的 P2P 架構；單獨一組房間代碼無法取代可連線的主機。

## 目前同步範圍與安全限制

- 房間內玩家加入／離開。
- 2D 場景中物件定義為 Player 的玩家位置。
- 遠端玩家以臨時矩形場景物件顯示，不會寫進專案 JSON。
- `PlumeNetwork.sendEvent(name, data)` 可傳送一般網路事件；遠端接收時會觸發 `PlumeEvents` 的 `NetworkEvent` 以及同名事件。

預設相容模式下，客戶端回報自身座標，伺服器只驗證座標為有限數值且落在 ±100000 範圍內，再將資料同步給其他玩家；此模式不是權威移動，惡意客戶端仍可偽造自己的位置。權威移動模式請參閱下方設定。此範本尚未包含帳號驗證、反作弊、房間密碼、配對大廳、預測／回滾或 3D 同步。正式上線前請補上房間驗證、來源限制、速率限制與伺服器端遊戲規則。

## 可選的伺服器權威移動（第一階段）

將 server.config.json 的 authoritative 改成 true，重新啟動伺服器。Colyseus 房間會在同步狀態中標記 authoritative，忽略客戶端 move 座標封包，改接收 input 方向軸（-1 到 1）與遞增序號；伺服器以 moveSpeed 和 simulationRate 計算位置，對角線輸入會正規化，超出 worldLimit 的座標會被限制，並拒絕重複／倒退序號。若 750 ms 沒有收到新輸入，伺服器會將該玩家輸入歸零，避免斷線後角色持續移動。客戶端會以伺服器同步狀態修正自己的玩家位置。

設定欄位：authoritative（預設 false）、moveSpeed（10～2000，預設 220 世界單位／秒）、simulationRate（5～60 Hz，預設 20）、worldLimit（100～1,000,000，預設 ±100,000）。環境變數 PLUME_AUTHORITATIVE、PLUME_MOVE_SPEED、PLUME_SIMULATION_RATE、PLUME_WORLD_LIMIT 可覆蓋設定檔。

目前權威模式只涵蓋平面方向輸入與位置積分，不包含伺服器端碰撞／重力／關節、生命／傷害／技能、身分驗證、反作弊、預測／回滾或延遲補償。請把它視為從座標中繼升級到伺服器控制移動的第一個基礎，不應當成已完成的競技多人安全架構。
