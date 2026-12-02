# 第 1 部分（伺服器）：步驟和進度

`SPEC.md` 開發順序的第 1 部分，切成 4 步，一次只做一步。每一步做完都在這裡更新狀態。

| 步驟 | 內容 | 狀態 |
|---|---|---|
| 1 | **解析器**：從 MP4 讀出原始資料（HiLight、相機設定、GPS 點、感測器串流） | 完成（2026-12-03） |
| 2 | **整理資料**：軌跡摘要、每秒數列、事件（騰空、衝擊、音量峰值、疑似摔車） | 未開始 |
| 3 | **資料庫和 metadata 流程**：資料表、migration、接上 `AssetExtractMetadata` | 未開始 |
| 4 | **API 和驗證**：端點、OpenAPI、重新掃描開發版、對照真實影片 | 未開始 |

## 第 1 步：解析器

程式在 `server/src/utils/gopro/`，只讀檔，不碰資料庫。

- `gpmf.ts`：GPMF 的 KLV 格式解碼。
- `mp4.ts`：讀 `moov`、找出 `gpmd` 軌每一筆資料的位置和時間（含 edit list）。
- `reader.ts`：`readGopro()` 回傳 `GoproRaw`，沒有 GoPro 資料時回傳 `null`。

對照 Python 原型：`poc/extract_track.py`（GPS）、`poc/sensors.py` 的 `streams()`、`gopro_common.py` 的 `hilights_ms` / `hlmt_ms` / `gpmf_strings`。

### 驗證結果（2026-12-03）

- 單元測試 20 個通過；lint、prettier、`tsc` 通過。
- GX012161 跟原型比對：GPS 1,865 點、ACCL 20,385 筆、GRAV、AALP、WNDM、MWET 的筆數和數值都相同，HiLight、MUID、相機字串也相同。
- 跟原型不同的一處：最後一筆遙測資料不滿 1 秒。原型一律當成 1 秒，最後那段會晚最多 0.5 秒；這裡用實際長度，比較準。其他時間差小於 1 毫秒。
- 掃過 `fixed_quik*` 全部 302 支影片（519 分鐘）：共 32 秒，沒有錯誤，全部是 HERO9 Black，都有遙測軌。
- 247 支 GX 影片的 HMMT、HLMT、長度，跟 `poc/data/survey_meta.json` 全部相同。

### 第 2 步要處理的情況

- 93 支影片有遙測但 GPS 沒定位（`fix` 都小於 2）；209 支有定位。
- 修剪檔共 55 支（53 支檔名有 `trimmed`，另外 2 支是 UUID 檔名），其中 52 支的遙測比畫面多出一點：從 0 秒之前開始，或超過影片結尾。整理資料時只採用 0 秒到影片長度之間的部分。這只影響存進 Immich 資料庫的內容，原檔不會被修改。
- GX012055 到 GX012058 是縮時影片：每格只有 1 筆加速度資料，騰空和衝擊沒有意義。
- `HMMT` 的時間沒有排序。
- `HLMT` 的座標在目前的檔案裡全部是 0，類型全部是 `MANL`。

## 第 2 步：整理資料

對照 `poc/sensors.py` 和 `poc/data/sensors_GX012161.json`、`action_GX012161.json`。

- 軌跡：濾掉沒定位的點，算距離、落差、最高和平均速度、GPS 開始和結束時間（UTC）。
- 每秒數列：速度、海拔、累計距離、G 值、音量、傾角、風切聲、麥克風進水。
- 事件：騰空（|a| < 0.45 g 持續 0.2 秒以上）、衝擊（峰值 3 g 以上，1.5 秒內只算一次）、音量峰值（前 5 個，間隔 4 秒以上）。
- 疑似摔車：大的衝擊之後速度接近 0 並停留幾秒。原型沒有做，門檻要用真實影片定。

## 第 3 步：資料庫和 metadata 流程

- 新資料表存每支影片的 GoPro 資料；搜尋要用的數值（有沒有 HiLight、有沒有 GPS、最高速度、距離、落差）放獨立欄位。
- HiLight 的兩種來源（`HMMT`、`HLMT`）分開存。
- 在 metadata 讀取流程裡呼叫解析器。讀 GoPro 資料失敗不能讓整個 metadata 工作失敗。

## 第 4 步：API 和驗證

- 提供讀取單一影片 GoPro 資料的端點，更新 OpenAPI 和 SDK。
- 開發版重新掃描「quikdownloads (fixed)」，對照 `HiLight總表` 和原型的輸出。
- 完成後在 `gopro` 分支 commit。

## 執行測試

```
MSYS_NO_PATHCONV=1 docker exec -w /usr/src/app/server gopro_server pnpm vitest run --config test/vitest.config.mjs src/utils/gopro
```
