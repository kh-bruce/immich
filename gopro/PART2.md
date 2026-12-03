# 第 2 部分（網頁）：步驟和進度

`SPEC.md` 開發順序的第 2 部分，切成 5 步，一次只做一步。每一步做完都在這裡更新狀態。

設計稿：https://claude.ai/artifact/BW89MTvnEe1R6b7cyceDdN 的 `Main` 和 `SensorA` 兩個畫面。感測器事件只做 A 版型（即時儀表）。

| 步驟 | 內容 | 狀態 |
|---|---|---|
| 1 | **Action 模式的框架**：讀取 GoPro 資料、標題列的開關、不支援時的提示、四個可收合的區塊（只有標題和摘要） | 完成（2026-12-03） |
| 2 | **基本資訊和 HiLight**：拍攝設定、相機、影片 ID、GPS 時間；HiLight 清單；播放器時間軸上的書籤；面板和播放器之間的時間同步；一般資訊面板的影格率 | 完成（2026-12-03） |
| 3 | **軌跡**：地圖（軌跡線、起點、終點、目前位置）、一般資訊面板的「GoPro 軌跡」和「開啟 Action 模式」按鈕、軌跡區塊的摘要和海拔剖面 | 完成（2026-12-03） |
| 4 | **感測器事件（A 版型）**：速度、海拔、已完成距離、騰空、衝擊、音量峰值、疑似摔車、上一個和下一個事件、其他數據 | 還沒做 |
| 5 | **整體驗證**：用真實影片逐項對照設計稿和 SPEC，淺色和深色模式、窄螢幕；更新 `CLAUDE.md` | 還沒做 |

## 共通的做法

- **資料來源**：第 1 部分的 `GET /api/assets/{id}/gopro`（SDK 的 `getAssetGopro`）。回傳 `gopro: null` 就是不支援 Action 模式。
- **少改 Immich 原有的檔案**，跟第 1 部分一樣，之後升級比較不容易衝突。
  - 新的程式放在 `web/src/lib/components/gopro/`、`web/src/lib/managers/gopro-manager.svelte.ts`、`web/src/lib/queries/gopro.query.ts`。
  - 原有的檔案只動 `DetailPanel.svelte`（開關、切換內容、尺寸列的影格率、GoPro 軌跡）、`VideoNativeViewer.svelte`（時間同步和 HiLight 書籤），以及兩個翻譯檔。
  - 伺服器只動 `server/src/dtos/exif.dto.ts`（多回傳影格率，見第 2 步），以及跟著重新產生的 OpenAPI 和 SDK。
- **淺色和深色模式**：設計稿只有深色。顏色一律用 Immich 的 Tailwind 色票和 `dark:` 寫法，不寫死深色的色碼。HiLight 的黃色 `#ffb400` 兩種模式都用。
- **文字**：照 Immich 的做法放在 `i18n/en.json`，另外加 `i18n/zh_Hant.json` 的繁體中文。key 一律用 `gopro_` 開頭。
- **單位**：伺服器給公尺/秒、公尺、秒。換算成 km/h 和「分:秒」在網頁做。
- **狀態保留**：Action 模式的開關和每個區塊的收合狀態存在 `sessionStorage`，關掉分頁或瀏覽器就回到預設（基本資訊收合，其他展開）。

## 跟設計稿不同的地方

- **路線辨識是第 3 部分**，所以第 2 部分先不做這些：地圖上依難度上色的路線、目前位置旁邊的路線名稱（先只顯示速度）、「經過的 Whistler 路線」清單和信心程度、OpenStreetMap 版本的說明、感測器區塊右上角的路線名稱。第 3 部分做好路線辨識後再補上。
- 設計稿裡的這些東西 SPEC 沒有寫，先不做：軌跡區塊的「GPX」下載按鈕、「新功能」標籤、感測器版型的切換鈕（只有 A）。
- **錄影 ID 顯示完整的 32 bytes**（8 組，分兩行）。設計稿只有前 4 組「33221100-77665544-BBAA9988-FFEEDDCC」，但開發版 40 支影片的前 4 組全部一樣，是相機的部分，每支影片不同的是後 4 組。見第 2 步。
- **Action 模式盡量簡單**（使用者，2026-12-03）：不顯示描述欄，GoPro 影片也一樣。不支援的項目（照片、沒有 GoPro 資料的影片）只顯示一句「這個項目不支援 Action 模式」，不分照片和影片，也沒有長的說明。

