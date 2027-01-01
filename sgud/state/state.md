# 現況（w-knowledge-summarize）— 2027-01-02

> 只記現況，不寫過程（過程在 `../exp/`）。接續工作先讀本檔；完成一項功能或結束一輪工作即更新。
> **路徑基準**：原始碼在 `src/`，下文與分檔所列檔案路徑除已標 `src/` 或 `test/` 者外皆相對 `src/`。
> **用語**：「使用端」＝使用本套件之專案；「抓取套件」＝npm `w-knowledge-capture`；「下游」＝讀本套件產物之後續工作。

## 身分與位置

- npm `w-knowledge-summarize`（`package.json` 版本 1.0.x）；主入口 `src/WKnowledgeSummarize.mjs`（只有具名匯出 277 個，無 default，鐵則 15；2027-01-02 增 `votesByIndexOf`、`verdictFieldsOf`、`VERDICT_MIN_REASON`，刪 `reserveFnOf`；2026-12-31 增 `rewriteMdText`、`syncPendingOf`、`syncPatchOf`、`summarizeFeaturesOnOf`、`poolOrderOf`，刪 `NOTE_ARRAY_FIELDS`、`NOTE_PRODUCED_FIELDS`；2026-12-26 增 `mdFrontProblemOf`；2026-11-08 起含產出鏈與選件之 9 個：`stores/noteProduced` 6、`stores/notePatch` 增 2〔2026-12-31 已刪〕、`ops/notesByProvenance` 1）、總組裝 `createKnowledgeSummarize`、執行期件 `createSummarizeRuntime`、物件 `summarizeObject.mjs`。
- **佈局**（2026-11-01 比照自有套件重整）：`src/`（根層 5 檔＋`bench/ core/ domain/ ops/ stages/ standards/ stores/`）、`test/`（48 個 `*.test.mjs`＋`tools/` 16 檔＋`golden/`，皆隨 npm 包發布）、`toolg/`（`addVersion`／`modifyReadme`／`cleanFolder`／`gDocsExams`／`gDistRollup`）、`g.mjs`（離線範例）、`.editorconfig` 等根目錄範本檔；`dist/`、`docs/` 為發布流程產製物。`main` 指 `dist/w-knowledge-summarize.umd.js`，不設 `exports` 與 `files`；**不提供 `.npmignore`**（2026-11-02 起；使用者 2026-11-01 裁示：npm 包＝git 版控內容，依 `.gitignore`；本套件無外部執行檔、`test/`〔約 1.2MB〕與 `docs/`〔約 4.1MB〕皆 <10MB），`sgud/`、`test/`、`docs/` 皆隨包，`CLAUDE*.md`、`tmp`、`test/_tmp` 由 `.gitignore` 排除（下游以 `w-knowledge-summarize/src/…`、`w-knowledge-summarize/test/tools/…` 深層路徑取用）。
- 依賴：`dependencies`＝`w-knowledge-capture` ^1.0.112（只經 `src/core/capturePackage.mjs`，指定詞 `w-knowledge-capture/src/WKnowledgeCapture.mjs`；測試橋接取其 `test/tools/`；產出鏈共用件 `makeProduced`／`appendProduced`／`pkgIdOf`／`createPromptFpCache` 自 1.0.12 起；扣保留之 `reservedAiCallOf`、`captureCallMsOf`（多席）、`stageReserveGateOf` 自 1.0.18 起；時刻判準 `msOfTimeTZ`／`msOfTimeTZParam` 自 1.0.72 起；不切開字元之截斷 `cutAtChar`）、`wsemi` ^1.9.133（切章 `mdGetSections`、參數表 `mdTable`、壓單行 `strOneline`；須 Node.js 24 以上）；`devDependencies`＝`w-data-pipeline` ^1.0.98、`w-dispatch-ai` ^1.0.180、`w-orm-lmdb` ^1.0.131（皆只測試取用）、`w-package-tools` ^1.1.49（`toolg/` 用，並帶入 mocha、jsdoc）。
- 被誰用：下游套件各經其 `core/summarizePackage.mjs` 取用本套件（深層路徑 `w-knowledge-summarize/src/…`）；使用端經其轉接檔取用。
- 發布由使用者／主控處理；發布前確認與套件化重整已完成（見〈最近驗證〉）。

## 審計與結構

| 項 | 狀態 |
|---|---|
| 套件審計（2026-10-11～12） | **結案**：結論見經驗檔〈審計之心得〉；共用件之歸屬見 GEN-19 |
| 泛用化審計（2026-10-28） | 結案；`cfg.lang`（GEN-20）；domain 契約新選項（`domain.contract`、`stageOpts.summarize.sink`、`stageOpts.triage.rank`）皆 opt-in |
| 隨下游審計之修改（2026-10-29） | `runPanelPage` opt-in 擴充＋`PANEL_THIRD_STOP`、`sectionItemsOf`、`stageKit.bagCtx` 入共用件之家；`standards/stockFix.mjs` 有 skipped 之標準列修不了（SS3）、測試「SS3 之概念轉正體會改分群鍵者」（647 → 648） |
| `sgud/` 套件角度整理（2026-11-01） | 結案：檔名去 `專案-` 前綴（`rulebook_general`／`rulebook_summarize`／`rulebook_standards`、`process_common`／`process_summarize`／`process_standards`、`experience_general`）；內容剝除使用端（宿主專案）專屬部分、改套件角度，規則 ID 與節號不變，缺號者見各索引〈已移出〉；盤點指令皆於套件根重跑 |

## 最近驗證

