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
    ['引擎工作室','Engine Studio','エンジンスタジオ','엔진 스튜디오'],
    ['引擎工作室設定','Engine Studio settings','エンジンスタジオ設定','엔진 스튜디오 설정'],
    ['調整 PlumeCore 工作室的介面語言。Hub 與工作室共用同一份語言偏好。','Change the PlumeCore Studio interface language. Hub and Studio share the same language preference.','PlumeCoreスタジオの表示言語を変更します。Hubとスタジオで同じ言語設定を共有します。','PlumeCore 스튜디오 인터페이스 언어를 변경합니다. Hub와 스튜디오는 동일한 언어 설정을 공유합니다.'],
    ['語言偏好已儲存於此瀏覽器，Hub 與工作室會自動同步。','Your language preference is saved in this browser and synchronized between Hub and Studio.','言語設定はこのブラウザーに保存され、Hubとスタジオ間で自動的に同期されます。','언어 설정은 이 브라우저에 저장되며 Hub와 스튜디오 간에 자동으로 동기화됩니다.'],
    ['介面語言','Interface language','表示言語','인터페이스 언어'],
    ['程式語言','Programming language','プログラミング言語','프로그래밍 언어'],
    ['新建節點預設語言','Default language for new nodes','新規ノードの既定言語','새 노드 기본 언어'],
    ['此節點程式語言','Script language for this node','このノードのスクリプト言語','이 노드의 스크립트 언어'],
    ['語言標記只會更新宣告，不會改寫程式碼。','The language label updates the declaration only; it does not rewrite source code.','言語ラベルは宣言のみを更新し、ソースコードは書き換えません。','언어 표시는 선언만 변경하며 소스 코드를 다시 작성하지 않습니다.'],
    ['節點程式語言','Node script language','ノードのスクリプト言語','노드 스크립트 언어'],
    ['專案程式語言','Project script language','プロジェクトのスクリプト言語','프로젝트 스크립트 언어'],
    ['目前專案語言','Current project language','現在のプロジェクト言語','현재 프로젝트 언어'],
    ['程式碼節點數','Scripted nodes','スクリプトを含むノード','스크립트가 있는 노드'],
    ['目前選取節點','Selected node','選択中のノード','선택한 노드'],
    ['目前程式語言','Current script language','現在のスクリプト言語','현재 스크립트 언어'],
    ['主控台','Console','コンソール','콘솔'],
    ['應用程式設定','Application settings','アプリケーション設定','애플리케이션 설정'],
    ['調整 PlumeCore 引擎的介面語言。語言選擇會自動保存在此瀏覽器。','Change the PlumeCore Engine interface language. Your selection is saved automatically in this browser.','PlumeCoreエンジンの表示言語を変更します。選択内容はこのブラウザーに自動保存されます。','PlumeCore 엔진 인터페이스 언어를 변경합니다. 선택한 언어는 이 브라우저에 자동 저장됩니다.'],
    ['調整 PlumeCore Hub 的介面語言。此設定也會套用至引擎工作區。','Change the PlumeCore Hub interface language. This setting also applies to the Engine workspace.','PlumeCore Hubの表示言語を変更します。この設定はエンジンワークスペースにも適用されます。','PlumeCore Hub 인터페이스 언어를 변경합니다. 이 설정은 엔진 작업 공간에도 적용됩니다.'],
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


  const EXTRA_ROWS = [
    ['顯示方式','Display mode','表示方式','표시 방식'],
    ['長條血量','Bar health','バー形式の体力','막대형 체력'],
    ['心心制','Hearts','ハート形式の体力','하트 방식 체력'],
    ['心心數量','Heart count','ハート数','하트 수'],
    ['心心大小','Heart size','ハートのサイズ','하트 크기'],
    ['心心間距','Heart spacing','ハート間隔','하트 간격'],
    ['滿血心心圖片','Full-health heart image','満タン時のハート画像','가득 찬 하트 이미지'],
    ['失去血量心心圖片','Empty-heart image','体力を失ったハート画像','체력을 잃은 하트 이미지'],
    ['清除圖片','Clear image','画像を消去','이미지 지우기'],
    ['房間設定','Room Settings','ルーム設定','방 설정'],
    ['1. 選擇房間','1. Select a room','1. 部屋を選択','1. 방 선택'],
    ['2. 此房間的編輯模式','2. Editor mode for this room','2. この部屋の編集モード','2. 이 방의 편집 모드'],
    ['3. 刪除房間','3. Delete room','3. 部屋を削除','3. 방 삭제'],
    ['每次切換到此房間時會自動載入對應工作區。','The matching workspace loads automatically when you enter this room.','この部屋に切り替えると対応する編集画面が自動で読み込まれます。','이 방으로 전환하면 해당 편집 작업 공간이 자동으로 불러와집니다.'],
    ['選擇模式後，下次切換到這個房間時會自動載入對應工作區。','The selected mode loads automatically the next time you switch to this room.','選択したモードは、次回この部屋に切り替えたときに自動で読み込まれます。','선택한 모드는 다음에 이 방으로 전환할 때 자동으로 불러옵니다.'],
    ['刪除房間會永久移除其中的 2D 物件與 3D 場景，刪除後不可回去。','Deleting a room permanently removes its 2D objects and 3D scene. This cannot be undone.','部屋を削除すると、2Dオブジェクトと3Dシーンが完全に削除され、元に戻せません。','방을 삭제하면 2D 개체와 3D 장면이 영구 삭제되며 되돌릴 수 없습니다.'],
    ['進階房間模擬與載入設定','Advanced room simulation and loading settings','部屋のシミュレーションと読み込みの詳細設定','방 시뮬레이션 및 로드 고급 설정'],
    ['非活動房間模擬','Inactive room simulation','非アクティブな部屋のシミュレーション','비활성 방 시뮬레이션'],
    ['完全暫停','Fully paused','完全停止','완전히 일시 중지'],
    ['低頻模擬','Low-frequency simulation','低頻度シミュレーション','저주파 시뮬레이션'],
    ['低頻更新次數（Hz）','Low-frequency update rate (Hz)','低頻度更新回数（Hz）','저주파 업데이트 횟수(Hz)'],
    ['自動載入','Automatic loading','自動読み込み','자동 로드'],
    ['手動載入','Manual loading','手動読み込み','수동 로드'],
    ['3D 光源','3D Light','3Dライト','3D 광원'],
    ['3D 碰撞盒','3D Box Collider','3Dボックスコライダー','3D 박스 콜라이더'],
    ['啟用光源','Enable light','ライトを有効化','광원 활성화'],
    ['光源顏色','Light color','ライトの色','광원 색상'],
    ['光照強度','Light intensity','光の強さ','광도'],
    ['照射距離','Light distance','照射距離','조사 거리'],
    ['顯示碰撞盒','Show collider outline','コライダー枠を表示','콜라이더 윤곽 표시'],
    ['觸發器（不阻擋）','Trigger (non-blocking)','トリガー（通過可能）','트리거(비차단)'],
    ['目前提供編輯器碰撞輪廓預覽；3D 物理求解尚未接入。','Editor-only collider preview; 3D physics solving is not connected yet.','エディター上のコライダー表示のみです。3D物理演算は未実装です。','편집기용 콜라이더 미리보기입니다. 3D 물리 해석은 아직 연결되지 않았습니다.'],
    ['質量','Mass','質量','질량'],
    ['受重力','Use gravity','重力を使用','중력 사용'],
    ['運動學物件','Kinematic object','キネマティックオブジェクト','키네마틱 개체'],
    ['目前保存剛體參數；3D 物理求解尚未接入。','Rigidbody settings are saved, but 3D physics solving is not connected yet.','剛体パラメーターは保存されますが、3D物理演算は未実装です。','리지드바디 설정은 저장되지만 3D 물리 해석은 아직 연결되지 않았습니다.'],
    ['複製','Duplicate','複製','복제'],
    ['刪除物件','Delete object','オブジェクトを削除','개체 삭제'],
    ['＋ 光源','＋ Light','＋ ライト','＋ 광원'],

    ['文字標籤','Text label','テキストラベル','텍스트 레이블'],
    ['按鈕','Button','ボタン','버튼'],
    ['時間','Time','時間','시간'],
    ['隨機','Random','ランダム','무작위'],
    ['勾選項目','Checkbox','チェックボックス','체크 항목'],
    ['數值','Number','数値','숫자'],
    ['顯示層級','Display order','表示順序','표시 순서'],
    ['設計寬度','Design width','デザイン幅','디자인 너비'],
    ['設計高度','Design height','デザイン高さ','디자인 높이'],
    ['接收 UI 點擊','Receive UI clicks','UIクリックを受け取る','UI 클릭 받기'],
    ['顯示 UI','Show UI','UIを表示','UI 표시'],
    ['背景色','Background color','背景色','배경색'],
    ['邊框色','Border color','枠線色','테두리 색상'],
    ['邊框寬度','Border width','枠線の太さ','테두리 두께'],
    ['圓角','Corner radius','角丸','모서리 반경'],
    ['錨點','Anchor','アンカー','앵커'],
    ['字體大小','Font size','フォントサイズ','글꼴 크기'],
    ['字體','Font','フォント','글꼴'],
    ['文字顏色','Text color','文字色','텍스트 색상'],
    ['自動換行','Word wrap','自動折り返し','자동 줄바꿈'],
    ['對齊','Alignment','配置','정렬'],
    ['按鈕文字','Button text','ボタンテキスト','버튼 텍스트'],
    ['按鈕色','Button color','ボタン色','버튼 색상'],
    ['滑鼠懸停色','Hover color','ホバー色','마우스 오버 색상'],
    ['文字色','Text color','文字色','텍스트 색상'],
    ['點擊動作','Click action','クリック動作','클릭 동작'],
    ['內嵌指令（JSON 陣列）','Embedded commands (JSON array)','埋め込みコマンド（JSON配列）','내장 명령(JSON 배열)'],
    ['事件名稱','Event name','イベント名','이벤트 이름'],
    ['目標物件名稱','Target object name','対象オブジェクト名','대상 개체 이름'],
    ['動作數值','Action value','アクション値','동작 값'],
    ['標籤','Label','ラベル','레이블'],
    ['秒數','Seconds','秒数','초'],
    ['執行中','Running','実行中','실행 중'],
    ['開始遊戲時啟動','Start when the game starts','ゲーム開始時に起動','게임 시작 시 실행'],
    ['結束事件','End event','終了イベント','종료 이벤트'],
    ['時間格式','Time format','時間形式','시간 형식'],
    ['手動數值','Manual value','手動値','수동 값'],
    ['最大值','Maximum','最大値','최댓값'],
    ['顯示數值','Show value','値を表示','값 표시'],
    ['血條顏色','Health bar color','体力バーの色','체력 바 색상'],
    ['最小值','Minimum','最小値','최솟값'],
    ['開始時抽取','Roll on start','開始時に抽選','시작 시 추첨'],
    ['自動重抽','Auto reroll','自動再抽選','자동 재추첨'],
    ['重抽間隔','Reroll interval','再抽選間隔','재추첨 간격'],
    ['目前數值','Current value','現在値','현재 값'],
    ['填充色','Fill color','塗りつぶし色','채우기 색상'],
    ['預設勾選','Checked by default','初期状態でチェック','기본 선택'],
    ['勾選框大小','Checkbox size','チェックボックスのサイズ','체크 상자 크기'],
    ['勾選顏色','Check color','チェック色','체크 색상'],
    ['每次變化','Change per step','1回あたりの変化量','단계별 변화량'],
    ['軌道顏色','Track color','トラック色','트랙 색상'],
    ['填充顏色','Fill color','塗りつぶし色','채우기 색상'],
    ['滑塊顏色','Thumb color','つまみの色','슬라이더 색상'],
    ['死區比例','Dead zone ratio','デッドゾーン比率','데드존 비율'],
    ['左移按鍵','Move-left key','左移動キー','왼쪽 이동 키'],
    ['右移按鍵','Move-right key','右移動キー','오른쪽 이동 키'],
    ['上移按鍵','Move-up key','上移動キー','위쪽 이동 키'],
    ['下移按鍵','Move-down key','下移動キー','아래쪽 이동 키'],
    ['底盤顏色','Base color','ベース色','베이스 색상'],
    ['邊框顏色','Border color','枠線色','테두리 색상'],
    ['搖桿顏色','Joystick color','ジョイスティックの色','조이스틱 색상'],
    ['事件名稱前綴','Event name prefix','イベント名の接頭辞','이벤트 이름 접두사'],
    ['僅觸控裝置顯示（桌面隱藏）','Show on touch devices only (hide on desktop)','タッチ端末のみ表示（デスクトップでは非表示）','터치 기기에서만 표시(데스크톱에서는 숨김)'],
    ['輸出按鍵','Output key','出力キー','출력 키'],
    ['按下顏色','Pressed color','押下時の色','누를 때 색상'],
    ['觸發事件','Trigger event','イベントを発火','이벤트 트리거'],
    ['切換顯示','Toggle visibility','表示を切り替え','표시 전환'],
    ['顯示目標','Show target','表示対象','표시 대상'],
    ['隱藏目標','Hide target','非表示対象','숨길 대상'],
    ['重新抽取隨機數字','Reroll random number','乱数を再抽選','무작위 숫자 다시 추첨'],
    ['啟動計時器','Start timer','タイマー開始','타이머 시작'],
    ['停止計時器','Stop timer','タイマー停止','타이머 중지'],
    ['重設計時器','Reset timer','タイマーをリセット','타이머 초기화'],
    ['設定數值','Set value','値を設定','값 설정'],
    ['增加數值','Increase value','値を増やす','값 증가'],
    ['減少數值','Decrease value','値を減らす','값 감소'],
    ['執行內嵌指令','Run embedded commands','埋め込みコマンドを実行','내장 명령 실행'],
    ['手機虛擬搖桿','Mobile virtual joystick','モバイル仮想スティック','모바일 가상 조이스틱'],
    ['手機觸控按鈕','Mobile touch button','モバイルタッチボタン','모바일 터치 버튼'],
    ['尚未選取 UI 元件','No UI element selected','UI要素が選択されていません','선택된 UI 요소가 없습니다'],
    ['引擎工作區','Engine workspace','エンジンワークスペース','엔진 작업 공간'],
    ['資源、動畫、Tilemap、音訊、物理與效能工具','Assets, animation, Tilemap, audio, physics and performance tools','アセット、アニメーション、Tilemap、オーディオ、物理、パフォーマンスツール','에셋, 애니메이션, Tilemap, 오디오, 물리 및 성능 도구'],
    ['外部程式碼編輯器','External code editor','外部コードエディター','외부 코드 편집기'],
    ['網路多人','Online multiplayer','オンラインマルチプレイヤー','온라인 멀티플레이어'],
    ['大世界效能管理','Large-world performance management','大規模ワールドのパフォーマンス管理','대규모 월드 성능 관리'],
    ['資源庫','Asset library','アセットライブラリ','에셋 라이브러리'],
    ['動畫片段','Animation clip','アニメーションクリップ','애니메이션 클립'],
    ['動畫狀態機','Animation state machine','アニメーションステートマシン','애니메이션 상태 머신'],
    ['Tilemap 地圖','Tilemap map','Tilemapマップ','Tilemap 맵'],
    ['碰撞矩陣','Collision matrix','衝突マトリックス','충돌 매트릭스'],
    ['即時碰撞關係預覽','Live collision-pair preview','リアルタイム衝突ペアプレビュー','실시간 충돌 쌍 미리보기'],
    ['場景物件','Scene object','シーンオブジェクト','장면 개체'],
    ['碰撞箱','Collider','コライダー','충돌체'],
    ['角色碰撞箱','Character collider','キャラクターコライダー','캐릭터 충돌체'],
    ['盒狀碰撞體','Box collider','ボックスコライダー','박스 충돌체'],
    ['碰撞資料','Collision data','衝突データ','충돌 데이터'],
    ['預設','Default','デフォルト','기본값'],
    ['玩家','Player','プレイヤー','플레이어'],
    ['敵人','Enemy','敵','적'],
    ['玩家子彈','Player projectile','プレイヤーの弾','플레이어 투사체'],
    ['敵方子彈','Enemy projectile','敵の弾','적 투사체'],
    ['環境','Environment','環境','환경'],
    ['道具','Item','アイテム','아이템'],
    ['感應器','Sensor','センサー','센서'],
    ['允許','Allow','許可','허용'],
    ['阻擋','Block','ブロック','차단'],
    ['已連線','Connected','接続済み','연결됨'],
    ['連線中','Connecting','接続中','연결 중'],
    ['未連線','Disconnected','未接続','연결 안 됨'],
    ['中心','Center','中央','중앙'],
    ['左上','Top left','左上','왼쪽 위'],
    ['目前關閉。啟用後，Play 模式會開始追蹤 Player。','Currently disabled. Enable to track the Player during Play.','現在は無効です。有効にするとPlay中にPlayerを追跡します。','현재 꺼져 있습니다. 활성화하면 Play 중 Player를 추적합니다.'],
    ['尚未進入 Play，或尚未找到 Player。','Play has not started, or no Player was found.','Playが開始されていないか、Playerが見つかりません。','Play가 시작되지 않았거나 Player를 찾지 못했습니다.'],
    ['完全靜止','Fully paused','完全停止','완전히 정지'],
    ['低頻模擬','Low-frequency simulation','低頻度シミュレーション','저빈도 시뮬레이션'],
    ['完全卸載（進入再生成）','Fully unload (restore on entry)','完全アンロード（進入時に再生成）','완전히 언로드(진입 시 다시 생성)'],
    ['低解析模糊快照','Low-resolution blurred snapshot','低解像度ぼかしスナップショット','저해상도 흐림 스냅샷'],
    ['自動選擇 Player','Auto-select Player','Playerを自動選択','Player 자동 선택'],
    ['＋ 建立補間動畫','＋ Create tween animation','＋ トゥイーンアニメーションを作成','＋ 트윈 애니메이션 만들기'],
    ['尚未建立動畫。選取場景物件後即可新增位置／尺寸關鍵影格。','No animation exists yet. Select a scene object to add position/size keyframes.','アニメーションはまだありません。シーンオブジェクトを選択して位置／サイズのキーフレームを追加します。','아직 애니메이션이 없습니다. 장면 개체를 선택해 위치/크기 키프레임을 추가하세요.'],
    ['自動尋找背景','Find background automatically','背景を自動検索','배경 자동 찾기'],
    ['參照背景：','Reference background:','参照背景：','참조 배경:'],
    ['沒有找到可用背景圖片或背景物件；仍可手動設定 Tilemap。','No usable background image or object was found. You can still configure the Tilemap manually.','使用可能な背景画像または背景オブジェクトが見つかりません。Tilemapは手動で設定できます。','사용 가능한 배경 이미지 또는 개체를 찾지 못했습니다. Tilemap을 수동으로 설정할 수 있습니다.'],
    ['尚未建立 Tilemap。按「新增 Tilemap」開始繪製地圖。','No Tilemap exists yet. Select “Add Tilemap” to start drawing.','Tilemapはまだありません。「Tilemapを追加」を選択して描画を開始します。','아직 Tilemap이 없습니다. “Tilemap 추가”를 선택해 그리기를 시작하세요.'],
    ['尚未建立 Prefab。選取場景物件後建立第一個可重用物件。','No Prefab exists yet. Select a scene object to create your first reusable object.','Prefabはまだありません。シーンオブジェクトを選択して最初の再利用可能なオブジェクトを作成します。','아직 Prefab이 없습니다. 장면 개체를 선택해 첫 재사용 개체를 만드세요.'],
    ['目前沒有 Action Map。新增動作名稱與按鍵即可建立。','No Action Map exists yet. Add an action name and key to create one.','Action Mapはまだありません。アクション名とキーを追加して作成します。','아직 Action Map이 없습니다. 동작 이름과 키를 추가해 만드세요.'],
    ['這個遊戲目前沒有持久化存檔。','This game has no persistent save data yet.','このゲームには永続セーブデータがまだありません。','이 게임에는 아직 영구 저장 데이터가 없습니다.'],
    ['矩形主物件','Main rectangle object','メイン矩形オブジェクト','기본 사각형 개체'],
    ['子矩形','Child rectangle','子矩形','하위 사각형'],
    ['子圖片','Child image','子画像','하위 이미지'],
    ['子文字','Child text','子テキスト','하위 텍스트'],
    ['粒子系統','Particle system','パーティクルシステム','파티클 시스템'],
    ['世界邊界','World bounds','ワールド境界','월드 경계'],
    ['攝影機跟隨','Camera follow','カメラ追従','카메라 추적'],
    ['按鍵組件','Keyboard component','キーボードコンポーネント','키보드 컴포넌트'],
    ['2D 剛體','2D rigid body','2D剛体','2D 강체'],
    ['物理','Physics','物理','물리'],
    ['外觀','Appearance','外観','외관'],
    ['特效','Effects','エフェクト','효과'],
    ['世界','World','ワールド','월드'],
    ['事件','Events','イベント','이벤트'],
    ['光影','Lighting and shadows','ライティングと影','조명 및 그림자'],
    ['其他','Other','その他','기타'],
    ['自訂角點、直線與弧線碰撞輪廓','Custom collision outlines with vertices, lines and arcs','頂点、直線、円弧によるカスタム衝突輪郭','꼭짓점, 선 및 호를 사용한 사용자 지정 충돌 윤곽'],
    ['設定物件碰到邊界時的彈跳速度','Set bounce velocity when an object hits a boundary','オブジェクトが境界に当たったときの反発速度を設定','개체가 경계에 닿을 때 튕기는 속도 설정'],
    ['角色使用的碰撞輪廓','Collision outline used by a character','キャラクターが使用する衝突輪郭','캐릭터가 사용하는 충돌 윤곽'],
    ['建立可獨立調整的子矩形','Create an independently adjustable child rectangle','個別に調整できる子矩形を作成','독립적으로 조정 가능한 하위 사각형 만들기'],
    ['建立子文字物件','Create a child text object','子テキストオブジェクトを作成','하위 텍스트 개체 만들기'],
    ['建立圖片子物件','Create a child image object','子画像オブジェクトを作成','하위 이미지 개체 만들기'],
    ['建立粒子發射器','Create a particle emitter','パーティクルエミッターを作成','파티클 이미터 만들기'],
    ['圖片／影片外觀與按鍵切換','Image/video appearance and key switching','画像／動画の外観とキー切り替え','이미지/동영상 외관 및 키 전환'],
    ['設定世界範圍','Set world bounds','ワールド範囲を設定','월드 범위 설정'],
    ['讓攝影機跟隨父節點','Make the camera follow the parent node','カメラを親ノードに追従させる','카메라가 부모 노드를 따라가도록 설정'],
    ['點擊傳送','Click to teleport','クリックでテレポート','클릭하여 순간 이동'],
    ['建立可調整顏色、範圍與強度的柔光光源','Create a soft light with adjustable color, radius and intensity','色、範囲、強度を調整できる柔らかい光源を作成','색상, 범위 및 강도를 조정할 수 있는 부드러운 광원 만들기'],
    ['建立獨立於攝影機與世界座標的遊戲介面畫布','Create a game UI canvas independent of camera and world coordinates','カメラとワールド座標から独立したゲームUIキャンバスを作成','카메라 및 월드 좌표와 독립적인 게임 UI 캔버스 만들기'],
    ['建立 HUD 面板與容器','Create HUD panels and containers','HUDパネルとコンテナを作成','HUD 패널 및 컨테이너 만들기'],
    ['建立遊戲介面文字標籤','Create a game UI text label','ゲームUIテキストラベルを作成','게임 UI 텍스트 레이블 만들기'],
    ['建立可點擊並觸發事件／動作的按鈕','Create a clickable button that triggers events/actions','クリックしてイベント／アクションを発火するボタンを作成','이벤트/동작을 트리거하는 클릭 가능한 버튼 만들기'],
    ['建立倒數或正向計時器','Create a countdown or count-up timer','カウントダウン／カウントアップタイマーを作成','카운트다운 또는 카운트업 타이머 만들기'],
    ['連接角色生命組件並顯示血量','Connect a character health component and display HP','キャラクターの体力コンポーネントと接続してHPを表示','캐릭터 체력 컴포넌트와 연결해 HP 표시'],
    ['顯示指定範圍內隨機數值','Display a random value within a specified range','指定範囲内のランダム値を表示','지정된 범위 내 무작위 값 표시'],
    ['顯示數值進度','Display numeric progress','数値の進行状況を表示','수치 진행 상황 표시'],
    ['建立可互動的勾選控制','Create an interactive checkbox control','操作可能なチェックボックスを作成','상호작용 가능한 체크박스 만들기'],
    ['建立可拖曳的數值滑桿','Create a draggable numeric slider','ドラッグ可能な数値スライダーを作成','드래그 가능한 숫자 슬라이더 만들기'],
    ['手機觸控移動控制，可輸出 WASD 或自訂方向鍵','Mobile touch movement control with WASD or custom directional keys','WASDまたはカスタム方向キーを出力するモバイルタッチ移動コントロール','WASD 또는 사용자 지정 방향 키를 출력하는 모바일 터치 이동 제어'],
    ['手機按住輸出自訂按鍵，例如 Space、E、Q','Mobile hold button that outputs a custom key such as Space, E or Q','Space、E、Qなどのキーを出力するモバイル長押しボタン','Space, E, Q 등의 키를 출력하는 모바일 길게 누르기 버튼'],
    ['場景節點','Scene node','シーンノード','장면 노드'],
    ['建立新的場景主節點','Create a new primary scene node','新しいシーンの親ノードを作成','새 기본 장면 노드 만들기'],
    ['文字節點','Text node','テキストノード','텍스트 노드'],
    ['圖片節點','Image node','画像ノード','이미지 노드'],
    ['新物件','New object','新規オブジェクト','새 개체'],
    ['新文字','New text','新しいテキスト','새 텍스트'],
    ['新圖片','New image','新しい画像','새 이미지'],
    ['組件設定已修改','Component settings changed','コンポーネント設定を変更しました','컴포넌트 설정이 변경됨'],
    ['場景物件／組件結構已修改','Scene object/component structure changed','シーンオブジェクト／コンポーネント構造を変更しました','장면 개체/컴포넌트 구조가 변경됨'],
    ['物件或組件已刪除','Object or component deleted','オブジェクトまたはコンポーネントを削除しました','개체 또는 컴포넌트 삭제됨'],
    ['場景物件已複製','Scene object duplicated','シーンオブジェクトを複製しました','장면 개체가 복제됨'],
    ['已回到遊戲初始狀態。','Returned to the initial game state.','ゲームの初期状態に戻りました。','게임 초기 상태로 돌아왔습니다.'],
    ['遊戲開始運行！','The game is running!','ゲームを開始しました！','게임이 실행 중입니다!'],
    ['已附加音效','Audio attached','オーディオを追加しました','오디오가 첨부됨'],
    ['尚未附加音效','No audio attached','オーディオは追加されていません','오디오가 첨부되지 않음'],
    ['請選擇圖片檔。','Please choose an image file.','画像ファイルを選択してください。','이미지 파일을 선택하세요.'],
    ['請輸入新名稱:','Enter a new name:','新しい名前を入力してください：','새 이름을 입력하세요:'],
    ['尚未建立場景物件。','No scene objects have been created yet.','シーンオブジェクトはまだありません。','아직 장면 개체가 없습니다.'],
    ['尚未選取物件','No object selected','オブジェクトが選択されていません','선택된 개체 없음'],
    ['尚未選取物件。','No object selected.','オブジェクトが選択されていません。','개체가 선택되지 않았습니다.'],
    ['讀取目前場景摘要、節點清單、父子階層與房間。','Read the current scene summary, node list, hierarchy and rooms.','現在のシーン概要、ノード一覧、階層、ルームを読み取ります。','현재 장면 요약, 노드 목록, 계층 및 룸 읽기'],
    ['操作編輯器','Editor controls','エディター操作','편집기 제어'],
    ['攝影機重置','Reset camera','カメラをリセット','카메라 초기화'],
    ['攝影機縮放','Camera zoom','カメラズーム','카메라 확대/축소'],
    ['網格切換','Toggle grid','グリッド切り替え','격자 전환'],
    ['物理除錯切換','Toggle physics debug','物理デバッグ切り替え','물리 디버그 전환'],
    ['光照設定','Lighting settings','ライティング設定','조명 설정'],
    ['UI 編輯器','UI editor','UIエディター','UI 편집기'],
    ['畫面特效選單','Screen effects menu','画面エフェクトメニュー','화면 효과 메뉴'],
    ['音訊播放','Audio playback','オーディオ再生','오디오 재생'],
    ['音訊停止','Stop audio','オーディオ停止','오디오 중지'],
    ['音量設定','Volume settings','音量設定','볼륨 설정'],
    ['動畫播放','Play animation','アニメーション再生','애니메이션 재생'],
    ['動畫停止','Stop animation','アニメーション停止','애니메이션 중지'],
    ['動畫狀態機','Animation state machine','アニメーションステートマシン','애니메이션 상태 머신'],
    ['Prefab 建立','Create Prefab','Prefabを作成','Prefab 만들기'],
    ['Prefab 生成','Instantiate Prefab','Prefabを生成','Prefab 인스턴스 생성'],
    ['Prefab 刪除','Delete Prefab','Prefabを削除','Prefab 삭제'],
    ['Tilemap 建立','Create Tilemap','Tilemapを作成','Tilemap 만들기'],
    ['Tilemap 尋路','Tilemap pathfinding','Tilemap経路探索','Tilemap 경로 탐색'],
    ['素材套用','Apply asset','アセットを適用','에셋 적용'],
    ['素材移除','Remove asset','アセットを削除','에셋 제거'],
    ['修改專案屬性','Edit project properties','プロジェクトプロパティを編集','프로젝트 속성 수정'],
    ['修改全域底層代碼','Edit global low-level code','グローバル低レベルコードを編集','전역 저수준 코드 수정'],
    ['修改光影／渲染設定','Edit lighting/render settings','ライティング／レンダリング設定を編集','조명/렌더링 설정 수정'],
    ['AI 尚未取得「','AI has not been granted “','AIにはまだ「','AI에 아직 “'],
    ['此指令只能在 PlumeCore 編輯器中執行。','This command can only run in the PlumeCore editor.','このコマンドはPlumeCoreエディターでのみ実行できます。','이 명령은 PlumeCore 편집기에서만 실행할 수 있습니다.'],
    ['請先停止 Play，再儲存專案。','Stop Play before saving the project.','プロジェクトを保存する前にPlayを停止してください。','프로젝트를 저장하기 전에 Play를 중지하세요.'],
    ['請先停止 Play，再修改引擎原始碼。','Stop Play before modifying engine source code.','エンジンソースを変更する前にPlayを停止してください。','엔진 소스 코드를 수정하기 전에 Play를 중지하세요.'],
    ['請先停止 Play，再套用 AI 專案修改。','Stop Play before applying AI project changes.','AIによるプロジェクト変更を適用する前にPlayを停止してください。','AI 프로젝트 변경 사항을 적용하기 전에 Play를 중지하세요.'],
    ['內嵌指令超過 64 KB 限制。','Embedded commands exceed the 64 KB limit.','埋め込みコマンドが64 KBの上限を超えています。','내장 명령이 64KB 제한을 초과했습니다.'],
    ['內嵌指令必須是非空的 JSON 陣列。','Embedded commands must be a non-empty JSON array.','埋め込みコマンドは空でないJSON配列である必要があります。','내장 명령은 비어 있지 않은 JSON 배열이어야 합니다.'],
    ['內嵌指令只能在遊戲執行時使用。','Embedded commands can only run while the game is playing.','埋め込みコマンドはゲーム実行中のみ使用できます。','내장 명령은 게임 실행 중에만 사용할 수 있습니다.'],
    ['內嵌指令執行完成，共','Embedded commands completed:','埋め込みコマンドが完了しました：','내장 명령 실행 완료:'],
    ['PlumeCore Studio','PlumeCore Studio','PlumeCore Studio','PlumeCore Studio'],
    ['專業創作工作區','Professional Creation Workspace','プロフェッショナル制作ワークスペース','전문 제작 작업공간'],
    ['PlumeCore 的獨立專業工具工作區。此入口已加入 Hub，其他專業工具與工作流程將分階段擴充。','A separate workspace for PlumeCore professional tools. This Hub entry is ready; additional tools and workflows will be added in stages.','PlumeCoreの独立した専門ツールワークスペースです。Hubの入口を追加しました。その他のツールとワークフローは段階的に拡張します。','PlumeCore 전문 도구를 위한 독립 작업공간입니다. Hub 진입점이 추가되었으며 다른 도구와 워크플로는 단계적으로 확장됩니다.'],
    ['專案用途','Project purpose','プロジェクトの用途','프로젝트 용도'],
    ['遊戲引擎','Game Engine','ゲームエンジン','게임 엔진'],
    ['影片剪輯','Video Editing','動画編集','동영상 편집'],
    ['建立 PlumeCore 遊戲專案，2D／3D 模式仍由各房間設定。','Create a PlumeCore game project. 2D/3D modes are still configured per room.','PlumeCoreゲームプロジェクトを作成します。2D／3Dモードは引き続きルームごとに設定します。','PlumeCore 게임 프로젝트를 만듭니다. 2D/3D 모드는 계속 룸별로 설정합니다.'],
    ['建立影片專案，開啟獨立的 PlumeCore Video 剪輯工作區。','Create a video project and open the standalone PlumeCore Video workspace.','動画プロジェクトを作成し、独立したPlumeCore Videoワークスペースを開きます。','동영상 프로젝트를 만들고 독립형 PlumeCore Video 작업공간을 엽니다.'],
    ['遊戲專案會開啟 PlumeCore 引擎；2D／3D 由各房間設定。','Game projects open the PlumeCore engine. 2D/3D is configured per room.','ゲームプロジェクトはPlumeCoreエンジンで開きます。2D／3Dはルームごとに設定します。','게임 프로젝트는 PlumeCore 엔진에서 열립니다. 2D/3D는 룸별로 설정합니다.'],
    ['影片專案會開啟 PlumeCore Video；素材保存在此瀏覽器，雲端同步與影片封裝匯出尚未支援。','Video projects open PlumeCore Video. Media stays in this browser; cloud sync and video export are not supported yet.','動画プロジェクトはPlumeCore Videoで開きます。メディアはこのブラウザーに保存され、クラウド同期と動画書き出しはまだサポートされていません。','동영상 프로젝트는 PlumeCore Video에서 열립니다. 미디어는 이 브라우저에 저장되며 클라우드 동기화 및 동영상 내보내기는 아직 지원되지 않습니다.'],
    ['開啟剪輯器','Open Video Editor','動画エディターを開く','동영상 편집기 열기'],
    ['開啟引擎','Open Game Engine','ゲームエンジンを開く','게임 엔진 열기'],
    ['PlumeCore Video · 影片剪輯','PlumeCore Video · Video Editing','PlumeCore Video · 動画編集','PlumeCore Video · 동영상 편집'],
    ['影片剪輯 · PlumeCore Video','Video Editing · PlumeCore Video','動画編集 · PlumeCore Video','동영상 편집 · PlumeCore Video'],
    ['遊戲引擎 · PlumeCore','Game Engine · PlumeCore','ゲームエンジン · PlumeCore','게임 엔진 · PlumeCore'],
    ['匯入素材','Import Media','メディアを読み込む','미디어 가져오기'],
    ['儲存專案','Save Project','プロジェクトを保存','프로젝트 저장'],
    ['影片預覽','Video Preview','動画プレビュー','동영상 미리보기'],
    ['時間軸','Timeline','タイムライン','타임라인'],
    ['素材庫','Media Library','メディアライブラリ','미디어 라이브러리'],
    ['片段屬性','Clip Properties','クリップのプロパティ','클립 속성'],
    ['起始時間（秒）','Start time (seconds)','開始時間（秒）','시작 시간(초)'],
    ['結束時間（秒）','End time (seconds)','終了時間（秒）','종료 시간(초)'],
    ['本機儲存','Local Storage','ローカル保存','로컬 저장'],
    ['播放','Play','再生','재생'],
    ['暫停','Pause','一時停止','일시정지'],
    ['上一段','Previous Clip','前のクリップ','이전 클립'],
    ['下一段','Next Clip','次のクリップ','다음 클립'],
    ['向前移動','Move Earlier','前へ移動','앞으로 이동'],
    ['向後移動','Move Later','後ろへ移動','뒤로 이동'],
    ['移除片段','Remove Clip','クリップを削除','클립 제거'],

    ['多軌時間軸','Multi-track timeline','マルチトラックタイムライン','멀티트랙 타임라인'],
    ['影片軌','Video track','ビデオトラック','비디오 트랙'],
    ['覆疊軌','Overlay track','オーバーレイトラック','오버레이 트랙'],
    ['音訊軌','Audio track','オーディオトラック','오디오 트랙'],
    ['影片軌道','Video track','ビデオトラック','비디오 트랙'],
    ['覆疊軌道','Overlay track','オーバーレイトラック','오버레이 트랙'],
    ['音訊軌道','Audio track','オーディオトラック','오디오 트랙'],
    ['軌道','Track','トラック','트랙'],
    ['拖曳片段可調整時間與軌道','Drag clips to change their time and track','クリップをドラッグして時間とトラックを変更','클립을 드래그해 시간과 트랙 변경'],
    ['拖曳片段到此軌道','Drag a clip to this track','クリップをこのトラックにドラッグ','이 트랙으로 클립 드래그'],
    ['此素材類型不能放在這條軌道。','This media type cannot be placed on this track.','このメディア形式はこのトラックに配置できません。','이 미디어 유형은 이 트랙에 배치할 수 없습니다.'],
    ['時間軸位置（秒）','Timeline position (seconds)','タイムライン位置（秒）','타임라인 위치(초)'],
    ['素材起點（秒）','Source in point (seconds)','素材の開始位置（秒）','소스 시작 지점(초)'],
    ['素材終點（秒）','Source out point (seconds)','素材の終了位置（秒）','소스 종료 지점(초)'],
    ['片段音量','Clip volume','クリップ音量','클립 볼륨'],
    ['已新增','Added','追加しました','추가됨'],
    ['總長','Total duration','合計時間','총 길이'],
    ['素材起點','Source in','素材開始','소스 시작'],
    ['素材終點','Source out','素材終了','소스 끝'],
    ['保留：','Kept: ','保持：','유지: '],
    ['原始：','Original: ','元の長さ：','원본: '],
    ['時間軸：','Timeline: ','タイムライン：','타임라인: ']
,    ['影片合成與輸出會在後續版本加入。','Video compositing and export will be added in a future version.','動画の合成と書き出しは今後のバージョンで追加されます。','동영상 합성 및 내보내기는 향후 버전에 추가됩니다.']
  ];

  const DICT = Object.create(null);
  for (const row of ROWS.concat(EXTRA_ROWS)) {
    DICT[row[0]] = { en: row[1], ja: row[2], ko: row[3] };
  }

  let activeLanguage = 'zh-TW';
  let preference = 'auto';
  let observer = null;
  let languageControl = null;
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
    return /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE|KBD|SAMP)$/i.test(element.tagName)
      || element.isContentEditable
      || element.closest('[data-no-translate],script,style,textarea,code,pre,[contenteditable="true"]') !== null;
  }

  function skipAttributeElement(element) {
    if (!element || element.nodeType !== 1) return true;
    return /^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE|KBD|SAMP)$/i.test(element.tagName)
      || element.isContentEditable
      || element.closest('[data-no-translate],script,style,code,pre,[contenteditable="true"]') !== null;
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
      if (skipAttributeElement(el)) continue;
      for (const attr of ['placeholder', 'title', 'aria-label', 'alt']) translateAttribute(el, attr);
      if ((el.tagName === 'INPUT' || el.tagName === 'BUTTON') && ['button', 'submit', 'reset'].includes((el.type || '').toLowerCase()) && el.value) translateAttribute(el, 'value');
    }
  }

  function makeSelector(target = null) {
    if (!global.document) return null;
    const existing = document.getElementById('plumeLanguageControl') || languageControl;
    if (existing) {
      if (target && existing.parentNode !== target) target.appendChild(existing);
      return existing;
    }
    const editorStudio = !!document.getElementById('viewport');
    const host = target
      || document.getElementById('pc-language-setting-mount')
      || (editorStudio ? null : (
        document.querySelector('header .header-actions')
        || document.querySelector('header .top-actions')
        || document.querySelector('header .nav-actions')
        || document.querySelector('header .nav')
        || document.querySelector('header nav')
        || document.querySelector('header')
        || document.querySelector('.topbar')
      ));
    if (!host) return null;

    const wrapper = document.createElement('div');
    wrapper.className = 'pc-language-control';
    wrapper.id = 'plumeLanguageControl';
    wrapper.innerHTML = '<span class="pc-language-globe" aria-hidden="true">◎</span><label for="plumeLanguageSelect">語言</label><select id="plumeLanguageSelect" aria-label="語言設定"><option value="auto"></option><option value="zh-TW">繁體中文</option><option value="en">English</option><option value="ja">日本語</option><option value="ko">한국어</option></select>';
    const style = document.createElement('style');
    style.textContent = '.pc-language-control{display:inline-flex;align-items:center;gap:7px;margin:0 0 0 8px;padding:6px 9px;border:1px solid rgba(150,170,200,.28);border-radius:5px;background:rgba(12,18,27,.72);color:inherit;font:inherit;white-space:nowrap;flex-shrink:0}.pc-language-control label{font-size:11px;opacity:.82}.pc-language-globe{font-size:15px;line-height:1}.pc-language-control select{max-width:160px;min-width:112px;padding:4px 6px;border:1px solid rgba(150,170,200,.24);border-radius:3px;outline:0;background:#202a32;color:inherit;font:inherit;font-size:11px}.pc-language-control option{background:#182131;color:#eef4ff}#pc-language-setting-mount .pc-language-control{margin:0;padding:8px 10px;background:#202a32;border-color:#3a4a55}@media(max-width:760px){.pc-language-control{gap:5px;margin-left:4px;padding:4px 6px}.pc-language-control label{display:inline}.pc-language-control select{min-width:96px;max-width:140px}}';
    document.head.appendChild(style);
    languageControl = wrapper;
    host.appendChild(wrapper);
    const select = wrapper.querySelector('select');
    select.addEventListener('change', () => setLanguage(select.value));
    return wrapper;
  }

  function mountSelector(target) {
    if (!target) return false;
    return !!makeSelector(target);
  }

  function refreshSelector() {
    const select = global.document && (document.getElementById('plumeLanguageSelect') || languageControl?.querySelector('select'));
    if (!select) return;
    const autoOption = select.querySelector('option[value="auto"]');
    if (autoOption) autoOption.textContent = AUTO_LABELS[activeLanguage] || 'Auto';
    select.value = preference;
    const control = document.getElementById('plumeLanguageControl');
    if (control) {
      // Static source attributes are translated by the observer; do not overwrite them here.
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
    mountSelector,
    getLanguage: () => activeLanguage,
    getPreference: () => preference,
    detectAutomaticLanguage,
    normalizeLanguage,
    countryLanguage,
    languages: LANGS.slice()
  };
  global.PlumeI18n = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  // Keep Hub and Engine language preferences synchronized while both are open.
  if (global.addEventListener) {
    global.addEventListener('storage', event => {
      if (!event || event.key !== STORAGE_KEY) return;
      const next = event.newValue === 'auto' || LANGS.includes(event.newValue) ? event.newValue : 'auto';
      preference = next;
      if (preference === 'auto') {
        applyLanguage(timezoneLanguage() || browserLanguage() || 'en');
        detectAutomaticLanguage().then(language => {
          if (preference === 'auto') applyLanguage(language);
        });
      } else {
        applyLanguage(preference);
      }
      refreshSelector();
    });
  }

  if (global.document) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
