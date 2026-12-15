/* PlumeCore Internationalization
 * Four UI locales: Traditional Chinese, English, Japanese and Korean.
 * Automatic mode uses coarse IP-country inference, then timezone/browser-language fallback.
 * A manual choice is stored locally and always takes precedence.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'PlumeCore.language.preference.v1';
  const GEO_CACHE_KEY = 'PlumeCore.language.geo.v1';
  const GEO_TTL = 24 * 60 * 60 * 1000;
  const LANGS = ['zh-TW', 'en', 'ja', 'ko'];
  const NAMES = {
    'zh-TW': '繁體中文',
    en: 'English',
    ja: '日本語',
    ko: '한국어'
  };
  const AUTO_LABELS = {
    'zh-TW': '自動（依地區）',
    en: 'Auto (region)',
    ja: '自動（地域）',
    ko: '자동(지역)'
  };

  // [Traditional Chinese source, English, Japanese, Korean]
  const ROWS = [
    ['語言','Language','言語','언어'],
    ['語言設定','Language settings','言語設定','언어 설정'],
    ['自動偵測','Auto detect','自動検出','자동 감지'],
    ['首頁','Home','ホーム','홈'],
    ['引擎','Engine','エンジン','엔진'],
    ['功能總覽','Features','機能一覧','기능 개요'],
    ['開始使用','Get started','使い始める','시작하기'],
    ['使用手冊','Documentation','ドキュメント','사용 설명서'],
    ['AI 助手','AI assistant','AI アシスタント','AI 어시스턴트'],
    ['AI 文字索引','AI reference','AI リファレンス','AI 참조'],
    ['從場景到遊戲，','From scenes to games,','シーンからゲームまで、','장면부터 게임까지,'],
    ['在 PlumeCore 完成創作。','create with PlumeCore.','PlumeCore で制作。','PlumeCore에서 제작하세요.'],
    ['開啟 PlumeCore Hub →','Open PlumeCore Hub →','PlumeCore Hub を開く →','PlumeCore Hub 열기 →'],
    ['直接開啟 2D 編輯器','Open the 2D editor','2D エディターを開く','2D 편집기 열기'],
    ['開啟 3D 工作區原型','Open the 3D workspace prototype','3D ワークスペースの試作版を開く','3D 작업 공간 프로토타입 열기'],
    ['閱讀完整使用手冊','Read the full documentation','完全なドキュメントを読む','전체 설명서 읽기'],
    ['瀏覽器即可使用 2D 編輯器 · Hub 管理專案 · 本機 Builder 建置 Windows EXE','Use the 2D editor in your browser · Manage projects in Hub · Build Windows EXE locally','ブラウザーで2D編集 · Hubでプロジェクト管理 · ローカルBuilderでWindows EXEをビルド','브라우저에서 2D 편집 · Hub에서 프로젝트 관리 · 로컬 Builder로 Windows EXE 빌드'],
    ['兩條引擎工作流程','Two engine workflows','2つのエンジンワークフロー','두 가지 엔진 워크플로'],
    ['2D 與 3D 目前提供不同成熟度的功能。3D 是實際 WebGL 場景原型，不代表完整 3D 遊戲執行期已經完成。','The 2D and 3D workflows are at different maturity levels. The 3D workspace is a real WebGL scene prototype, not a completed 3D game runtime.','2Dと3Dでは機能の成熟度が異なります。3Dは実際のWebGLシーン試作環境であり、完成した3Dゲーム実行環境ではありません。','2D와 3D 워크플로의 완성도는 서로 다릅니다. 3D는 실제 WebGL 장면 프로토타입이며 완성된 3D 게임 런타임은 아닙니다.'],
    ['建立矩形、圖片、文字、子物件與父子階層。','Create rectangles, images, text, child objects and parent-child hierarchies.','矩形、画像、テキスト、子オブジェクト、親子階層を作成します。','사각형, 이미지, 텍스트, 하위 개체 및 부모-자식 계층을 만듭니다.'],
    ['使用 Player、Object、Trigger 定義物件用途。','Define object roles with Player, Object and Trigger.','Player、Object、Triggerでオブジェクトの役割を定義します。','Player, Object, Trigger로 개체 역할을 정의합니다.'],
    ['透過組件、命令及 JS 建立遊戲行為。','Build game behavior with components, commands and JavaScript.','コンポーネント、コマンド、JavaScriptでゲームの動作を構築します。','컴포넌트, 명령 및 JavaScript로 게임 동작을 구성합니다.'],
    ['Play 測試，並匯出 HTML、ZIP 或 Windows 建置檔。','Test with Play, then export HTML, ZIP or Windows build files.','Playでテストし、HTML、ZIP、Windowsビルドをエクスポートします。','Play로 테스트한 다음 HTML, ZIP 또는 Windows 빌드 파일로 내보냅니다.'],
    ['PlumeCore 功能總覽','PlumeCore features','PlumeCoreの機能','PlumeCore 기능 개요'],
    ['場景與物件編輯','Scene and object editing','シーンとオブジェクトの編集','장면 및 개체 편집'],
    ['組件、命令與程式碼','Components, commands and code','コンポーネント、コマンド、コード','컴포넌트, 명령 및 코드'],
    ['房間與世界管理','Rooms and world management','ルームとワールド管理','룸 및 월드 관리'],
    ['物理、碰撞與觸發','Physics, collisions and triggers','物理、衝突、トリガー','물리, 충돌 및 트리거'],
    ['資源、Tilemap 與動畫','Assets, Tilemap and animation','アセット、Tilemap、アニメーション','에셋, Tilemap 및 애니메이션'],
    ['遊戲 UI 編輯','Game UI editor','ゲームUI編集','게임 UI 편집'],
    ['材質、光照與後處理','Materials, lighting and post-processing','マテリアル、ライティング、ポストプロセス','머티리얼, 조명 및 후처리'],
    ['音訊與事件系統','Audio and event system','オーディオとイベントシステム','오디오 및 이벤트 시스템'],
    ['Prefab、輸入映射與存檔','Prefabs, input mapping and saves','Prefab、入力マッピング、セーブ','Prefab, 입력 매핑 및 저장'],
    ['遊戲匯出與發佈','Game export and publishing','ゲームのエクスポートと公開','게임 내보내기 및 배포'],
    ['第一次使用：從建立專案到匯出','First use: from project creation to export','初めての利用：プロジェクト作成からエクスポートまで','처음 사용하기: 프로젝트 생성부터 내보내기까지'],
    ['開啟 Hub 並建立專案','Open Hub and create a project','Hubを開いてプロジェクトを作成','Hub를 열고 프로젝트 만들기'],
    ['新增物件與組件','Add objects and components','オブジェクトとコンポーネントを追加','개체 및 컴포넌트 추가'],
    ['Play 測試與儲存','Test and save with Play','Playでテストして保存','Play로 테스트하고 저장'],
    ['匯出並發佈','Export and publish','エクスポートして公開','내보내고 배포하기'],
    ['讓 AI 理解引擎，也理解目前的場景','Help AI understand both the engine and the current scene','AIにエンジンと現在のシーンの両方を理解させる','AI가 엔진과 현재 장면을 모두 이해하도록 하세요'],
    ['AI 可以執行的引擎工具','Engine tools available to AI','AIが利用できるエンジンツール','AI가 사용할 수 있는 엔진 도구'],
    ['權限與金鑰規則','Permissions and API key rules','権限とAPIキーのルール','권한 및 API 키 규칙'],
    ['已知狀態與技術界線','Known status and technical limitations','既知の状態と技術的な制限','현재 상태 및 기술적 한계'],
    ['工作區','Workspace','ワークスペース','작업 공간'],
    ['專案管理','Project management','プロジェクト管理','프로젝트 관리'],
    ['引擎庫','Engine library','エンジンライブラリ','엔진 라이브러리'],
    ['JSON 存放區','JSON storage','JSONストレージ','JSON 저장소'],
    ['匯出中心','Export center','エクスポートセンター','내보내기 센터'],
    ['跨裝置','Cross-device','デバイス間','기기 간'],
    ['雲端專案','Cloud projects','クラウドプロジェクト','클라우드 프로젝트'],
    ['未登入','Not signed in','未ログイン','로그인되지 않음'],
    ['本機模式','Local mode','ローカルモード','로컬 모드'],
    ['瀏覽器儲存','Browser storage','ブラウザーストレージ','브라우저 저장소'],
    ['使用說明','Help','ヘルプ','도움말'],
    ['Google 登入','Sign in with Google','Googleでログイン','Google 로그인'],
    ['＋ 建立專案','＋ Create project','＋ プロジェクトを作成','＋ 프로젝트 만들기'],
    ['建立、開啟與管理你的 PlumeCore 專案。專案可留在本機，也可同步到 Google 帳號雲端。','Create, open and manage PlumeCore projects. Projects can stay local or be synced to your Google account.','PlumeCoreプロジェクトを作成、開く、管理できます。ローカルに保存するか、Googleアカウントのクラウドと同期できます。','PlumeCore 프로젝트를 만들고 열고 관리하세요. 프로젝트는 로컬에 보관하거나 Google 계정 클라우드와 동기화할 수 있습니다.'],
    ['最近修改','Recently modified','最近の更新','최근 수정'],
    ['建立時間','Created','作成日時','생성 시간'],
    ['名稱 A–Z','Name A–Z','名前 A–Z','이름 A–Z'],
    ['匯入 JSON','Import JSON','JSONをインポート','JSON 가져오기'],
    ['正在讀取瀏覽器專案存放區…','Loading browser project storage…','ブラウザーのプロジェクトストレージを読み込み中…','브라우저 프로젝트 저장소를 읽는 중…'],
    ['尚未建立專案','No projects yet','プロジェクトはまだありません','아직 프로젝트가 없습니다'],
    ['建立第一個 PlumeCore 專案。資料會先存在此瀏覽器，也可登入 Google 後同步到雲端。','Create your first PlumeCore project. Data is stored in this browser first; sign in with Google to sync it to the cloud.','最初のPlumeCoreプロジェクトを作成します。データはまずこのブラウザーに保存され、Googleにログインするとクラウドに同期できます。','첫 PlumeCore 프로젝트를 만드세요. 데이터는 먼저 이 브라우저에 저장되며 Google에 로그인하면 클라우드와 동기화할 수 있습니다.'],
    ['建立第一個專案','Create your first project','最初のプロジェクトを作成','첫 프로젝트 만들기'],
    ['專案','Project','プロジェクト','프로젝트'],
    ['引擎','Engine','エンジン','엔진'],
    ['最後修改','Last modified','最終更新','마지막 수정'],
    ['儲存','Save','保存','저장'],
    ['開啟編輯器','Open editor','エディターを開く','편집기 열기'],
    ['瀏覽器執行','Browser runtime','ブラウザー実行','브라우저 실행'],
    ['專案自動儲存','Project auto-save','プロジェクトの自動保存','프로젝트 자동 저장'],
    ['遊戲匯出','Game export','ゲームのエクスポート','게임 내보내기'],
    ['遊戲匯出中心','Game export center','ゲームエクスポートセンター','게임 내보내기 센터'],
    ['網頁遊戲','Web game','ウェブゲーム','웹 게임'],
    ['Windows 桌面遊戲','Windows desktop game','Windowsデスクトップゲーム','Windows 데스크톱 게임'],
    ['單檔可攜 EXE','Portable single-file EXE','単一ファイルのポータブルEXE','단일 파일 포터블 EXE'],
    ['安裝程式 Setup.exe','Installer Setup.exe','インストーラー Setup.exe','설치 프로그램 Setup.exe'],
    ['未封裝資料夾','Unpacked folder','未パッケージフォルダー','압축 해제 폴더'],
    ['標準匯出流程','Standard export workflow','標準エクスポート手順','표준 내보내기 절차'],
    ['本機專案','Local projects','ローカルプロジェクト','로컬 프로젝트'],
    ['資料說明','Data information','データについて','데이터 안내'],
    ['使用 Google 登入','Sign in with Google','Googleでログイン','Google 로그인'],
    ['雲端服務連線','Cloud service connection','クラウドサービス接続','클라우드 서비스 연결'],
    ['我的雲端專案','My cloud projects','自分のクラウドプロジェクト','내 클라우드 프로젝트'],
    ['重新整理','Refresh','更新','새로고침'],
    ['檢視器','Inspector','インスペクター','인스펙터'],
    ['選取的專案','Selected project','選択中のプロジェクト','선택한 프로젝트'],
    ['尚未選取專案','No project selected','プロジェクトが選択されていません','선택된 프로젝트 없음'],
    ['從專案清單選取項目，查看資訊與快速操作。','Select a project from the list to view its details and quick actions.','一覧からプロジェクトを選択すると、詳細とクイック操作を確認できます。','목록에서 프로젝트를 선택해 세부 정보와 빠른 작업을 확인하세요.'],
    ['版本','Version','バージョン','버전'],
    ['儲存狀態','Save status','保存状態','저장 상태'],
    ['工作階段','Session','セッション','세션'],
    ['平台','Platform','プラットフォーム','플랫폼'],
    ['建立新專案','Create new project','新しいプロジェクトを作成','새 프로젝트 만들기'],
    ['專案名稱','Project name','プロジェクト名','프로젝트 이름'],
    ['專案簡介（選填）','Project description (optional)','プロジェクトの説明（任意）','프로젝트 설명(선택 사항)'],
    ['專案類型','Project type','プロジェクトタイプ','프로젝트 유형'],
    ['2D 專案','2D project','2Dプロジェクト','2D 프로젝트'],
    ['3D 專案','3D project','3Dプロジェクト','3D 프로젝트'],
    ['取消','Cancel','キャンセル','취소'],
    ['建立並開啟','Create and open','作成して開く','만들고 열기'],
    ['修改匿名名稱','Edit guest name','ゲスト名を変更','익명 이름 수정'],
    ['顯示名稱','Display name','表示名','표시 이름'],
    ['儲存名稱','Save name','名前を保存','이름 저장'],
    ['＋房間','＋ Room','＋ ルーム','＋ 룸'],
    ['房間設定','Room settings','ルーム設定','룸 설정'],
    ['🖼 專案圖示','🖼 Project icon','🖼 プロジェクトアイコン','🖼 프로젝트 아이콘'],
    ['☁ 連接 Hub 專案','☁ Connect Hub project','☁ Hubプロジェクトに接続','☁ Hub 프로젝트 연결'],
    ['尚未連接專案資料夾','Project folder not connected','プロジェクトフォルダー未接続','프로젝트 폴더가 연결되지 않음'],
    ['安裝 PlumeCore','Install PlumeCore','PlumeCoreをインストール','PlumeCore 설치'],
    ['🎮 按鍵映射','🎮 Input mapping','🎮 入力マッピング','🎮 입력 매핑'],
    ['🧰 外部工具','🧰 External tools','🧰 外部ツール','🧰 외부 도구'],
    ['📂 開啟專案 (JSON)','📂 Open project (JSON)','📂 プロジェクトを開く (JSON)','📂 프로젝트 열기 (JSON)'],
    ['📦 匯出遊戲','📦 Export game','📦 ゲームをエクスポート','📦 게임 내보내기'],
    ['📥 下載 JSON','📥 Download JSON','📥 JSONをダウンロード','📥 JSON 다운로드'],
    ['▶ Play (播放遊戲)','▶ Play (Run game)','▶ Play（ゲームを再生）','▶ Play (게임 실행)'],
    ['場景層級','Scene hierarchy','シーン階層','장면 계층'],
    ['＋ 新增組件','＋ Add component','＋ コンポーネントを追加','＋ 컴포넌트 추가'],
    ['3D 場景物件','3D scene objects','3Dシーンオブジェクト','3D 장면 개체'],
    ['🎯 重置視角','🎯 Reset view','🎯 ビューをリセット','🎯 뷰 초기화'],
    ['◇ 3D 工作區','◇ 3D workspace','◇ 3Dワークスペース','◇ 3D 작업 공간'],
    ['第一人稱','First person','一人称','1인칭'],
    ['第三人稱','Third person','三人称','3인칭'],
    ['非自由視角','Fixed camera','固定カメラ','고정 시점'],
    ['綁定：玩家','Follow: Player','追従：プレイヤー','바인딩: 플레이어'],
    ['攝影機設定','Camera settings','カメラ設定','카메라 설정'],
    ['遊戲視角','Game view','ゲームビュー','게임 뷰'],
    ['重置遊戲縮放','Reset game zoom','ゲームズームをリセット','게임 확대/축소 초기화'],
    ['⌗ 物理除錯','⌗ Physics debug','⌗ 物理デバッグ','⌗ 물리 디버그'],
    ['📐 網格','📐 Grid','📐 グリッド','📐 그리드'],
    ['☀ 光照關閉','☀ Lighting off','☀ ライティングOFF','☀ 조명 끄기'],
    ['光照設定','Lighting settings','ライティング設定','조명 설정'],
    ['場景光照','Scene lighting','シーン照明','장면 조명'],
    ['環境光','Ambient light','環境光','환경광'],
    ['環境色','Ambient color','環境色','환경 색상'],
    ['陰影投射','Cast shadows','影を投射','그림자 투사'],
    ['📺 畫面特效','📺 Screen effects','📺 画面エフェクト','📺 화면 효과'],
    ['🖱 滑鼠游標','🖱 Mouse cursor','🖱 マウスカーソル','🖱 마우스 커서'],
    ['攝影機畫面特效','Camera post-processing','カメラのポストプロセス','카메라 후처리'],
    ['啟用特效','Enable effects','エフェクトを有効化','효과 활성화'],
    ['整體強度','Overall intensity','全体の強度','전체 강도'],
    ['編輯時預覽','Preview while editing','編集中にプレビュー','편집 중 미리보기'],
    ['效果預設','Effect presets','エフェクトプリセット','효과 프리셋'],
    ['無特效（原始遊戲畫面）','No effects (original game image)','エフェクトなし（元のゲーム画面）','효과 없음(원본 게임 화면)'],
    ['老舊電視機 CRT','Vintage CRT','レトロCRT','레트로 CRT'],
    ['掃描線','Scanlines','走査線','스캔라인'],
    ['線條空缺','Line gaps','ラインの欠落','선 간격'],
    ['黑白監視器','Monochrome monitor','白黒モニター','흑백 모니터'],
    ['復古暖色','Retro warm tone','レトロな暖色','레트로 웜톤'],
    ['訊號故障','Signal glitch','信号グリッチ','신호 글리치'],
    ['套用預設','Apply preset','プリセットを適用','프리셋 적용'],
    ['匯入特效','Import effects','エフェクトをインポート','효과 가져오기'],
    ['匯出特效','Export effects','エフェクトをエクスポート','효과 내보내기'],
    ['尚未加入特效','No effects added yet','エフェクトはまだありません','아직 효과가 추가되지 않았습니다'],
    ['滑鼠游標設定','Mouse cursor settings','マウスカーソル設定','마우스 커서 설정'],
    ['圖案','Shape','形状','모양'],
    ['預設箭頭','Default arrow','標準矢印','기본 화살표'],
    ['手指','Pointer hand','指差し','포인터 손'],
    ['十字準星','Crosshair','十字カーソル','십자선'],
    ['移動','Move','移動','이동'],
    ['抓取','Grab','つかむ','잡기'],
    ['抓住','Grabbing','つかんでいる','잡는 중'],
    ['等待','Wait','待機','대기'],
    ['說明','Help','ヘルプ','도움말'],
    ['文字選取','Text select','テキスト選択','텍스트 선택'],
    ['禁止','Not allowed','禁止','금지'],
    ['放大','Zoom in','拡大','확대'],
    ['縮小','Zoom out','縮小','축소'],
    ['自訂圖片','Custom image','カスタム画像','사용자 지정 이미지'],
    ['隱藏游標','Hide cursor','カーソルを隠す','커서 숨기기'],
    ['上傳自訂圖案（PNG／JPG／WebP）','Upload custom image (PNG/JPG/WebP)','カスタム画像をアップロード（PNG/JPG/WebP）','사용자 지정 이미지 업로드(PNG/JPG/WebP)'],
    ['尚未上傳自訂圖案','No custom image uploaded','カスタム画像は未アップロード','사용자 지정 이미지가 업로드되지 않음'],
    ['熱點 X','Hotspot X','ホットスポット X','핫스팟 X'],
    ['✔ 系統正常','✔ System ready','✔ システム正常','✔ 시스템 정상'],
    ['清除','Clear','クリア','지우기'],
    ['執行指令','Run command','コマンドを実行','명령 실행'],
    ['屬性檢查器','Inspector','インスペクター','인스펙터'],
    ['3D 物件屬性','3D object properties','3Dオブジェクトのプロパティ','3D 개체 속성'],
    ['名稱','Name','名前','이름'],
    ['位置 X','Position X','位置 X','위치 X'],
    ['位置 Y','Position Y','位置 Y','위치 Y'],
    ['位置 Z','Position Z','位置 Z','위치 Z'],
    ['旋轉 X°','Rotation X°','回転 X°','회전 X°'],
    ['旋轉 Y°','Rotation Y°','回転 Y°','회전 Y°'],
    ['旋轉 Z°','Rotation Z°','回転 Z°','회전 Z°'],
    ['縮放 X','Scale X','スケール X','크기 X'],
    ['縮放 Y','Scale Y','スケール Y','크기 Y'],
    ['縮放 Z','Scale Z','スケール Z','크기 Z'],
    ['顏色','Color','色','색상'],
    ['材質模型','Material model','マテリアルモデル','머티리얼 모델'],
    ['標準','Standard','標準','표준'],
    ['鏡面','Mirror','ミラー','거울'],
    ['自發光','Emissive','発光','발광'],
    ['玻璃','Glass','ガラス','유리'],
    ['金屬','Metal','金属','금속'],
    ['霧面','Matte','マット','무광'],
    ['磨砂玻璃','Frosted glass','すりガラス','반투명 유리'],
    ['不透明度','Opacity','不透明度','불투명도'],
    ['粗糙度','Roughness','粗さ','거칠기'],
    ['金屬度','Metalness','メタリック','금속성'],
    ['自發光強度','Emissive intensity','発光強度','발광 강도'],
    ['附加元件','Attached components','追加コンポーネント','추가 컴포넌트'],
    ['選擇元件…','Select component…','コンポーネントを選択…','컴포넌트 선택…'],
    ['＋ 加入元件','＋ Add component','＋ コンポーネントを追加','＋ 컴포넌트 추가'],
    ['尚未新增元件','No components added','コンポーネントはまだありません','아직 컴포넌트가 없습니다'],
    ['JS 腳本（資料欄位）','JavaScript script (data field)','JavaScriptスクリプト（データ欄）','JavaScript 스크립트(데이터 필드)'],
    ['單行指令（資料欄位）','Single-line command (data field)','1行コマンド（データ欄）','한 줄 명령(데이터 필드)'],
    ['目前綁定：','Current target:','現在の対象：','현재 대상:'],
    ['看向 X','Look at X','注視 X','바라볼 X'],
    ['看向 Y','Look at Y','注視 Y','바라볼 Y'],
    ['看向 Z','Look at Z','注視 Z','바라볼 Z'],
    ['方向光強度','Directional light intensity','指向性ライトの強度','방향광 강도'],
    ['全域物件','Global object','グローバルオブジェクト','전역 개체'],
    ['出現於房間','Visible in rooms','表示するルーム','표시할 룸'],
    ['選取物件後載入房間清單。','Select an object to load the room list.','オブジェクトを選択するとルーム一覧を読み込みます。','개체를 선택하면 룸 목록을 불러옵니다.'],
    ['類型：Node','Type: Node','タイプ：Node','유형: Node'],
    ['🎨 材質細部編輯','🎨 Material details','🎨 マテリアル詳細編集','🎨 머티리얼 세부 편집'],
    ['反射率','Reflectivity','反射率','반사율'],
    ['折射率 IOR','Index of refraction (IOR)','屈折率 IOR','굴절률 IOR'],
    ['折射強度','Refraction strength','屈折強度','굴절 강도'],
    ['透射率','Transmission','透過率','투과율'],
    ['霧化','Frosting','曇り','서리 효과'],
    ['厚度','Thickness','厚さ','두께'],
    ['材質色調','Material tint','マテリアルの色調','머티리얼 색조'],
    ['發光顏色','Emissive color','発光色','발광 색상'],
    ['發光半徑','Glow radius','発光半径','발광 반경'],
    ['透明塗層','Clearcoat','クリアコート','클리어 코트'],
    ['塗層粗糙度','Coat roughness','コートの粗さ','코트 거칠기'],
    ['鏡面模糊','Mirror blur','ミラーのぼかし','거울 흐림'],
    ['投射陰影','Cast shadows','影を投射','그림자 투사'],
    ['混合模式','Blend mode','ブレンドモード','혼합 모드'],
    ['正常','Normal','通常','보통'],
    ['加亮（Add）','Add','加算','더하기'],
    ['濾色（Screen）','Screen','スクリーン','스크린'],
    ['相乘（Multiply）','Multiply','乗算','곱하기'],
    ['☀ 2D 點光源','☀ 2D point light','☀ 2Dポイントライト','☀ 2D 점 광원'],
    ['光源顏色','Light color','ライトの色','광원 색상'],
    ['照射半徑','Light radius','照射半径','조명 반경'],
    ['光照強度','Light intensity','光の強度','조명 강도'],
    ['啟用光源','Enable light','ライトを有効化','광원 활성화'],
    ['物品定義','Object definition','オブジェクト定義','개체 정의'],
    ['Object（一般物件）','Object (general object)','Object（一般オブジェクト）','Object(일반 개체)'],
    ['Player（玩家）','Player','Player（プレイヤー）','Player(플레이어)'],
    ['Trigger（觸發器）','Trigger','Trigger（トリガー）','Trigger(트리거)'],
    ['點擊觸發','Click trigger','クリックトリガー','클릭 트리거'],
    ['物件','Object','オブジェクト','개체'],
    ['元件設定','Component settings','コンポーネント設定','컴포넌트 설정'],
    ['子文字設定','Child text settings','子テキスト設定','하위 텍스트 설정'],
    ['子物品設定','Child object settings','子オブジェクト設定','하위 개체 설정'],
    ['移動組件設定','Movement component settings','移動コンポーネント設定','이동 컴포넌트 설정'],
    ['重力設定','Gravity settings','重力設定','중력 설정'],
    ['跳躍組件設定','Jump component settings','ジャンプコンポーネント設定','점프 컴포넌트 설정'],
    ['邊界彈跳設定','Boundary bounce settings','境界バウンス設定','경계 튕김 설정'],
    ['粒子系統設定','Particle system settings','パーティクルシステム設定','파티클 시스템 설정'],
    ['外觀設定','Appearance settings','外観設定','외관 설정'],
    ['房間','Room','ルーム','룸'],
    ['匯入','Import','インポート','가져오기'],
    ['匯出','Export','エクスポート','내보내기'],
    ['建立','Create','作成','만들기'],
    ['開啟','Open','開く','열기'],
    ['儲存','Save','保存','저장'],
    ['刪除','Delete','削除','삭제'],
    ['新增','Add','追加','추가'],
    ['編輯','Edit','編集','편집'],
    ['設定','Settings','設定','설정'],
    ['啟用','Enable','有効化','활성화'],
    ['停用','Disable','無効化','비활성화'],
    ['自動','Automatic','自動','자동'],
    ['手動','Manual','手動','수동'],
    ['名稱 A–Z','Name A–Z','名前 A–Z','이름 A–Z'],
    ['English','English','English','English'],
    ['繁體中文','Traditional Chinese','繁体字中国語','번체 중국어'],
    ['日本語','Japanese','日本語','일본어'],
    ['한국어','Korean','韓国語','한국어']
  ];

  const DICT = Object.create(null);
  for (const row of ROWS) {
    DICT[row[0]] = { en: row[1], ja: row[2], ko: row[3] };
  }

  let activeLanguage = 'zh-TW';
  let preference = 'auto';
  let observer = null;
  const originalText = new WeakMap();
  const lastText = new WeakMap();
  const originalAttrs = new WeakMap();
  const lastAttrs = new WeakMap();

  function normalizeLanguage(value) {
    const valueText = String(value || '').trim().toLowerCase();
    if (valueText === 'zh' || valueText.startsWith('zh-')) return 'zh-TW';
    if (valueText === 'en' || valueText.startsWith('en-')) return 'en';
    if (valueText === 'ja' || valueText.startsWith('ja-')) return 'ja';
    if (valueText === 'ko' || valueText.startsWith('ko-')) return 'ko';
    return null;
  }

  function countryLanguage(code) {
    const country = String(code || '').toUpperCase();
    if (country === 'JP') return 'ja';
    if (country === 'KR') return 'ko';
    if (['TW', 'HK', 'MO', 'CN', 'SG'].includes(country)) return 'zh-TW';
    if (country) return 'en';
    return null;
  }

  function browserLanguage() {
    const langs = Array.isArray(navigator.languages) ? navigator.languages : [navigator.language];
    for (const item of langs) {
      const normalized = normalizeLanguage(item);
      if (normalized) return normalized;
    }
    return null;
  }

  function timezoneLanguage() {
    let zone = '';
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) {}
    if (zone === 'Asia/Tokyo') return 'ja';
    if (zone === 'Asia/Seoul') return 'ko';
    if (['Asia/Taipei', 'Asia/Hong_Kong', 'Asia/Macau', 'Asia/Shanghai', 'Asia/Singapore'].includes(zone)) return 'zh-TW';
    return null;
  }

  function getStoredPreference() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'auto' || LANGS.includes(stored)) return stored;
    } catch (_) {}
    return 'auto';
  }

  function cacheGeo(code) {
    try { localStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ country: code, at: Date.now() })); } catch (_) {}
  }

  function readGeoCache() {
    try {
      const value = JSON.parse(localStorage.getItem(GEO_CACHE_KEY) || 'null');
      if (value && value.country && Date.now() - Number(value.at) < GEO_TTL) return String(value.country);
    } catch (_) {}
    return '';
  }

  async function detectCountryByIP() {
    const cached = readGeoCache();
    if (cached) return cached;
    if (typeof fetch !== 'function') return '';
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), 3500) : null;
    try {
      const response = await fetch('https://ipwho.is/', {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller ? controller.signal : undefined
      });
      if (!response.ok) return '';
      const data = await response.json();
      if (data && data.success && data.country_code) {
        const country = String(data.country_code).toUpperCase();
        cacheGeo(country);
        return country;
      }
    } catch (_) {
      // Network geolocation is best-effort. Browser language and timezone remain available.
    } finally {
      if (timeout) clearTimeout(timeout);
    }
    return '';
  }

  async function detectAutomaticLanguage() {
    const country = await detectCountryByIP();
    const fromCountry = countryLanguage(country);
    if (fromCountry) return fromCountry;
    return timezoneLanguage() || browserLanguage() || 'en';
  }

  function t(source) {
    const key = String(source == null ? '' : source);
    if (!key || activeLanguage === 'zh-TW') return key;
    const entry = DICT[key];
    return entry && entry[activeLanguage] ? entry[activeLanguage] : key;
  }

  function skipElement(element) {
    if (!element || element.nodeType !== 1) return false;
    return /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE|KBD|SAMP|INPUT)$/i.test(element.tagName)
      || element.isContentEditable
      || element.closest('[data-no-translate],script,style,textarea,code,pre,[contenteditable="true"]') !== null;
  }

  function translateTextNode(node) {
    if (!node || node.nodeType !== 3 || !node.parentElement || skipElement(node.parentElement)) return;
    const current = node.nodeValue || '';
    const previousRendered = lastText.get(node);
    if (previousRendered === undefined) originalText.set(node, current);
    else if (current !== previousRendered) originalText.set(node, current);
    const source = originalText.get(node) || '';
    const leading = (source.match(/^\s*/) || [''])[0];
    const trailing = (source.match(/\s*$/) || [''])[0];
    const body = source.slice(leading.length, source.length - trailing.length);
    const translated = leading + t(body) + trailing;
    if (current !== translated) node.nodeValue = translated;
    lastText.set(node, translated);
  }

  function translateAttribute(element, name) {
    const value = element.getAttribute(name);
    if (value == null) return;
    let originals = originalAttrs.get(element);
    let rendered = lastAttrs.get(element);
    if (!originals) { originals = Object.create(null); originalAttrs.set(element, originals); }
    if (!rendered) { rendered = Object.create(null); lastAttrs.set(element, rendered); }
    if (!(name in originals)) originals[name] = value;
    else if (rendered[name] !== undefined && value !== rendered[name]) originals[name] = value;
    const translated = t(originals[name]);
    if (value !== translated) element.setAttribute(name, translated);
    rendered[name] = translated;
  }

  function translateSubtree(root) {
    if (!root || !global.document) return;
    const doc = global.document;
    if (root.nodeType === 3) { translateTextNode(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) translateTextNode(node);
    const elements = root.nodeType === 1 ? [root, ...root.querySelectorAll('*')] : [...root.querySelectorAll('*')];
    for (const el of elements) {
      if (skipElement(el)) continue;
      for (const attr of ['placeholder', 'title', 'aria-label', 'alt']) translateAttribute(el, attr);
      if ((el.tagName === 'INPUT' || el.tagName === 'BUTTON') && ['button', 'submit', 'reset'].includes((el.type || '').toLowerCase()) && el.value) translateAttribute(el, 'value');
    }
  }

  function makeSelector() {
    if (!global.document || document.getElementById('plumeLanguageControl')) return;
    const host = document.querySelector('header .header-actions')
      || document.querySelector('header .top-actions')
      || document.querySelector('header .nav-actions')
      || document.querySelector('header .nav')
      || document.querySelector('header nav')
      || document.querySelector('header')
      || document.querySelector('.topbar');
    if (!host) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'pc-language-control';
    wrapper.id = 'plumeLanguageControl';
    wrapper.innerHTML = '<span class="pc-language-globe" aria-hidden="true">◎</span><label for="plumeLanguageSelect">Language</label><select id="plumeLanguageSelect" aria-label="Language settings"><option value="auto"></option><option value="zh-TW">繁體中文</option><option value="en">English</option><option value="ja">日本語</option><option value="ko">한국어</option></select>';
    const style = document.createElement('style');
    style.textContent = '.pc-language-control{display:inline-flex;align-items:center;gap:5px;margin:0 0 0 8px;padding:4px 7px;border:1px solid rgba(150,170,200,.28);border-radius:7px;background:rgba(12,18,27,.72);color:inherit;font:inherit;white-space:nowrap;flex-shrink:0}.pc-language-control label{font-size:11px;opacity:.78}.pc-language-globe{font-size:15px;line-height:1}.pc-language-control select{max-width:126px;min-width:92px;padding:3px 4px;border:0;outline:0;background:transparent;color:inherit;font:inherit;font-size:11px}.pc-language-control option{background:#182131;color:#eef4ff}@media(max-width:760px){.pc-language-control{gap:3px;margin-left:4px;padding:3px 5px}.pc-language-control label{display:none}.pc-language-control select{min-width:82px;max-width:92px}}';
    document.head.appendChild(style);
    host.appendChild(wrapper);
    const select = wrapper.querySelector('select');
    select.addEventListener('change', () => setLanguage(select.value));
  }

  function refreshSelector() {
    const select = global.document && document.getElementById('plumeLanguageSelect');
    if (!select) return;
    const autoOption = select.querySelector('option[value="auto"]');
    if (autoOption) autoOption.textContent = AUTO_LABELS[activeLanguage] || 'Auto';
    select.value = preference;
    const control = document.getElementById('plumeLanguageControl');
    if (control) {
      const label = control.querySelector('label');
      if (label) label.textContent = t('語言');
      select.setAttribute('aria-label', t('語言設定'));
      control.title = t('語言設定');
    }
  }

  function applyLanguage(language) {
    activeLanguage = LANGS.includes(language) ? language : 'zh-TW';
    if (global.document) {
      document.documentElement.lang = activeLanguage === 'zh-TW' ? 'zh-TW' : activeLanguage;
      translateSubtree(document.documentElement);
      refreshSelector();
      global.dispatchEvent(new CustomEvent('plumecore:languagechange', { detail: { language: activeLanguage, preference } }));
    }
    return activeLanguage;
  }

  async function setLanguage(value) {
    preference = value === 'auto' ? 'auto' : (LANGS.includes(value) ? value : 'auto');
    try { localStorage.setItem(STORAGE_KEY, preference); } catch (_) {}
    if (preference === 'auto') {
      // Apply a zero-network fallback immediately, then refine it with IP region.
      applyLanguage(timezoneLanguage() || browserLanguage() || 'en');
      const detected = await detectAutomaticLanguage();
      if (preference === 'auto') applyLanguage(detected);
    } else {
      applyLanguage(preference);
    }
    refreshSelector();
    return activeLanguage;
  }

  function startObserver() {
    if (!global.document || typeof MutationObserver !== 'function' || observer) return;
    observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'characterData') translateTextNode(record.target);
        for (const node of record.addedNodes || []) translateSubtree(node);
        if (record.type === 'attributes') translateAttribute(record.target, record.attributeName);
      }
    });
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label', 'alt', 'value']
    });
  }

  async function init() {
    if (!global.document) return;
    preference = getStoredPreference();
    makeSelector();
    startObserver();
    translateSubtree(document.documentElement);
    if (preference === 'auto') {
      applyLanguage(timezoneLanguage() || browserLanguage() || 'en');
      const detected = await detectAutomaticLanguage();
      if (preference === 'auto') applyLanguage(detected);
    } else {
      applyLanguage(preference);
    }
    refreshSelector();
  }

  const api = {
    t,
    init,
    setLanguage,
    getLanguage: () => activeLanguage,
    getPreference: () => preference,
    detectAutomaticLanguage,
    normalizeLanguage,
    countryLanguage,
    languages: LANGS.slice()
  };
  global.PlumeI18n = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  if (global.document) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