| 日期 | 項 | 結果 |
|---|---|---|
| 2027-01-02（ks2101） | 時刻先後改依時刻、處置時刻之檢核與保留時間改取抓取套件之同一份、停用摘要子階段時之摘要句、預篩開關以有效值判、每輪只列出一次筆記集合（SUM-24；新增 `stores/roundNotes`）、判定小組一席回覆之讀法收為公開之一份（新增 `core/standards/panelVotes`）、測試字樣改中立詞後全套 | **1258 ✓、0 ✗、5 pending**（pending＝`api-summarize-bench-ai` 五角色）；機械變異 514 項判殺 499 項，存活 15 項皆已處置；自訂 27 項判殺 26 項、等價 1 項；摘要之提示詞 408 份改前改後逐字相同；`dist/`、`docs/` 未重產 |
| 2026-12-31（ks1887） | 外審發現之修正（詞彙單一、功能檢核計入選項、數字紮根、改寫 md 逐字保留、尚未同步者之保護、回退先讀帳）與改接 w-knowledge-capture 1.0.111 後全套 | **1168 ✓、0 ✗、5 pending**（pending＝`api-summarize-bench-ai` 五角色）；改前碼對現行測試 61 ✗；逐項改回 43 項皆轉紅；機械變異 1,364 項，存活 183 項皆已處置（補案 142、等價 41）；輸出樹 66 檔與改前對拍，3 檔不同皆為刻意修正，AI 呼叫 9 次逐次相同（替身）；改動之列 eslint 0；`dist/`、`docs/` 未重產 |
| 2026-12-27 | 配合 wsemi 1.9.128：章名去頭尾之全形空白改由本套件做（SUM-18；1.0.99 之標題行尾帶全形空白者讀不到該章，下一版起修正）；測試補設定型別 `ptimer` 之樣本，記帳失敗之注入改於開檔處（附寫已改用 `fsAppendLine`） | 整套 **1094 ✓、0 ✗、5 pending**（22:09 完成） |
| 2026-12-26 | 中斷後可重跑（SUM-23）、改寫 md 前核對全文與新建不覆寫（SUM-22）、屬性區塊之終止列與陣列判準（SUM-21）、功能開關與設定逐節判定（GEN-26 ⑦⑧）、處置帳開 `seq`；新增 `stores/noteFile`、`stores/noteUnits`、`stores/openRun`、`unit-summarize-note-file`、`unit-summarize-interrupt`、`unit-summarize-interrupt-retag`、`test/tools/faultKit`、`test/tools/faultScenes`）後全套 | **1093 ✓、0 ✗、5 pending**（pending＝`api-summarize-bench-ai` 五角色；以尚未發布之 wsemi 1.9.128 再跑同數）；注入掃描（存量套用、回退、同步、重標；第 k 次磁碟或集合動作拋錯與行程中止、其間改檔與否）改前 1504 格 418 不符，改後 1784 格 0 不符；逐點改回 77 項，74 項轉紅，其餘 3 項為同一設定節另有他處判定之等價變異；有效輸入 239 案與改前對拍：處置帳之 `seq` 與 `rollbackOfSeq` 21 案、記錄之鍵序 1 案、日誌與報告契約之新增項 1 案為預期差異，其餘 0 處不同，AI 呼叫 318 次逐次相同（替身）；改動之檔 eslint 0；`dist/`、`docs/` 未重產 |
| 2026-12-26 | 空陣列一律為一項都不選、存量處置與稽核與同步之 `opt` 含不認得之鍵即拋（GEN-26 ⑤⑥）；組提示詞之成員可回傳 Promise 而每一處皆等待（GEN-27；新增 `unit-summarize-async-domain`）；排序改碼元序（鐵則 19）後全套 | **1029 ✓、0 ✗、5 pending**（pending＝`api-summarize-bench-ai` 五角色；以尚未發布之 wsemi 1.9.128 再跑同數）；改前碼對新測試 33 ✗；逐點改回 31 項，29 項轉紅，其餘 2 項為同一處重複防線之等價變異；有效輸入 239 案改前改後對拍：空陣列 6 案、分類法版本與工作先後 46 案為預期差異，其餘 0 處不同，AI 呼叫 318 次逐次相同（替身）；以舊雜湊之狀態檔升版：沿革多一筆、AI 呼叫 0、重標 0、md 不變；改動之檔 eslint 0；`dist/`、`docs/` 未重產 |
| 2026-12-26 | 決定範圍、停止條件、批量與寫入目標之選項給了而無效即拋（GEN-26；新增 `core/strictOpts`、`unit-summarize-strict-range`）；屬性區塊讀不到之筆記 md 不寫回、讀檔時去除 BOM（SUM-21；新增 `mdFrontProblemOf`、`unit-summarize-md-front`）；修補回覆之編號、未知鍵檢查、錯誤訊息改用共用函數後全套 | **1005 ✓、0 ✗、5 pending**（pending＝`api-summarize-bench-ai` 五角色；以尚未發布之 wsemi 1.9.128 再跑同數）；改前碼對新測試：`-strict-range` 26 ✗／7 ✓（其後另增 2 案，改前皆紅）、`-md-front` 74 ✗／2 ✓；嚴格讀取站點與屬性區塊各處置之變異 126 項，補測試後存活 7 項（4 項等價，3 項為非本次改動之未知鍵檢查，由他檔之測試負責）；有效輸入 239 案（寫出 831 檔、AI 呼叫 318 次，皆為替身）改前改後 0 處不同；改動之檔 eslint 0；`dist/`、`docs/` 未重產 |
| 2026-12-25 | 讀不到之判定擴及下游投影章並檢查章之版型、同步日誌一筆一列、記錄之樣本期間單行，並補測試缺口（SUM-17、SUM-18、SUM-20、STD-22） | 受影響之 25 檔逐檔跑 **675 ✓、0 ✗、0 pending**（新增 4 案），**未整套重跑**；新改處與測試缺口之人工變異 27 項皆轉紅；隨機筆記 2,500 篇改前改後之存量處置與還原閘只差原因文字；主入口匯出 271 不變；`dist/`、`docs/` 未重產 |
| 2026-12-25 | 來源章之保護（讀不到或被一級標題切斷者，SS3、SS4 不改）、摘要段日誌一筆一列、記錄之概念與限制單行，並補測試缺口（SUM-17、SUM-18、SUM-20、STD-22） | 受影響之 23 檔逐檔跑皆 0 失敗（新增 17 案），**未整套重跑**；新改處與測試缺口之人工變異 55 項皆轉紅；主入口匯出 271 不變；`dist/`、`docs/` 未重產 |
| 2026-12-25 | 筆記 md 之值壓單行、切章與讀清單改用共用函數（`core/md/sections`）、參數表改 `mdTable`、入庫截斷改 `cutAtChar`、批次日誌壓單行（SUM-16～19；依賴升 `w-knowledge-capture` 1.0.107、`wsemi` 1.9.127；SS2 升第 2 版；處置帳加 `split`；新增 `test/tools/h1Notes.mjs`）後全套 | **871 ✓、0 ✗、5 pending**（改前 818 ✓、1 ✗＝抓取套件之必看字樣增列；pending＝`api-summarize-bench-ai` 五角色）；一般筆記 400 篇（含章內一級標題 150 篇）改前改後之組裝與讀取逐位元組相同；提示詞標準檔不變；主入口匯出 271 不變；eslint 442 不變、新檔 0；變異檢查未完：人工 62 項存活 2（已補案），機械抽樣 200 項跑過 87（存活 1，等價），待整輪重跑；`dist/`、`docs/` 未重產 |
| 2026-12-24 | 忠實性覆核回覆之項編號（STD-16）、筆記參數表之換行（SUM-16）後單跑受影響之測試檔 | 16 檔 **339 ✓、0 ✗、0 pending**（逐檔依序跑，含 `unit-summarize-package`、`-standards`、`-bench`、`-domain`、`-faith`、`-stages`）；全套未跑；`dist/`、`docs/` 未重產 |
| 2026-12-08 | 主入口去掉 `export default`（鐵則 15；`composeNamespaces` 保留作載入期檢查；測試與 `g.mjs` 改 `import * as`）後全套（`npm test`） | **817 ✓、0 ✗、5 pending**（改前 816 ✓；增 1 案＝載入期檢查之涵蓋）；`dist/`、`docs/` 未重產 |
| 2026-12-04 | 時刻參數收嚴（配合抓取套件 1.0.72；依賴升 `w-knowledge-capture` 1.0.72、`wsemi` 1.9.99、`w-dispatch-ai` 1.0.138；`stockFix.applyNoteStockFix` 入口先驗並先算期限、`ops/syncNotes` 入口驗時鐘、`stores/noteHolds` 期限於寫入前先算、`ops/notesByProvenance` 之 `since`／`until`；新增 `unit-summarize-time-zone`、`test/tools/timeZoneProbe.mjs`）後全套 | **816 ✓、0 ✗、5 pending**（改前 805 ✓；升版後未改碼 804 ✓、1 ✗＝處置帳 `since` 用代號時刻之案）；修前紅 7 案（升版後未改碼）；變異 17 個全數擊殺；外審 neon 1 份（sol 額度用盡）；`dist/` 重建、打包乾淨安裝後 ESM 與 UMD 匯出各 271 一致；`docs/` 未重建（發布流程產製） |
| 2026-11-11 | 扣保留之 AI 呼叫六站改經抓取套件之 `reservedAiCallOf`（預篩、SS5 兩席、摘要、修補、SS14 三席、重標；刪 `summarizeCallMsOf`、`reserveGateOf`，改 `captureCallMsOf`、`stageReserveGateOf`；升 `w-knowledge-capture` 1.0.18、`w-dispatch-ai` 1.0.86；新增 `unit-summarize-reserved-call` 14 案、`unit-summarize-retag` 增 5 案，判定小組之呼叫次數改只計確實送出者，`unit-summarize-reserve` R3 改寫為續派門檻，`unit-summarize-reserve-gate` 改驗所依之抓取套件件，`unit-settings` 補 `growth` 樣本）後全套 | **805 ✓、0 ✗、5 pending**；修前（HEAD 碼＋HEAD 測試＋新依賴）784 ✓、2 ✗（`growth` 樣本，升版連帶）、5 pending；修前紅（新改測試對 HEAD 碼）19 ✗＋`reserve-gate` 載入即敗；變異 34 個（六站各改回舊寫法、逐席回退、包成 async、不帶 spec、進門門檻 0／他席估計／封頂 60 秒、內建路徑丟預算或 spec、名額不併入、計次移回包裝前）全數擊殺；外審 terra 1 份 8 條（屬實 6、部分屬實 2）；eslint 新檔 0 錯誤、既有檔錯誤數與 HEAD 相同 |
| 2026-11-08 | 產出鏈 stage 登記（SUM-15 第二輪：人工匯入 `ingest`、重標之 AI 重判 `retag`、機械改名維持 `standards-fix`；`NOTE_WRITE_STAGE` 增 `retagMech`；`unit-flow-summarize-provenance` 增 P5 人工匯入與選件案）後全套 | **786 ✓、0 ✗、5 pending**（上一輪 785）；修前紅（對本輪改動前之工作樹）8 ✗／93 ✓；變異 10 個全數擊殺（含「AI 重標仍記 standards-fix」「匯入仍記 summarize」）；eslint 新檔 0 錯誤、既有檔錯誤數不變 |
| 2026-11-08 | 筆記之產出鏈（SUM-15；新增 `stores/noteProduced`、`ops/notesByProvenance`；`stores/notePatch` 增深合併殘留之先清；摘要新建、人工匯入、重標、同步修正、存量處置接線；預篩確認之票 `triageVotes`；新增 `unit-summarize-provenance` 38 案、`unit-flow-summarize-provenance` 12 案，`unit-summarize-retag`／`-sync`／`-stockfix` 各增〈產出鏈〉組 5／4／3 案）後全套 | **785 ✓、0 ✗、5 pending**（改前 723 ✓；增 62 案；pending＝`api-summarize-bench-ai` 五角色）；修前紅：新檔對改動前之 HEAD 載入即敗（新模組缺失），對「HEAD＋只加輔助模組、不接站點」之半修版 31 ✗／112 ✓；變異 59 個全數擊殺、0 存活；L3 前後 diff（摘要新建 4、人工匯入 1）md 去掉 `produced_*` 行後逐位元組相同、記錄去掉產出鏈三欄後逐欄相同；既有測試只改三處斷言（皆新增欄位）；eslint 新檔 0 錯誤、既有檔錯誤數與 HEAD 相同；`npm pack` 內容與 `dist/`、`docs/` 未動 |
| 2026-11-05 | 預篩（含第二席確認）、摘要（含修補、忠實性覆核）扣保留給後段之時間（SUM-14；新增 `core/stages/stageReserve`；新增 `unit-summarize-reserve` 27 案、`unit-summarize-reserve-gate` 12 案，`unit-summarize-log-contract` 增 1 案）後全套 | **723 ✓、0 ✗、5 pending**（改前 683 ✓；pending＝`api-summarize-bench-ai` 五角色）；修前碼（改動前之原始碼）對 `unit-summarize-reserve` 20 ✗／7 ✓（7 ✓＝保留未給行為不變與不誤報之守門案）；變異 58 個全數殺死、0 存活；保留未給之行為與提示詞不變（`unit-summarize-stages`、`unit-flow-summarize`、`unit-summarize-retag` 原案全綠） |
| 2026-11-02 | 字數類 opt／逐篇 budgets 以 `iseint` 判定後 `Number()` 取值（GEN-25；wsemi 升 ^1.9.44；新增 `unit-summarize-charcount` 31 案、`test/tools` 4 檔〔嚴格版替身〕）後全套 | **683 ✓、0 ✗、5 pending**（改前 652 ✓；增 31 案；pending＝`api-summarize-bench-ai` 五角色）；修前碼對新測試 20 ✓／11 ✗（修前紅）；修前修後提示詞差分：有效值與未給 9,834 比對 0 差；變異 16 個殺死 15、存活 1（等價）；嚴格版 `strTruncate` 下修前碼 35 案拋錯、修後 0 |
| 2026-11-02 | 升抓取套件 `w-knowledge-capture` ^1.0.2（`wsemi` ^1.9.40、`w-package-tools` ^1.1.22 本已就位）、五角色 `casesHelp` 之題組路徑改 `src/bench/cases/…`、`unit-summarize-bench` 首行正規式改 `node src/bench/cli.mjs` 並於用法案補斷言（`--help` 首行、不含舊字串、題組路徑存在）、`unit-summarize-stores` 之 `knownConceptOf` 案概念樣本改合成後全套；`node toolg/gDocsExams.mjs` 實跑 exit 0 | **652 ✓、0 ✗、5 pending**（升版後未改測試前 651 ✓、1 ✗＝釘舊首行之用法案；案數不變）；`migrate-sgud --apply` 末行 `hygiene=ok pack=ok(203 檔)`；`npm pack --dry-run` 203 檔（`sgud` 11、`test/tools` 8、`CLAUDE*.md` 0） |
| 2026-11-02 | 發布面改依 git 版控內容（刪 `.npmignore`；`unit-summarize-package` ② 改判準並增〈打包清單〉案）、命令列用法字串改 `node src/bench/cli.mjs`（五角色 `command` 與 `cli.mjs` 之用法、錯誤訊息；`unit-summarize-bench` 增〈用法為實際可執行路徑〉案）、`unit-summarize-stores` 素材問題理由樣本改合成之中立樣本、`captureForTest.mjs` 註解修正後全套 | **652 ✓、0 ✗、5 pending**（改前 650 ✓、5 pending；增 2 案）；`npm pack --dry-run` 203 檔（`sgud` 11、`test/tools` 8、`test/*.test.mjs` 30、`test/golden` 1、`docs` 79、`CLAUDE*.md` 0）；`migrate-sgud --apply` 末行 `hygiene=ok pack=ok` |
| 2026-11-01 | `sgud/` 套件角度整理後全套（只動 `sgud/`，程式與測試未改） | **650 ✓、0 ✗、5 pending**（與整理前同數；pending＝`api-summarize-bench-ai` 五角色） |
| 2026-11-01 | 套件化重整（原始碼移入 `src/`、補根目錄檔／`g.mjs`／`toolg/`、`package.json` 比照自有套件、`lodash-es` 取單函數路徑、`src/` 匯出函數 163 個之 JSDoc〔說明、`@param`、`@returns`、`@example`〕100%、README 比照範本、當時以 `.npmignore` 定發布面〔2026-11-02 起改無 `.npmignore`，見上列〕）後全套 | **650 ✓、0 ✗、5 pending**（pending＝`api-summarize-bench-ai` 五角色，未設 `WK_LIVE_AI=1` 不跑）；`jsdoc -c .jsdoc`、`gDocsExams`、`gDistRollup` 皆 exit 0；`require(dist)` 具名匯出 261＝主入口 261；當時 `npm pack --dry-run` 82 檔（含 `test/tools` 8 檔、`模型評比.csv`；現況見上列）；tarball 於全新最小專案安裝後深層路徑、`info()`、`test/tools/summarizeTestKit.mjs`、`require` 皆可用 |
| 2026-11-01 | 同步子階段補傳每輪依賴之語言設定（`stages/syncStage.mjs`：lang 非繁體中文時同步路徑之 SS3 不判、不轉字形；GEN-20 ①）＋ `unit-summarize-sync` L 案後全套 | **649 ✓、0 ✗、5 pending** |
| 2026-11-01 | 抓取改取 npm 套件 w-knowledge-capture 1.0.1（抓取埠與測試橋接改 npm 指定詞、package ① 守門分相對／npm 兩形）；STD-01 之 fixKeepLinks 案補連結與網址不轉之斷言；依賴對齊 | **648 ✓、0 ✗、5 pending** |
| 2026-10-30 | 全套（package 守門增 sgud／ignore 檔判準後） | **648 ✓、0 ✗、5 pending**（真 AI） |
| 2026-10-29 | SS3 存量處置有 skipped 者列修不了：複本複驗 `fix SS3 --apply` | 修不了 5、held 5、重掃 5、無回退判準、exit 0 |