## 驗證方式

- 每一步都跑網頁的單元測試、`svelte-check`、`tsc`、lint、prettier，在 `gopro_web` 容器裡跑。
- 每一步都在開發版（http://localhost:3000）用真實影片看過，淺色和深色都看。
- 主要對照的影片：GX012161（設計稿用的影片：HiLight 3 個、騰空 5 次、衝擊 4 次）、GX012100（有疑似摔車）、沒有 GPS 定位的影片、縮時影片 GX012055，以及一張照片。

## 第 1 步：Action 模式的框架

### 做了什麼

- **讀取資料**：`queries/gopro.query.ts` 的 `getAssetGoproQuery(id)`。照片不會去問伺服器，直接當成不支援。
- **狀態**：`managers/gopro-manager.svelte.ts`。Action 模式的開關、四個區塊的收合狀態，存在 `sessionStorage`。
- **開關**：資訊面板標題列最右邊的圓形閃電按鈕（`GoproActionToggle.svelte`）。開啟時是主色實心；關閉時是淡灰底（`bg-subtle`），跟設計稿一樣不搶眼。切換模式時整個面板會換掉，按鈕的焦點會接回新的按鈕，鍵盤操作不會掉焦點。
- **Action 模式的面板**（`GoproDetailPanel.svelte`）：
  - 照片和沒有 GoPro 資料的影片：只顯示「這個項目不支援 Action 模式」。
  - GoPro 影片：「Action 模式 · 換到其他影片或照片也會維持開啟」的說明列，再來是四個區塊。不顯示描述欄。
  - 讀取中顯示轉圈，讀取失敗顯示「讀不到 GoPro 資料」。
- **四個區塊**（`GoproSection.svelte`、`GoproActionSections.svelte`）：目前只有標題列，內容在第 2 到 4 步加上。標題列右邊的摘要：
  - 基本資訊：相機型號。第 2 步會再加上解析度和視角。
  - 軌跡：距離和落差，例如「600 m · −91 m」。沒有可用軌跡時顯示「沒有 GPS 軌跡」。第 3 部分有路線辨識後，照設計稿改成目前的路線名稱。
  - HiLight：個數。
  - 感測器事件：「騰空 5 · 衝擊 4 · 音量 5」。縮時影片顯示「縮時影片」，沒有感測器資料時顯示「沒有感測器資料」。
- **翻譯**：`i18n/en.json` 和 `i18n/zh_Hant.json` 各加 15 個 `gopro_` 開頭的 key，只有新增的行。
- **改到 Immich 原有的檔案**：`DetailPanel.svelte` 加了 6 行、改了 1 行（3 行 import、標題列的開關、Action 模式時改顯示 `GoproDetailPanel`）。原本的內容和縮排都沒動。

### 驗證結果（2026-12-03）

