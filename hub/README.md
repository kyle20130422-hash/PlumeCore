# PlumeCore Hub Web

此版沿用 PlumeCore Hub 原有的深色緊湊側欄、專案管理清單、引擎庫與 JSON 存放區介面；新增雲端專案頁、Google 登入與跨裝置專案同步。

## Google OAuth 與 Supabase 設定
1. 建立或選擇專供 PlumeCore 使用的 Supabase 專案。
2. 在 Supabase SQL Editor 執行 `supabase/migrations/202612100001_plumecore_cloud_projects.sql`。
3. 在 Supabase Dashboard → Authentication → Providers 啟用 Google，設定 Google OAuth Web Client ID 與 Client Secret。
4. 在 Google Cloud OAuth Client 的 Authorized redirect URIs 加入 Supabase Auth 頁面顯示的 Callback URL（通常為 `https://<project-ref>.supabase.co/auth/v1/callback`）。
5. 在 Supabase Authentication → URL Configuration，將 Site URL 設為正式 Hub 網址，並加入該 Hub 網址的 Redirect URL（例如 `https://<account>.github.io/PlumeCore/hub/`）。
6. 開啟 PlumeCore Hub →「雲端專案」，填入 Supabase Project URL 與 Publishable Key，儲存後按「使用 Google 登入」。

**安全提醒：** Google Client Secret 只能設定在 Supabase Auth Provider，不能放入 GitHub、HTML、JavaScript 或 Hub 設定。前端只使用 Supabase Publishable Key；專案表透過 RLS 限制每位使用者只能存取自己的列。

## 使用雲端同步
1. 建立專案並開啟編輯器。
2. 在編輯器修改內容，等自動儲存後返回 Hub。
3. 專案的「···」選單選「同步到雲端」。
4. 另一台裝置開啟同一個 PlumeCore Hub，登入同一 Google 帳號，在「雲端專案」頁按「下載到本機」。

同步採手動上傳／下載，不會在背景自動覆蓋另一台裝置的專案。下載既有本機專案時會先提示確認。

## 專案儲存格式
Hub 索引存於 IndexedDB `PlumeCoreHubWeb`；引擎資料存於 IndexedDB `PlumeCoreBrowser`，每個專案使用 `PlumeCore.autosave.v11.<project-id>` 作為獨立 key。匯出 JSON 可供備份或搬移。