## 功能現況（對應規則帳本）

| 功能 | 狀態 | 規則／測試 |
|---|---|---|
| 預篩 triage（標題＋開頭片段；fail-open） | 落地 | SUM-01～03；`unit-summarize-stages`、`unit-flow-summarize` |
| 摘要 summarize（依字數打包、納入閘、數字紮根、md 落地） | 落地 | STD-05、STD-02；`unit-summarize-material`、`unit-summarize-digest`、`unit-summarize-standards` |
| 重標 retag（分類法同步：改名機械、新增／退役 AI 重判、守門） | 落地 | SUM-10～12；`unit-summarize-retag` |
| 預篩、摘要扣保留給後段之時間（開工前與每輪開工前判「扣保留後剩餘 ≥ 該席位一次呼叫之估計」、呼叫以「剩餘−保留」封頂、不足時文件留池並附 `detail.deferred`；修補／覆核不足時本批不套用；保留未給行為不變） | 落地（2026-11-05；預篩主迴圈、第二席確認、摘要主段、修補、覆核；與重標同法）；2026-11-11 起六站每次 AI 呼叫經抓取套件之 `reservedAiCallOf`（逐次進門、遞補鏈內以 min(進門門檻, 席位 `minAttemptMs` ?? 60 秒) 判停；守門閘、一次呼叫之估計取抓取套件之同一份） | SUM-14（規則帳本鐵則 12）；`unit-summarize-reserve`、`unit-summarize-reserve-gate`、`unit-summarize-reserved-call`、`unit-summarize-retag`〈扣保留之 AI 呼叫〉、`unit-summarize-log-contract` |
| 筆記之產出鏈 produced（記錄加 `produced`／`producedHistory`／`producedHistoryDropped`，md front matter 只加純量鍵 `produced_stamp`／`produced_stage`／`produced_provider`；落筆記之站點〔摘要新建、人工匯入、分類法重標、同步修正、存量處置〕一律經 `stores/noteProduced`；`provider` 取該次呼叫之成交條目〔遞補者〕、成交條目未知者不寫；`promptFp` 取評比機制之指紋；依之選件 `notesByProvenance`〔純讀〕；預篩確認小組之票寫文件記錄 `triageVotes`） | 落地（2026-11-08；規格為跨套件之「知識套件之產出鏈」）；stage 依規格 §4：`summarize`（摘要新建）、`ingest`（人工匯入）、`retag`（重標之 AI 重判）、`standards-fix`（機械改名、同步修正、存量處置；2026-11-08 第二輪登記） | SUM-15（規則帳本鐵則 13）；`unit-summarize-provenance`、`unit-flow-summarize-provenance`、`unit-summarize-retag`／`-sync`／`-stockfix` 之〈產出鏈〉組 |
| 同步 sync（筆記 md 之標題／概念／一句話重點變更偵測、過筆記標準） | 落地 | SUM-13；`unit-summarize-sync` |
| 素材問題退回抓取（`summarize.refetch`） | 落地 | SUM-08；`unit-summarize-material` |
| 檢定標準 SS1～SS14 之掃描與存量處置（逐單位回退；skipped 列修不了） | 落地 | STD-05／22／25；`unit-summarize-audit`、`unit-summarize-ops`、`unit-summarize-holds`（STD-29「已不再違反之結案」在本套件為筆記同步重驗：`ops/syncNotes` 之 `resolveNoteHolds`，存量處置不列 `resolvable`） |
| SS5 預篩攔下之第二席確認（`summarize.standards.triageConfirm`） | 落地；預設關 | STD-13；`unit-summarize-stages` |
| SS14 忠實性覆核（`faithCheck`）與修補（`repair`） | 落地；預設關（存量須原文回溯） | STD-16；`unit-summarize-faith`、`unit-summarize-repair` |
| 判定小組之設定面、字樣表、單頁執行器（四工作同用） | 落地 | STD-10／28；`unit-core`、`unit-summarize-assembly` |
| 免費 AI 能力評分（五角色） | 落地；補跑 2026-10-08、10-09 完成（`模型評比.csv`） | GEN-15／16；`unit-summarize-bench` |
| 語言設定 `lang` | 落地 | GEN-20；`unit-summarize-locale` |
| 解讀時刻字串之入口須帶時差（`YYYY-MM-DDTHH:mm:ss[.sss]` 加 `Z` 或 `±hh:mm`；`applyNoteStockFix` 之 `opt.at`／時鐘、`readNoteStockLedger` 之 `since`、`notesByProvenance` 之 `since`／`until`、`syncNotes` 之時鐘、待判登錄之 `nowIso`、自訂 `cfg.clock`；不合即拋、先於任何寫入） | 落地（2026-12-04；配合抓取套件 1.0.72） | 鐵則 14；`unit-summarize-stockfix`〈時刻參數須帶時差〉、`unit-summarize-holds`、`-sync`、`-provenance`、`-assembly`、`-time-zone` |
| 字數類 opt（`summarizeCharsPerDoc`、`triageCharsPerDoc`、`longDocChars`）與逐篇 `budgets[i]` 之判定（`iseint` count、下限 1 → `Number`；非預期改用預設，含 `Infinity`）；wsemi 第 3 輪嚴格版 `strTruncate` 替身下不拋錯 | 落地（2026-11-02；wsemi 第 3 輪尚未改，本套件先行） | GEN-25（規則帳本鐵則 11）；`unit-summarize-charcount` |
| 忠實性覆核回覆之項編號先判型別再轉數字（2026-12-24）；一席回覆之讀法收成公開之一份 `core/standards/panelVotes`：編號只收整數之數字、理由只收字串、同編號矛盾作廢（2027-01-02），忠實性覆核、預篩確認與評分同此 | 落地 | STD-16（鐵則 26）；`unit-summarize-panel-votes`、`unit-summarize-standards`、`unit-summarize-bench` |
| 寫入筆記 md 之外來值壓單行、去值首之圍欄與一句話重點之 `#`；參數表由 wsemi 之 `mdTable` 產出 | 落地（2026-12-25；既有 md 不改寫；記錄之概念、限制與樣本期間同值） | SUM-16、SUM-17；`unit-summarize-domain`、`unit-core`、`unit-summarize-retag`、`unit-summarize-stores` |
| 切章與讀清單之單一實作（`core/md/sections`，內部檔）：程式碼區塊內之 `#` 與清單列不算；內容章到下一個二級標題，來源章與投影章止於一級標題；處置帳以 `split` 記切法、升版前之列以舊切法回退；SS2 升第 2 版 | 落地（2026-12-25） | SUM-18、STD-04、STD-25；`unit-core`、`unit-summarize-{standards,sync,ops,stockfix,retag}` |
| SS3、SS4 之存量處置、還原閘與同步不改程式寫入之來源章：讀不到來源章或下游投影章者本文不動、列修不了入待判；來源章被一級標題切斷者，其後之來源欄位行不改 | 落地（2026-12-25） | SUM-18、STD-22；`unit-summarize-{ops,standards,stockfix}`、`unit-core` |
| 截斷後入庫之文字不切開字元（`cutAtChar`，14 處） | 落地（2026-12-25） | SUM-19；`unit-flow-summarize`、`unit-summarize-stores` |
| 決定範圍、停止條件、批量與寫入目標之選項給了而無效即拋，先於任何讀寫與 AI 呼叫；設定與 `opt` 同一判準；`ids`、`stds`、`only` 之空陣列為一項都不選；存量處置、稽核、同步之 `opt` 含不認得之鍵即拋；設定檔不收數字字串而選項收之，維持此差異 | 落地（2026-12-26） | GEN-26（鐵則 16）；`unit-summarize-strict-range`、`unit-summarize-audit` |
| domain 之 `buildPrompt`、`buildRepairPrompt`、`buildFaithCheckPrompt` 可回傳 Promise，預篩、摘要、修補、覆核、重標之每一處皆等待；組字期間照計時間，送出前再判 | 落地（2026-12-26） | GEN-27（鐵則 18）；`unit-summarize-async-domain` |
| 排序一律碼元序（抓取套件之 `cmp`），分類法之版本雜湊各機器同值 | 落地（2026-12-26；升版後首輪狀態檔多一筆沿革，無重標、無 AI 呼叫） | 鐵則 19、SUM-11；`unit-summarize-{stores,retag,package}`、`unit-core` |
| 數字紮根（SS4 第 2 版）：帶量級、百分比、基點者不得只憑尾數；網址與編號止於中文；慣用語不當數字；材料另收小數逗號、空白千分位、科學記號；超過安全整數逐字比 | 落地（2026-12-31） | STD-02；`unit-summarize-numbers`、`unit-core` |
| 生效之詞彙只有一份，功能檢核與容量警告計入 `cfg.stageOpts`；`createSummarizeObject` 之 `run` 轉交中止訊號 | 落地（2026-12-31） | GEN-28（鐵則 23）；`unit-summarize-assembly`、`unit-settings`、`unit-summarize-object` |
| 使用者編修之保護：尚未同步者留給同步（存量處置、還原閘）；改寫 md 時屬性區塊未改之列逐字保留；回退先讀處置帳（`skipped`）；預演列出讀不到之 md（`unread`）；人工匯入中斷後重跑即入庫 | 落地（2026-12-31） | STD-22、STD-25、SUM-21、SUM-22（鐵則 24）；`unit-summarize-{stockfix,md-front,ops,note-file}` |
| 取件順序之末位鍵為 id（預篩、預篩確認、摘要；2026-12-31）；收錄與預篩時刻以所指之時刻比較，末位鍵由抓取套件之 `byRetryTierFifo` 帶入（2027-01-02） | 落地 | SUM-03、SUM-25（鐵則 25）；`unit-summarize-stages`、`unit-summarize-time-order` |
| 摘要每輪只列出一次筆記集合，其後依本段之寫入增補；提示詞與每批重讀者逐字相同 | 落地（2027-01-02） | SUM-24；`unit-summarize-round-notes`、`unit-summarize-round-notes-list` |
| 預篩之開關以有效值判（`stageOpts.triage.enabled` 給了布林者，摘要是否只取已放行者從之）；摘要子階段停用時物件之摘要句為通用摘要 | 落地（2027-01-02） | GEN-28；`unit-summarize-object` |
| 屬性區塊讀不到之筆記 md：檔首 BOM 於讀檔時去除；仍讀不到、沒有標題、或本文起首另有一段屬性區塊者，同步、存量處置、重標、還原閘皆不寫 md、不改記錄並列明；終止列須為整列之 `---`，`concepts`、`caveats` 有列而讀不成陣列者同樣視為讀不到；存量預演列為修不了 | 落地（2026-12-26） | SUM-21（鐵則 17）；`unit-summarize-md-front`、`unit-summarize-stockfix`、`unit-summarize-log-contract` |
| 改寫筆記 md 前重讀並比對全文，已被他人改過者不寫並列 `mdChanged`；摘要落地時同名之檔沒有記錄指向者改名保留（`<原檔名>.orphan-<時刻>`），有他篇記錄指向者拋錯不寫 | 落地（2026-12-26） | SUM-22（鐵則 20）；`unit-summarize-note-file` |
| 存量處置之套用與回退、同步、重標中斷後再執行一次即完成；處置帳開 `seq`，續作列記 `resumed`、未生效者記 `voided` | 落地（2026-12-26） | SUM-23（鐵則 21）；`unit-summarize-interrupt`、`unit-summarize-interrupt-retag`、`unit-summarize-stockfix` |
| 功能開關（`triage.enabled`、`triageConfirm`、`faithCheck`、`repair` 之 `enabled`）只收布林；設定路徑上任一節給了而非一般物件即拋；給了 `chain` 或 `stages` 時其餘選項仍驗 | 落地（2026-12-26） | GEN-26；`unit-summarize-strict-range`、`unit-settings` |
| 日誌一筆一列（整個 `src/` 之日誌，外來值壓單行） | 落地（2026-12-25） | SUM-20；`unit-summarize-log-contract`、`unit-ai-batch`、`unit-summarize-sync` |
| 套件佈局、編譯與文件（`src/`、`g.mjs`、`toolg/`、`dist`、`docs`、JSDoc 全覆蓋） | 落地 | 規則帳本鐵則 9／10；`unit-summarize-package` ②（發布面、依賴對帳、`g.mjs` 守門） |