- 新增 19 個單元測試，全部通過：格式化 6 個、manager 3 個、區塊和開關 7 個、面板 3 個（用 mock API 測 GoPro 影片、沒有 GoPro 資料的影片、照片不呼叫 API）。
- `tsc`、`svelte-check`、eslint、prettier 通過（eslint 和 prettier 只跑新增和改到的檔案）。
- 網頁全部的單元測試：462 個裡 459 個通過，3 個逾時（2 個是 Immich 原有的搜尋和相簿頁測試，1 個是這裡的收合測試）。這 3 個所在的檔案單獨重跑全部通過，是整批跑時容器太忙造成的。
- 重啟 `gopro_web` 後，開發版能正常編譯所有新檔案，記錄裡沒有錯誤。
- **開發版畫面**：用容器裡的無頭 Chromium 登入開發版截圖，深色和淺色各一輪，語言是繁體中文：
  - GX012161：開關關閉時是一般資訊；打開後四個區塊的摘要是「HERO9 Black」「600 m · −91 m」「3 個」「騰空 5 · 衝擊 4 · 音量 5」，基本資訊收合、其他展開，沒有描述欄。
  - 按開關後焦點留在新的開關上。
  - 換到照片：開關保持開啟，只顯示「這個項目不支援 Action 模式」。
  - 換到縮時影片 GX012055：感測器事件顯示「縮時影片」。換到沒有 GPS 定位的 GX011990：軌跡顯示「沒有 GPS 軌跡」。
  - 再按一次開關回到一般資訊。整個過程瀏覽器沒有錯誤。
  - 開發版裡沒有其他相機拍的影片，「沒有 GoPro 資料的影片」只有單元測試驗證。
  - 截圖時發現關閉狀態的開關太搶眼（淺色模式是黑底，看起來像已開啟），改成淡灰底。
  - 截圖裡一般資訊面板的小地圖沒有底圖（灰色）。第 3 步查過：無頭 Chromium 有 WebGL 2，也載得到圖磚，只是要幾秒，是截圖拍得太早。

### 開發環境的注意事項

- **開發版網頁不會自動更新**：跟伺服器一樣，Windows 的檔案變更通知傳不進容器，Vite 會繼續給舊的程式。改完要 `docker restart gopro_web`，重新整理頁面。
- **網頁的單元測試**要用容器裡的 Chromium。已經在 `gopro_web` 裡裝好（`npx playwright install --with-deps chromium-headless-shell`），容器重建後要重裝。
- 第一次啟動測試要超過 60 秒，會超過 vitest 預設的連線時間，所以要加 `--browser.connectTimeout=500000`：
  ```
  MSYS_NO_PATHCONV=1 docker exec -w /usr/src/app/web gopro_web npx vitest run src/lib/components/gopro --browser.connectTimeout=500000
  ```
- 測試裡要用到 `@immich/ui` 的 `IconButton`（需要 TooltipProvider）或 query 的元件，用 `test/unit/mocks/ComponentHost.svelte` 包起來。
- 測試資料：`test/unit/gopro-data.ts` 的 `goproData()`，數字照 GX012161。

## 第 2 步：基本資訊和 HiLight

### 做了什麼

- **基本資訊**（`utils/gopro-basic-info.ts`、`GoproBasicInfo.svelte`）：四張卡片。檔案裡沒有的項目不顯示，整張卡片都沒有內容就整張不顯示。
  - 拍攝設定：解析度（例如「2.7K 4:3 (2704 × 2028)」）、影格率、視角和角度、防震、水平鎖定、Protune、白平衡、ISO 範圍、曝光補償、銳利度、色彩、快門、方向。
    - 值來自 GPMF 的設定：`VFOV`、`ZFOV`、`EISE`、`EISA`、`HLVL`、`PRTN`、`PTWB`、`PIMN`、`PIMX`、`PTEV`、`PTSH`、`PTCL`、`EXPT`、`OREN`。
    - 認得的代碼會翻譯，例如 `W` 是「寬角」、`HS Boost` 是「HyperSmooth Boost 開」。不認得的照原樣顯示。
  - 相機資訊：型號、序號、韌體。
  - 影片 ID：錄影 ID。不顯示分段（使用者，2026-12-03）。
  - GPS 標準時間：開始和結束時間（UTC，到 0.1 秒）。當地時間用 Immich 記錄的拍攝時區換算。
  - 區塊標題的摘要從「HERO9 Black」變成「HERO9 Black · 2.7K · 寬角」。
- **錄影 ID**：伺服器給的是檔案裡 32 bytes 的 `MUID`，畫面上顯示成 8 組 little-endian 的 16 進位數字，分兩行、等寬字。
  - 原本照設計稿只顯示前 4 組。用真實影片看時發現每支都一樣：開發版的 40 支影片前 4 組全部是 `33221100-77665544-BBAA9988-FFEEDDCC`，GPMF 裡的 `MUID` 設定也只有這 4 組。
  - 每支影片不同的是後 4 組，例如 GX012161 是 `04030201-08070605-00000A09-00000000`。所以改成顯示全部。
