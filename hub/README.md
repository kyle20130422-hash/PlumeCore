# PlumeCore Hub Web

此版沿用 PlumeCore Hub 的深色緊湊工作區介面，支援本機專案管理、Google 登入與跨裝置雲端同步。

## Google OAuth 一次性設定

Hub 已內建 Supabase Project URL 與公開 Publishable Key，使用者不需要在每台裝置手動輸入設定。登入後 Hub 預設顯示「匿名」，可在頂部帳號列或「雲端專案」的帳號區按「修改匿名」開啟編輯視窗，自訂 1～24 字元顯示名稱；名稱儲存在該 Supabase 帳號的 user metadata，因此跨裝置沿用。Hub 不展示 Google 個人名稱或電子郵件；內部仍以 Supabase 使用者 ID 管理資料所有權。雲端專案資料表 `public.plumecore_projects` 已建立並啟用 RLS；每個使用者只可存取自己的資料列。

首次啟用 Google 登入，管理者仍需設定 OAuth 憑證：

1. 開啟 [Google Cloud OAuth Clients](https://console.cloud.google.com/auth/clients)，建立 OAuth Client ID，類型選「Web application」。
2. Authorized JavaScript origins 加入 `https://kyle20130422-hash.github.io`。
3. Authorized redirect URIs 加入 `https://lwoitoddgblhfjapyhym.supabase.co/auth/v1/callback`。
4. 開啟 [Supabase Google Provider](https://supabase.com/dashboard/project/lwoitoddgblhfjapyhym/auth/providers)，啟用 Google，貼上 Google OAuth Client ID 與 Client Secret，並儲存。
5. 開啟 [Supabase URL Configuration](https://supabase.com/dashboard/project/lwoitoddgblhfjapyhym/auth/url-configuration)，將 Site URL 設為 `https://kyle20130422-hash.github.io/PlumeCore/hub/`，並把相同網址加入 Redirect URLs。
6. 重新開啟 [PlumeCore Hub](https://kyle20130422-hash.github.io/PlumeCore/hub/)，按「Google 登入」。

**安全提醒：** Google Client Secret 只能留在 Supabase 控制台；不要提交到 GitHub，也不要放進前端程式。Hub 只會使用 Supabase Publishable Key，絕不使用 `service_role` 或 secret key。

## 使用雲端同步

1. 建立專案並開啟編輯器。
2. 在編輯器修改內容，等待自動儲存完成。
3. 返回 Hub，在專案的「···」選單選「同步到雲端」。
4. 另一台裝置登入同一 Google 帳號，在「雲端專案」頁按「下載到本機」。

同步採手動上傳／下載，不會在背景自動覆蓋另一台裝置的專案。下載既有本機專案時會先提示確認。

## 本機儲存

Hub 索引存於 IndexedDB `PlumeCoreHubWeb`；引擎資料存於 IndexedDB `PlumeCoreBrowser`，每個專案使用獨立 ID。匯出 JSON 可用來備份或搬移專案。