## 已知缺口與待辦

- **疑似遺留（未刪，可能供下游取用）**：六個匯出僅自身檔內使用或僅由主入口轉出而無他處引用——`PROJECTION_SECTION_TITLES`（定義於 `core/md/sections.mjs`，由 `core/md/noteContent.mjs` 轉出）、`core/standards/numbers.mjs:outputNumbers`、`stores/materialPolicy.mjs:MATERIAL_EXCLUDE_PATTERNS_DEFAULT`、`stores/taxonomy.mjs:diffTaxonomy`／`resolveJob`／`inAddScope`。
- **字數類取值之餘項（GEN-25 範圍外，未動）**：①抓取套件之設定型別 `pint`（`Number.isInteger(v) && v > 0`）收逾 4294967295 之有限整數，`summarize.charsPerDoc`／`summarize.triage.charsPerDoc` 給此類值不在啟動期拋錯，預篩經 domain 靜默改用預設、摘要於該段開工前拋（建議由抓取套件之 `pint` 改以 `iseint` count 判定）；②同型寫法（`ispint`→`cint`）者已於 2026-12-26 改為嚴格讀取（GEN-26），`src/` 已無 `ispint`、`cint`。
- **不認得之鍵,維運函數中只有七個入口查（GEN-26 ⑥）**：存量處置四入口、`auditSummarizeStandards`、`syncNotes`、`notesByProvenance`。子階段之 `opt`、`noteFixOf` 與 `checkNote` 之 `ctx`、`ops/taxonomyOps` 與 `reviveFailedDocs` 之 `opt` 含不認得之鍵仍略過。
- **評分只收同步之提示詞（GEN-27）**：自訂 domain 之組提示詞成員回傳 Promise 者，正式管線可用，評分五角色於送出前拋錯；要支援須由抓取套件之評分核心改為等待。
- **檔首已有兩段屬性區塊之筆記 md（SUM-21）**：由 2026-12-26 以前之同步或存量處置寫出（原檔帶 BOM）；本套件不自動修，列於 `frontMissing`，由使用者刪去多出之第一段後執行一次全量同步。
- **中斷後重跑之已知限制（SUM-22、SUM-23，2026-12-26）**：①摘要落地中斷於寫 md 與入庫之間者，每次重摘各多留一個 `.orphan-<時刻>` 檔，由使用者檢視後刪除（人工匯入同此）；②筆記檔遺失而記為 `missing` 之後，以舊修改時刻放回者不會再讀，須執行全量同步；③回退之標題變更通知為至少一次，中斷後可能再通知一次。
- **SS14、SS4 之存量**須原文（使用端之原文回溯須使用者同意）。
- **沒有關閉之程式碼區塊（SUM-18，2026-12-25）**：會與其後之圍欄配成一對，其間之章與清單項讀不到。修前寫入之筆記含多行程式碼要點者，該要點之結尾圍欄與其後任一圍欄（含使用者自加者）配對，屬此類：同步、SS2、SS4、重標之讀取結果會變（讀不到之項不計）；來源章或下游之投影章在其間者，SS3、SS4 不動本文、列修不了（另有讀得到之同名章者辨認不出）；投影章在其間者，下游重算時可能多寫出一個同名之章。本套件不改寫既有 md，由使用者修正。新寫之筆記不再產生此形（值一律單行）。單獨之 CR 視為換行，既有筆記含此者切章可能改變。
- **保留時間之已知特性（SUM-14，未動）**：每輪開工判斷只用該段主席位之一次呼叫估計，不預扣同批後續修補／覆核席之時間；開工後若覆核席不夠，該批主呼叫已耗而整批不套用（與整輪逾期同，下輪重做）。若實務上此情形常見，可改為開啟修補／覆核時以主席位＋覆核席估計之和為每輪門檻（待使用者視觀察裁示）。`dist/`、`docs/` 為發布流程產製物，本次未重建（`require(dist)` 之具名匯出待發布流程重建後與主入口對齊）。
- **產出鏈之已知限制與待裁示（SUM-15，2026-11-08）**：①修補與覆核之成交條目不入 `produced`（新建之 `provider` 為主呼叫之成交條目；修補回覆採用之欄位可能出自另一成交條目，單一 `produced` 無處容納；若須記，規格需定「摘要之多步形狀」）；②（已裁定，2026-11-08）stage 登記 `ingest`（人工匯入）與 `retag`（重標之 AI 重判）；機械改名維持 `standards-fix`；預篩、修補、覆核非筆記寫入點、規格不列；③使用者之編修經同步入口照實回記錄而本套件未改寫者不記產出鏈（已裁定採納）；④`ops/noteRestoreGate` 只回傳修正後之 md 與 recordPatch、由呼叫端落地，其回傳不含產出鏈（已裁定不動）；⑤自訂 `domain`（含自訂提示詞）之 `promptFp` 仍為內建角色＋現行詞彙之指紋（已裁定採納）；dist（UMD）下內建題組不隨包、`promptFp` 省略（抓取套件之限制）；⑥選件介面為 `notesByProvenance(deps, cond)`（`deps.stores.notes`；null 條件選該欄為 null 者、`history:true` 回符合之最近一筆、條件不合即拋；已裁定採納並寫入規格 §6）。
- **扣保留之 AI 呼叫（SUM-14，2026-11-11）之餘項（設計未列，未動）**：①README §16「不做 AI 狀態落檔：…冷卻…皆在行程內」於抓取套件 1.0.18（連敗改由遞補層持久計數）後是否仍成立，屬抓取套件之語意，待其文件確認後再改；②`dist/`、`docs/` 為發布流程產製物，本次未重建（`require(dist)` 之具名匯出待重建後與主入口對齊）。
- **GEN-19／22 之守門缺口**：橋接 `test/tools/captureForTest.mjs` 之死轉出、與抓取套件 `test/tools` 同名之共用件手寫副本，本套件尚無自動守門案（規則帳本以人工盤點指令代之）；`test/tools/captureForTest.mjs` 檔頭註解已不再提及本 repo 無之 `unit-core-copies`（2026-11-02）。
- **測試中的領域字樣（餘項）**：各測試檔之樣本已改為中立字樣（2026-12-31，20 檔）。以抓取套件之 `domainTermsIn` 逐檔掃仍命中者皆為刻意保留：`-domain`、`-package`、`-bench`、`-registry` 為領域中立守門之自檢；`-assembly` 2 處為程式錯誤訊息之用語（主鍵策略）。`test/tools/quantRule.mjs` 已改中立詞（2027-01-02；與 `neutralRule.mjs` 同一份），提煉套件之測試斷言其舊字樣者須另改。
- **同一行程只有一組概念折疊**：建立第二個實例即換掉第一個之概念改名（模組級單例，README §16）；同一行程須並存兩份不同之概念改名者目前做不到。
- **數字紮根之已知限制（STD-02）**：材料同時有「30 家」與「12%」者，「30%」仍判有依據（字樣不要求相鄰）；以中文數字寫出之數字不受檢。
- **摘要每輪列出一次筆記集合之已知限制（SUM-24，2027-01-02）**：他處於同一輪內為某文件新增筆記而尚未回鏈、或把既有筆記改屬該文件者，該輪摘要到該文件時會另建一篇（下一輪才認得）；要認得須每篇查一次全部筆記。
- **判定小組之編號形狀不入呼叫檢核（STD-16，2027-01-02）**：忠實性覆核之呼叫檢核只看有無 `checks` 陣列；某席之編號固定為字串者整席缺票，不遞補他家。
- **自備之摘要子階段**：`detail` 只給 `processed` 而缺其餘計數者，摘要句之其餘各數仍印 `undefined`（完全不給者已改用通用摘要）。
- **素材問題樣式之第 3 式（`MATERIAL_PROBLEM_PATTERNS_DEFAULT`）沒有樣本**，測試只涵蓋其餘各式。

## 瀏覽器之啟動改經 w-playwright(2026-11-13)

- 本套件打包 w-knowledge-capture 之原始碼,其抓取階梯經 w-fetch-web 啟動 Chromium;w-fetch-web 1.0.44 起一律經自有套件 `w-playwright`(合併 `--disable-features` 以免 Chromium 每次啟動以錯誤密碼登入 Windows、10 次即鎖帳號).
- 改動:`toolg/gDistRollup.mjs` 之 globals／external 由 `'playwright'` 改 `'w-playwright'`(各 1 處);`dependencies` 不另宣告 `w-playwright`(依本套件帳本之依賴對帳:`src/` 未直接匯入者不列;經 w-knowledge-capture 之依賴取得,同原 playwright 之作法);w-knowledge-capture 隨發布升至最新.

## 需使用者決定者

- 見上〈已知缺口與待辦〉「同一行程只有一組概念折疊」（要不要改為每個實例各一）。
- 見上〈已知缺口與待辦〉「字數類取值之餘項」（抓取套件 `pint` 之上限）。