- **影格率**（使用者決定改伺服器，2026-12-03）：
  - Immich 掃描影片時本來就把影格率存在 `asset_exif.fps`，查詢也有選，只是 API 沒有回傳。伺服器的 `dtos/exif.dto.ts` 加 2 行，`exifInfo` 就多了 `fps`。
  - 一般資訊面板的尺寸那一列加上影格率，例如 GX012161 是「5 MP 2028 × 2704 59.94fps 735.9 MiB」。所有影片都會顯示，不限 GoPro；照片沒有影格率，不顯示。
  - Action 模式的拍攝設定在解析度下面多一列「影格率」。
  - 格式照使用者給的樣子：最多 2 位小數、數字和 fps 中間不空格，例如「59.94fps」「24fps」。
  - OpenAPI（`open-api/immich-openapi-specs.json`）和網頁用的 SDK（`packages/sdk/src/fetch-client.ts`）重新產生。手機 App 的 Dart SDK 沒有重新產生，跟第 1 部分一樣。
- **HiLight 清單**（`GoproHilightList.svelte`）：
  - 每個 HiLight 一列，顯示時間和那一刻的速度。沒有 GPS 軌跡的影片只顯示時間。
  - 點一下就跳到那個時間，剛好停在 HiLight 上。跳到事件前 1.5 秒是感測器事件的做法，HiLight 不用。
  - 播放到某個 HiLight 前後 1.5 秒內，那一列用淡黃色底標出來。
  - 沒有 HiLight 時顯示「這支影片沒有 HiLight」。
- **播放器上的書籤**（`GoproHilightMarkers.svelte`）：時間軸正上方的黃色書籤，位置跟時間軸對齊，點了跳到那個時間。跟播放控制一起出現、一起淡出。Action 模式沒開也會顯示（SPEC 第 1 節）。
- **時間同步**（`gopro-manager.svelte.ts`）：
  - 播放器把影片元素交給 manager。播放中每秒更新約 15 次，暫停、跳轉時馬上更新。第 4 步的即時儀表也會用到。
  - 面板裡的「跳到」透過 manager 移動播放位置，只會動到正在播放的這支影片。
- **改到 Immich 原有的檔案**，原本的內容都沒動：
  - `VideoNativeViewer.svelte` 加了 6 行（2 行 import、把播放器交給 manager 的 1 行和註解、時間軸上方的書籤 1 行）。
  - `DetailPanel.svelte` 再加 4 行（1 行 import、尺寸列的影格率 3 行）。
  - 伺服器的 `dtos/exif.dto.ts` 加 2 行，另外新增測試 `dtos/exif.dto.spec.ts`。
- **翻譯**：兩個翻譯檔各再加 42 個 `gopro_` 開頭的 key。

### 使用者的決定（2026-12-03）

- 第 2 步做完時有兩項跟 SPEC 不一樣，請使用者決定：
  - **影格率**：網頁原本拿不到（Immich 和 GoPro 的 API 都沒有）。決定改伺服器，做法見上面。
  - **分段**：SPEC 原本寫「第 1 段，共 1 段」，但一個檔案自己不知道同一次錄影總共有幾段。決定整列拿掉，SPEC 也改了。

### 驗證結果（2026-12-03）

- 新增 21 個單元測試，GoPro 相關的測試共 40 個，全部通過。
  - 格式化 6 個、基本資訊 6 個、manager 的時間同步 3 個、HiLight 清單和書籤 5 個、區塊 1 個。
  - 基本資訊用 GX012161 的真實設定值比對每一列，也測了開發版裡出現過的其他值（HyperSmooth Boost、自動白平衡、上下顛倒、防震關）。
