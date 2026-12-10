# PlumeCore — 瀏覽器原生遊戲引擎

PlumeCore 已改以 HTML、CSS、JavaScript 作為正式入口。主要引擎核心沿用 PlumeCore2D v11.5.0，免安裝 Electron、NW.js 或 Node.js 即可在現代瀏覽器使用。

## 入口
- `index.html`：GitHub Pages 根目錄入口，直接開啟重新設計的 Hub。\n- `welcome.html`：保留原先的介紹頁。
- `hub/index.html`：PlumeCore Hub Web，專案管理與雲端同步
- `editor/index.html`：PlumeCore2D v11.5.0 編輯器

## 瀏覽器編輯器
- 場景層級、組件、房間、命令、低程式碼、材質、光照、後處理、細部幾何與 PlumeCoreAI。
- 專案 JSON 匯入／下載。
- 專案獨立 ID 與 IndexedDB 自動儲存。
- 匯出單檔 HTML 遊戲。
- PWA 安裝與離線快取。

## Hub Web
- 保留 PlumeCore Hub 的深色緊湊側欄、專案清單、引擎庫與 JSON 存放區設計。
- 建立、搜尋、排序、開啟、匯入與匯出專案。
- Google OAuth 使用 Supabase Auth；雲端資料採 Supabase Postgres + RLS。
- 雲端上傳／下載是明確手動操作，避免兩台裝置默默互相覆蓋。

## Google 登入與雲端同步設定
請先看 `hub/README.md`。需要 Supabase Project URL、Publishable Key，以及在 Supabase Auth Provider 中設定的 Google OAuth Web Client ID / Client Secret。Google Client Secret 只應放在 Supabase Dashboard，不能提交到 GitHub。

雲端表格 SQL 位於 `supabase/migrations/202612100001_plumecore_cloud_projects.sql`。SQL 啟用 RLS，所有資料列以 `auth.uid()` 限制為登入使用者本人。

## 本機執行
GitHub Pages 會以 HTTPS 執行；本機建議用任何靜態 HTTP Server（例如 `npx http-server .`），不要用 `file://`。編輯器主程式可在 `/editor/` 打開，Hub 在 `/hub/`。

## Windows EXE
純瀏覽器不能直接執行本機打包程式，因此此版本提供獨立 HTML 遊戲匯出。Windows EXE 會留給後續可選的雲端建置服務或本機代理，不要求所有編輯器使用者安裝 Electron / NW.js。


## Hub Web 1.2.0
- 左側工作區導覽、中央專案清單、右側即時專案檢視器。
- 引擎庫列出 PlumeCore2D，以及尚未提供的 PlumeCore3D／專業工具預留槽位。
- Pages 根目錄改為直接開啟 Hub；原先介紹頁保留於 `welcome.html`。
- Google OAuth／雲端同步仍需自行設定 Supabase 與 Google OAuth 憑證。
