# 回饋（w-knowledge-summarize）

> 任務中發現之自有套件、全域技能、全域設定之調整與抽提提案；只增不改，處置結果另記一列。欄位：日期｜類別｜對象｜內容｜依據。

| 日期 | 類別 | 對象 | 內容 | 依據 |
|---|---|---|---|---|
| 2026-11-11 | 自有套件 | w-knowledge-capture | `reservedAiCallOf` 以 `callOpt.spec` 取席位 `minAttemptMs` 算續派門檻，並把 `spec` 原樣轉交 `call`；下游若有「覆寫之 callAI 不收 spec」之契約（本套件之預篩、摘要、重標主呼叫），須在第一參數內自行剝除。建議包裝另收 `opt.seat`（或 `stepSeat`）供算門檻而不必經 callOpt 轉交，三個下游可少一段剝除碼 | `src/stages/triageStage.mjs`、`src/stages/noteStage.mjs`、`src/stages/retagStage.mjs` 之 `reservedAiCallOf` 第一參數；抓取套件 `src/core/ai/reservedCall.mjs:116,120-124` |
| 2026-11-11 | 自有套件 | w-knowledge-capture | 本套件之 `reserveFnOf` 與抓取套件之 `stageReserveFnOf` 語意相同（同包 `reserveMsOf`）；若抓取套件視 `stageReserveFnOf` 為對下游之公開件，本套件可刪 `reserveFnOf` 改用之（須裁示，設計未列） | `src/core/stages/stageReserve.mjs:reserveFnOf`；抓取套件 `src/core/util/stageReserve.mjs:44-47` |
| 2026-12-04 | 自有套件 | w-knowledge-capture | 存量處置套用之「處置時刻取得並驗」各下游各寫一段（驗 `opt.at`、`stockAtOf`、驗時鐘值、先算期限以防超出年份範圍之半途寫入）；建議抓取套件提供共用件（如帶時差之 `stockAtOf` 嚴格版，回 `{ at, deadline }`），且文件載明 `stockAtOf` 於時鐘回空值時靜默退回現在（與建構期對自訂時鐘之必驗不同） | 本套件 `src/standards/stockFix.mjs` 之 `applyNoteStockFix` 入口段；抓取套件 `src/core/stores/stockLedger.mjs:62-64` |
| 2026-12-07 | 自有套件 | w-knowledge-summarize | `g.mjs`(README 之 Installation 範例為其全文)兩處與現行程式不符:①`netGuard: null` 之註解寫「預設會探測 AI 供應商之端點」,實際探測的是抓取套件之預設端點(bing、openalex、arxiv)或 `capture.network.probeUrls`;②示範文件之 `textFrom: 'full'` 不在抓取套件所產之值域(`article`／`feed`／`abstract`／`adapter:<id>`)。建議下次改 `g.mjs` 時一併改正並同步 README | `g.mjs:89`;`src/summarizeRuntime.mjs:173`;抓取套件 `src/core/util/netGuard.mjs:171-183`、`src/core/util/records.mjs:147-160` |
| 2026-12-26 | 自有套件 | w-knowledge-capture | 設定型別 `pint`／`p0int` 以 `Number.isInteger` 判定：收逾 4294967295 之整數，不收數字字串；與各入口之 `rd.strictInt`（上限 4294967295、收十進位數字字串）不一致。同一上限寫在設定檔給 `'5'` 即拋，直接給子階段則收。建議改以 `iseint` 之 count 判定並一併決定是否收數字字串 | 抓取套件 `SETTING_TYPES`；本套件 `src/core/strictOpts.mjs` |
| 2026-12-26 | 自有套件 | w-knowledge-summarize | 預篩第二席確認之提示詞未等待：`callSeat(confirmSeats.first, domain.buildPrompt(batch), …)` 沒有 `await`，自訂 domain 之 `buildPrompt` 為 async 時，送出者為 Promise 而非提示詞（內建 domain 為同步，不受影響；主預篩有 `await`） | `src/stages/triageStage.mjs` 之第二席確認段 |
| 2026-12-26 | 自有套件 | w-knowledge-summarize | 選項之鍵名打錯（如 `{ limt: 1 }`）仍被忽略而處置全部；`getOptReader` 之讀取器可拒收不認得之鍵。各入口之 `opt` 常由上層整包轉交，加檢查前須先逐一盤點實際傳入之鍵 | `src/core/strictOpts.mjs`；wsemi `getOptReader` |
| 2026-12-26 | 處置結果 | w-knowledge-summarize | 上列「預篩第二席確認之提示詞未等待」：完成。第二席、第三席皆補等待，另於欄位定向修補與判定小組三處找到同類並一併修正 | GEN-27；`test/unit-summarize-async-domain.test.mjs` |
| 2026-12-26 | 處置結果 | w-knowledge-summarize | 上列「選項之鍵名打錯仍被忽略」：完成。存量處置四入口、`auditSummarizeStandards`、`syncNotes` 含不認得之鍵即拋；已盤點下游傳入之鍵，無會被擋者 | GEN-26 ⑥；`test/unit-summarize-strict-range.test.mjs` |
| 2026-12-26 | 處置結果 | w-knowledge-capture | 上列「`pint` 不收數字字串」：裁定維持（設定檔只收數值、選項收數字字串），README 已載明差異；`pint` 收逾 4294967295 之整數一節仍待抓取套件處理 | README §11 |
| 2026-12-26 | 自有套件 | w-knowledge-capture、w-knowledge-relate | 同類函數以空陣列為「全部」並有測試釘住，與本套件改後之「一項都不選」不一致：抓取套件之 `planCs10Fix`、`planCs12Fix` 之 `ids: []`，關聯套件之 `auditRelateStandards` 之 `only: []`。同時使用者易混淆，建議同改 | 抓取套件 `test/unit-cs10fix.test.mjs`、`unit-cs12fix.test.mjs`；關聯套件 `test/unit-relate-audit.test.mjs` |
| 2026-12-26 | 自有套件 | w-knowledge-capture | 評分核心 `defineBenchRole` 之 `promptOf` 為同步取用；正式管線准許非同步之提示詞，同一自訂 domain 因此能跑管線而不能評分。建議改為等待 | 抓取套件 `benchKit` 之 `promptOf` 取用處 |
| 2026-12-26 | 自有套件 | w-knowledge-capture | 存量處置帳之「中斷後重跑」所需之件於本套件自寫：標記檔（`stores/openRun`）、同一時刻之序號接續、作廢列（以 `appendRollbackRow` 附 `voided`）。其他工作之存量處置有同樣之缺口（帳列已記而資料未寫、通知未交付），建議移入抓取套件之帳協定共用；寫列器之 `seq` 每次自 0 起，同一時刻再次套用會重號，建議由寫列器接續 | 本套件 `src/stores/openRun.mjs`、`src/standards/stockFix.mjs` 之 `nextSeqOf`、`resumeNoteRow` |
| 2026-12-26 | 自有套件 | w-knowledge-capture | 注入工具（逐一使第 k 個磁碟或集合動作拋錯或中止）可驗任何會寫多處之作業，與筆記無關；建議移入抓取套件之 `test/tools/` 供各下游共用 | 本套件 `test/tools/faultKit.mjs` |
| 2026-12-26 | 自有套件 | w-knowledge-summarize | 使用者已改而尚未同步之筆記，存量處置之套用與回退會以改後之 md 重算同步雜湊，該次編修之後不再被同步視為內容變更（下游不重判）。續作時已避免，一般套用仍如此。建議套用前先查雜湊，不同者先同步或列明 | `src/standards/stockFix.mjs` 之 `applyNoteStockFix`、`rollbackNoteRow` |
| 2026-12-26 | 自有套件 | w-knowledge-summarize | 人工匯入中斷於寫 md 與入庫之間者，重跑時因同名檔已存在而略過，該筆記不會入庫，須由使用者刪檔後重匯。建議比照摘要落地：沒有記錄指向者改名保留後重寫 | `src/ops/ingestNotes.mjs` |
| 2026-12-26 | 自有套件 | w-knowledge-summarize | 主入口之 `NOTE_ARRAY_FIELDS`、`NOTE_PRODUCED_FIELDS` 於改為一次寫入後，`src/` 內已無取用；是否移除須先查下游 | `src/stores/notePatch.mjs` |
| 2026-12-26 | 自有套件 | 下游（讀筆記 md 並寫回者） | 自行寫回筆記 md 前，建議先以本套件之 `mdFrontProblemOf` 查屬性區塊；檔首 BOM 已由 `readMd` 去除，讀不到屬性區塊之保護仍須各自加上 | `src/core/md/md.mjs` |
| 2026-12-31 | 處置結果 | w-knowledge-summarize | #19 承接 2026-12-26「使用者已改而尚未同步之筆記，存量處置會重算同步雜湊」：完成。套用與回退照改 md 與記錄之非同步欄位，但不寫同步欄位，該次編修仍由下一次同步報為內容變更 | STD-22 ④；`test/unit-summarize-stockfix.test.mjs` |
| 2026-12-31 | 處置結果 | w-knowledge-summarize | #20 承接 2026-12-26「人工匯入中斷於寫 md 與入庫之間」：完成。同名檔沒有記錄指向者改名保留後重寫並入庫 | SUM-23；`test/unit-summarize-ops.test.mjs` |
| 2026-12-31 | 處置結果 | w-knowledge-summarize | #21 承接 2026-12-26「`NOTE_ARRAY_FIELDS`、`NOTE_PRODUCED_FIELDS` 已無取用」：完成。兩常數已移除，README〈Breaking changes〉已載 | `src/stores/notePatch.mjs` |
| 2026-12-31 | 處置結果 | w-knowledge-capture | #22 承接 2026-11-11「`reservedAiCallOf` 另收席位」、2026-12-26「中斷後重跑所需之件」與「注入工具」：抓取套件 1.0.111 皆已提供（`seat`、`onSend`；`openRunOf`、`rowKeyOf`、寫列器接續序號；`test/tools/faultKit`），本套件已改接並刪自有之一份 | `src/core/capturePackage.mjs`；`src/stores/openRun.mjs`；`test/tools/captureForTest.mjs` |
| 2026-12-31 | 自有套件 | w-knowledge-relate | #23 `openRunOf`、`rowKeyOf` 以子路徑取自本套件，該檔現只轉出抓取套件之同名函數；`nextSeqOf` 仍為自寫，而抓取套件之寫列器已自行接續同一時刻之序號。建議改自抓取套件取用，之後本套件之轉出檔即可移除 | 關聯套件 `src/core/summarizePackage.mjs`、`src/standards/stockFix.mjs` 之 `nextSeqOf`；抓取套件 `src/core/stores/stockLedger.mjs` 檔頭 |
| 2026-12-31 | 自有套件 | w-knowledge-capture | #24 `byRetryTierFifo` 沒有末位鍵：試滿次數、來源層級、收錄時刻皆同者，次序隨集合之列出順序而變，取前 N 篇之結果因此不定。本套件於外層加 `id` 為末位鍵（`poolOrderOf`），補全文段仍有此情形；建議移入該函數 | 抓取套件 `src/core/stores/docPolicy.mjs` 之 `byRetryTierFifo`、`src/stages/detailFetchStage.mjs`；本套件 `src/stores/docStatus.mjs` |
| 2026-12-31 | 自有套件 | w-knowledge-extract | #25 本套件測試之領域字樣已改中立詞，唯 `test/tools/quantRule.mjs` 未改：下游測試以子路徑取用並斷言其字樣，須與下游同一輪改 | `test/tools/quantRule.mjs`；提煉套件 `test/tools/summarizeForTest.mjs` |
| 2027-01-02 | 處置結果 | w-knowledge-summarize | #26 承接 2026-11-11「`reserveFnOf` 與抓取套件之 `stageReserveFnOf` 語意相同」：完成。三段改取抓取套件之同一份，`reserveFnOf` 與其檔已刪，README〈Breaking changes〉已載 | SUM-14；`test/unit-summarize-reserve-gate.test.mjs` |
| 2027-01-02 | 處置結果 | w-knowledge-capture | #27 承接 2026-12-04「處置時刻取得並驗，各下游各寫一段」：抓取套件 1.0.112 之 `stockAtOf` 已驗 `opt.at` 與時鐘值，本套件之套用、預演、回退改取同一份並刪自寫之檢核 | `src/standards/stockFix.mjs`；`test/unit-summarize-stockfix.test.mjs` |
| 2027-01-02 | 處置結果 | w-knowledge-capture | #28 承接 #24「`byRetryTierFifo` 沒有末位鍵」：抓取套件已以 id 為末位鍵，本套件外層所加者已刪 | `src/stores/docStatus.mjs`；`test/unit-summarize-time-order.test.mjs` |
| 2027-01-02 | 處置結果 | w-knowledge-extract | #29 承接 #25「`test/tools/quantRule.mjs` 未改」：本套件一側完成（改中立詞，與 `neutralRule.mjs` 同一份）；提煉套件之測試斷言舊字樣者須於其改版時同改 | `test/tools/quantRule.mjs` |
| 2027-01-02 | 自有套件 | w-knowledge-relate、w-knowledge-extract | #30 判定小組一席回覆之讀法已為公開之一份（`votesByIndexOf`、`verdictFieldsOf`、`VERDICT_MIN_REASON`）；建議關聯之 `seatVotesOf`、提煉之 `votesByIndexOf` 改取本套件者並刪自寫。提煉之理由另經其進料清洗者，於 `voteOf` 內自行再套 | `src/core/standards/panelVotes.mjs`；README §9 |
| 2027-01-02 | 處置結果 | w-knowledge-relate、w-knowledge-extract | #31 承接 #30:採納。提煉套件於下一輪改取本套件之讀法;關聯套件之 `seatVotesOf` 於其下一輪改取 | 主控裁定 |
| 2027-01-02 | 處置結果 | w-knowledge-summarize | #32 SUM-24 之已知限制(他處於同一輪內新增筆記而尚未回鏈者另建一篇)接受:本段以外只有 `ingestNotes` 新增筆記,且寫入後立即回鏈 | 主控裁定;`src/ops/ingestNotes.mjs` |