- `tsc`、`svelte-check`、eslint、prettier 通過。
- 網頁全部的單元測試：483 個裡 482 個通過。1 個是 Immich 原有的搜尋頁測試逾時，跟第 1 步一樣，單獨重跑通過。
- 伺服器：新增 2 個單元測試（`mapExif` 的影格率，影片有值、照片是 null）。伺服器全部的單元測試通過，共 2,517 個。`tsc`、eslint、prettier 通過。
- **開發版畫面**：用無頭 Chromium 登入開發版，深色和淺色各一輪，語言是繁體中文。
  - 一般資訊（Action 模式關閉）：GX012161 的尺寸列是「5 MP 2028 × 2704 59.94fps 735.9 MiB」，一行放得下。照片是「5 MP 2704 × 2028 1.2 MiB」，沒有影格率。
  - GX012161 的基本資訊每一列都跟上面的單元測試一致，解析度下面是「影格率 59.94fps」，影片 ID 只有錄影 ID。當地時間是「2025-07-14 19:23:48 (GMT-07:00)」。
  - HiLight 清單是「0:33 10 km/h」「0:37 11 km/h」「0:56 32 km/h」。
  - 點 0:37 那一列：影片跳到 37.7 秒，那一列變成淡黃色底。
  - 點播放器上第 3 個書籤：影片跳到 56.8 秒，清單改標 0:56 那一列。
  - 書籤的位置是 33.1%、36.7%、55.4%，跟時間軸對齊（截圖上書籤剛好在進度條的位置）。
  - 滑鼠離開幾秒後，書籤跟播放控制一起淡出（透明度 0）。滑鼠一動又出現。
  - 縮時影片 GX012055 和沒有 GPS 定位的 GX011990：HiLight 是 0 個、播放器上沒有書籤。基本資訊的摘要分別是「HERO9 Black · 4K · 線性」和「HERO9 Black · 2.7K · 寬角」。沒有 GPS 定位的影片不顯示「GPS 標準時間」卡片。
  - 整個過程瀏覽器沒有錯誤。
  - 基本資訊的摘要在 360px 寬的面板裡會被截成「HERO9 Black · 2.7K · 寬…」。設計稿也是同樣的寬度、字級和省略號，所以沒改。

### 開發環境的注意事項

- 截圖用的無頭 Chromium 可以播放開發版的影片，跳轉可以直接在瀏覽器裡測。
- media-chrome 的播放控制是用透明度淡出，Playwright 的 `isVisible()` 看不出來，要看 `opacity` 和 `media-controller` 的 `userinactive` 屬性。
- 測試資料的 `factory.asset()` 一定會補上 EXIF 的寬高和時區。要測「沒有」的情況，得在 `exifInfo` 裡明確設成 `null`。
- 瀏覽器會把 `style.left` 的百分比四捨五入到小數 4 位，測位置時要用 `toBeCloseTo`。
- **伺服器的單元測試**要指定設定檔，不然找不到 `src/...` 的 import：
  ```
  MSYS_NO_PATHCONV=1 docker exec -w /usr/src/app/server gopro_server npx vitest run --config test/vitest.config.mjs
  ```
- **改了伺服器的 DTO 之後**，照這個順序：
  1. `docker restart gopro_server`，等它重新編譯 `dist`（約 5 分鐘）。
  2. 在 `server/` 跑 `node ./dist/bin/sync-open-api.js`，更新 `open-api/immich-openapi-specs.json`。
  3. 在 repo 根目錄跑 `oazapfts --optimistic --argumentStyle=object --useEnumType --allSchemas open-api/immich-openapi-specs.json packages/sdk/src/fetch-client.ts`。
  4. 在 `packages/sdk` 跑 `npx tsc`。網頁用的是編好的 SDK（`build/`），不編的話網頁的型別看不到新欄位。
  5. `docker restart gopro_web`。
- 產生出來的 OpenAPI 和 SDK 檔案過不了網頁的 prettier 檢查。Immich 原版的這兩個檔也一樣，所以維持產生出來的樣子，不要格式化。
- **`mise.lock` 會被改到**：整組開發環境重新啟動時，`gopro_init` 容器會跑 `mise install`，順便改寫 `mise.lock`（加上 linux-arm64 的項目）。這不是 GoPro 的改動，不要提交。
- 這個 repo 的 eslint 會要求：
  - Svelte 的 `{const x = $derived(...)}` 寫法，不要用舊的 `{@const}`。
  - 黃色寫成 Tailwind 的 `logo-yellow`（`app.css` 的 `--color-logo-yellow: #ffb400`）。

## 第 3 步：軌跡

### 做了什麼

- **計算**（`utils/gopro-track.ts`）：軌跡轉成地圖座標和範圍、某個播放時間的位置／速度／海拔（用第 2 步的內插）、已經騎過的那段線、海拔剖面的 SVG 路徑。
- **地圖**（`GoproTrackMap.svelte`，用 Immich 原本就有的 svelte-maplibre 和圖磚設定）：
  - 軌跡線：外框、整條線、已經騎過的那段，三層。深色照設計稿（`#0a0a0a`、`#536c8f`、`#accbfa`）；淺色是白色外框、淡藍紫、Immich 主色 `#4250af`。顏色跟著地圖的深淺，跟 Immich 自己的地圖一樣：使用者關掉「深色地圖」時就用淺色。
  - 起點（圓點，「起點」標籤在左邊）、終點（方塊，「終點」標籤在右邊）、目前位置（白色圓點，上面標速度，例如「36 km/h」）。目前位置每秒約 15 次跟著影片移動。
  - 右上角放大縮小、右下角比例尺和「© OpenStreetMap」。開啟時自動縮放到整條軌跡。
  - **只能用 +/− 按鈕縮放**（使用者，2026-12-03）：滾輪、觸控板和觸控螢幕的縮放手勢、雙擊縮放、旋轉都關掉，在地圖上滾動會捲動面板，不會縮放地圖。拖曳還是可以移動地圖。
  - 地圖的程式只在要顯示時才載入（`GoproLazyTrackMap.svelte`），跟 Immich 原本的地圖一樣。伺服器設定關掉地圖時就不顯示。
- **一般資訊面板**（`GoproTrackPanel.svelte`）：「GoPro 軌跡」標題和「600 m · −91 m」、地圖、「開啟 Action 模式」按鈕和說明文字。按下去切到 Action 模式，焦點落在標題列的開關上。
  - 有軌跡的影片，**這塊取代 Immich 原本的位置地圖**，跟設計稿一樣只有一張地圖。沒有軌跡的項目照舊顯示原本的地圖。想兩張都顯示的話，把 `DetailPanel.svelte` 裡的 `&& !hasGoproTrack` 拿掉就好。
- **Action 模式的軌跡區塊**（`GoproTrackSection.svelte`、`GoproElevationProfile.svelte`）：
  - 四格數字，排成 2×2：距離、落差、最高速度、平均速度（例如「46.7 km/h」「21 km/h」）。
  - 同一張地圖。
  - 海拔剖面：右上角是目前時間和海拔（例如「0:58 · 675 m」），一條直線標出播放位置，左上和右下是最高和最低海拔。
  - 沒有 GPS 軌跡的影片，區塊只有標題「沒有 GPS 軌跡」，沒有內容。
- **改到 Immich 原有的檔案**：`DetailPanel.svelte` 加 3 行（import、狀態、`GoproTrackPanel`）、改 1 行（有 GoPro 軌跡時不顯示原本的地圖）。
- **翻譯**：兩個翻譯檔各再加 12 個 key。
- 測試用的 `ComponentHost.svelte`（第 1 步加的）改成不用泛型。原本的寫法在用 tsconfig 跑 `svelte-check` 時會有型別錯誤（專案自己的 `check:svelte` 不用 tsconfig，所以之前沒看到）。改成跟 Immich 的 `PageHost.svelte` 一樣的寫法。

### 跟設計稿不同的地方

- 目前位置旁邊只有速度，路線名稱等第 3 部分。地圖上依難度上色的路線、圖例、「經過的 Whistler 路線」也是第 3 部分。
- 海拔剖面的最高和最低海拔，設計稿是直接疊在線上，截圖時看得出會壓到線。改成上下各留 12 px 給這兩個標籤，剖面高度從 56 px 改成 64 px。
- 四格數字改成 2×2（使用者，2026-12-03）。設計稿是一排四格，標籤是「最高 km/h」「平均 km/h」，在 360 px 寬的面板裡會被截成「Max km…」。標籤改成「最高速度」「平均速度」（英文 Max speed、Avg speed），單位放到數字後面，一排四格放不下，所以排成兩排。

### 驗證結果（2026-12-03）

- 新增 13 個單元測試，GoPro 相關的測試共 53 個，全部通過。
  - 計算 5 個：座標和範圍、內插、騎過的那段、時間比例、海拔剖面路徑（包括海拔完全沒變的情況）。
  - 軌跡區塊 3 個：四格數字、地圖關掉時不顯示地圖、海拔剖面跟著播放時間。
  - 一般資訊面板 4 個：有軌跡、GoPro 影片沒有軌跡、沒有 GoPro 資料、照片不呼叫 API。
  - 區塊 1 個：軌跡區塊有內容。
  - 地圖本身（MapLibre 和圖磚）單元測試載不了，在開發版用真實影片看。
- `tsc`、`svelte-check`、eslint、prettier 通過。
- 網頁全部的單元測試：第一次 496 個裡 495 個通過，1 個是 Immich 原有的搜尋頁測試逾時（跟第 1、2 步一樣）。單獨重跑通過，整批再跑一次 496 個全部通過。
- **開發版畫面**：用無頭 Chromium 登入開發版，深色和淺色各一輪，語言是繁體中文。每次等 9 秒讓圖磚載完再截圖。
  - GX012161 的一般資訊：「GoPro 軌跡 600 m · −91 m」、地圖（起點、終點、目前位置 3 個標記）、按鈕和說明文字。面板裡只有這一張地圖。
  - 點播放器上的第 2 個書籤：影片跳到 37.7 秒，目前位置移到那裡，速度從「36 km/h」變成「10 km/h」。
  - 按「開啟 Action 模式」：切到 Action 模式，焦點在開關上。四格是「600 m」「−91 m」「46.7 km/h」「21 km/h」，中文和英文都完整顯示。
  - 點 0:56 的 HiLight：海拔剖面變成「0:58 · 675 m」，直線在 56.5% 的位置，地圖上的速度是「38 km/h」。
  - 沒有 GPS 定位的 GX011990：一般資訊沒有 GoPro 軌跡也沒有地圖；Action 模式的軌跡區塊是「沒有 GPS 軌跡」。
  - 有 GPS 位置但沒有 GoPro 軌跡的項目：照舊顯示 Immich 原本的位置地圖。
  - 照片：沒有 GoPro 軌跡。
  - 在地圖上用滾輪往下再往上滾：一般資訊和 Action 模式都是面板捲了 200 px，比例尺維持 100 m，地圖沒有縮放。雙擊也不會縮放。按 + 變成 50 m，按 − 回到 100 m。
  - 整個過程瀏覽器沒有錯誤。

### 發現的問題（第 1 部分，已修正）

- **縮時影片的距離不對**：GX012055 的軌跡只有 3 個點、影片 0.7 秒，三個點實際相隔約 52 m，伺服器算出來的距離卻是 0.9 m，摘要顯示「1 m · −25 m」。看起來距離是用速度乘以影片時間算的，縮時影片的影片時間被壓縮了。
  - **已修正（2026-12-03）**：原因、修法和驗證在 `PART1.md` 第 2 步的「縮時影片的修正」。現在軌跡有 21 個點，摘要是「86 m · −27 m」。

### 開發環境的注意事項

- 無頭 Chromium 可以畫 MapLibre 的地圖，但圖磚從 `tiles.immich.cloud` 載，要等幾秒再截圖。
- 測試裡會顯示地圖的元件，先呼叫 `test/unit/gopro-data.ts` 的 `preloadConfigWithoutMap()`，把公開設定的地圖關掉。不然測試會去載 MapLibre 和圖磚。
- `getPublicConfigQuery` 的資料一定要先載好（`createPreloadedQuery` 沒有資料會直接丟錯）。用 `#test/unit/fixtures.ts` 的 `test` 會自動載；直接用 `it` 的測試要自己呼叫上面那個函式。
