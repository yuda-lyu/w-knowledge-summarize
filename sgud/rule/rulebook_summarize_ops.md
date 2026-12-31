# 規則帳本:摘要之重標、內容同步與中斷後重跑

本檔由 `rulebook_summarize.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

以下各條原在 〈§4 summarize〉 之下.

- **SUM-11 分類法版本與重標(摘要要點 4、5;`stores/taxonomy.mjs`、`stages/retagStage.mjs`)**:分類法＝categories／claimTypes／evidenceLevels／fallbackCategory＋變更宣告(`categoryRenames`〔可鏈、不得成環;目標不算新增〕、`categoryRetire`、`categoryHints`、`claimTypeRenames`、`evidenceLevelRenames`;`resolveSummarizeVocab` 驗形狀與目標)之排序後雜湊(guide 不計、清單換順序不算;依碼元序 `cmp` 排,各機器同值——2026-12-26 由 `localeCompare` 改之,升版後首輪狀態檔多一筆沿革而無工作)。狀態 `dirs.state/taxonomy.json`(真理檔,原子寫;無法解析即拋、不重建——重標子階段捕捉後 WARN「分類法守門」、本輪不重標)。摘要物件第三段子階段 `retag`:每輪同步——首次只記錄(不重判既有筆記);版本變動 → 工作:改名=機械、新增類別=AI 重判(落點類別〔`fallbackCategory`〕＋categoryHints 相符者;categoryRaw 恰為該類別者機械改,零 AI)、退役=AI 重判該類、未宣告之移除=守門 WARN「分類法守門」每輪至宣告或恢復(資料不動);連續改版依現行分類法重新定界(循改名鏈、轉退役、作廢)。處理於扣除保留時間(`opt.reserveMs` 或每輪依賴 `deps.reserveMs`,由組裝者注入;本段不讀他工作之設定)後剩餘 ≥ 5 分時:機械每輪 `summarize.retag.mechanicalPerRun`(500)、AI 每輪 `summarize.retag.perRun`(60)／每批 `summarize.retag.notesPerCall`(20),席位 `summarize.retag.ai`(seatOrNull,未給沿用摘要);落地先 record(＋`tagChangedAt`)回驗、後 md(frontmatter;內容類型／證據等級另改品質章行),md 失敗記 mdStale 下輪依 record 現值修補;重判 2 次(`RETAG_MAX_FAILS`)未成者略過(WARN,維持原類別;**退役類別之工作略過即留在清單外 → 登錄待判 SS9(使用者;`stores/noteHolds.putRetagHold`),每輪開頭已不在或已回清單者結案、使用者以 `requestRetry`(抓取套件)要求重試 → 重排該退役類別之重判(`taxonomy.queueRejudge`,維運 `requeueCategory` 同一函數)**——此前只 WARN、工作即完成而無處可追;`unit-summarize-retag` 退役待判案)。概念標籤**不寫回**(讀取時折疊)。
  - 盤點:`git grep -nE "syncTaxonomy|jobScope|RENAME_FIELDS" -- src`。判準:命中 6 檔——`stores/taxonomy.mjs`(定義)、`stages/retagStage.mjs`、`ops/taxonomyOps.mjs`、`ops/noteRestoreGate.mjs`、`ops/noteStockFix.mjs`、`standards/registry.mjs`(執行處字串清單)。
  - 維運:`ops/taxonomyOps` 之 `taxonomyStatus(deps, { nowIso })`(唯讀預覽:版本、將排入之工作與守門、待處理篇數、預估 AI 呼叫)、`requeueCategory(deps, 類別, { nowIso })`(排入重判;寫入者由呼叫端取整輪執行鎖)、`categoryProposals(stores, { top, samples })`／`proposalsOf`(類別提案彙整);維運只排工作、不呼叫 AI。
  - 測試:`test/unit-summarize-retag.test.mjs`(機械、AI 新增／退役、md 修補、時間守門、保留時間、待判 SS9、維運 ops/taxonomyOps;以舊雜湊之狀態檔升版:沿革多一筆、AI 0、重標 0、md 不變)、`unit-summarize-stores.test.mjs`〔分類法(stores/taxonomy):版本、差異、連續改版、狀態檔、jobScope、retagTargetOf〕、`unit-vocab.test.mjs`(宣告驗證:改名表、categoryRetire)。
  - **可採類別(`taxonomy.retagTargetOf`)**:新增類別 Y 之工作,非落點筆記(原類別在清單且非落點類別)只在「原類別／Y」間判——回覆平移至另一既有類別者不採、維持原類別(計數 aiLateral;日誌「平移不採 N」);落點類別者、原類別不在清單者、退役與維運 requeue 為清單內任一。理由:新增 Y 不改變兩既有類別之相對適合度;只因含關鍵詞被重判者若被平移,同型而不含關鍵詞者卻不動＝同一語意兩種處置;全面重判走 requeue。提示詞同步(`domain/retagDomain`:落點者依清單擇一、其餘只在 Y 與原類別間擇一);段與評分角色共用同一判定。盤點 `git grep -nE "retagTargetOf\(" -- src test` → 定義 `stores/taxonomy.mjs`、使用 `stages/retagStage.mjs`、`bench/summarizeBench.mjs`(重標評分角色)、測試 `test/unit-summarize-stores.test.mjs`(另 `stores/taxonomy.mjs` 之 JSDoc 範例)。
- **SUM-12 重標之讀者**:`tagChangedAt`(筆記記錄欄)為下游(跨套件、跨行程)判「分類已改」之契約欄(`logContract.mjs` 載明);本套件只寫(`stages/retagStage.mjs`、`ops/noteRestoreGate.mjs` 之 recordPatch)、不讀。同一管線內另設 ctx 旗標 `SUMMARIZE_CTX_FLAGS.tagChanged`＝`'notesTagChanged'`(`logContract.mjs`;retag 寫,本輪重標篇數之累計),供同一條管線之下游據以知本輪有重標(如重建帶類別之總覽),跨輪、跨行程無效。**重標不是知識內容變更,不觸發下游重判**(內容變更另由 SUM-13 偵測)。
  - 盤點:`git grep -nP "^(?!\s*(\*|//)).*tagChangedAt" -- src`。判準:非註解命中只有 `stages/retagStage.mjs`(寫入)與 `ops/noteRestoreGate.mjs`(recordPatch),本套件無讀取處。
  - 測試:`test/unit-summarize-retag.test.mjs`(ctx 旗標 notesTagChanged、record 之 tagChangedAt)、`unit-summarize-sync.test.mjs`〔不誤觸發:… 只改分類欄位(重標所寫)〕(分類欄位改動不觸發同步之案)。
- **SUM-13 筆記內容變更之偵測與同步(`stores/noteSync`、`ops/syncNotes`、子階段 sync〔`stages/syncStage`〕)**:由 md 讀回下游判定所讀之欄位——frontmatter `title`、`concepts`(原字串、保序、去空白去重;不過 normalizeConcept)、「一句話重點」章(值內空白壓成單一空白)——算同步雜湊 `syncHash`;無雜湊者以 md 現況回填(首見不視為變更;不在建立時寫,寫入前與讀回值之正準形不同);有者只讀 mtime ≥ 上次掃描開始時刻−2 秒者,雜湊不同即把 title／concepts／summary(≤300)同步回記錄、寫 `knowledgeChangedAt`(偵測時刻)並回驗、INFO 標明哪些欄改了;水位 `state/note-sync.json`(壞檔告警並全量讀;檔案存在而暫時讀不到者、寫回前發現已被改動者之 id 記於 `retryIds`,下次不看 mtime 必讀)。md 讀不到者計數＋WARN「…篇筆記之 md 讀不到…不自動視為刪除」(必看);md 讀得到而屬性區塊讀不到者見 SUM-21。內容欄位以 md 為準、分類欄位以記錄為準(重標依記錄改 md)——刻意分開。只改正文其他章(核心知識等)不觸發(下游判定不讀;讀 md 原文之下游另行處理其變更)。使用者手改 md 後要立即同步:呼叫 `syncNotes(deps, { all, ids })`(寫入者由呼叫端取執行鎖)。
  - 為何:下游判定只讀記錄之 title／concepts／summary,而記錄之 summary 只存在記錄;只偵測 md 不同步,重判看到的仍是舊內容。
  - **同步入口過筆記標準(2026-10-05 起;STD-05)**:雜湊不同者同步回記錄前:確定性修正(`noteFixOf`,寫回 md、stdFixes「同步 SSx：…」)→ checkNote(有原文含 SS4;無原文不檢 SS4,同人工匯入)→ 仍不合格／未能判定登錄筆記待判(user;不擋同步——使用者之編修為真理);已有未結者 md 再被讀到而雜湊不變 → 只重驗。須詞彙表(`deps.vocab`,或 `deps.domains.summarize.vocab`;給了須為本套件解析後之詞彙表,否則拋;未給 WARN 一次、清單與 SS11 不判)。計 stdFixed／stdHeld／stdResolved(摘要句「｜同步標準修正 N 篇、待判 M 項」)。
  - 測試:`test/unit-summarize-sync.test.mjs`(describe〔內容變更之偵測(同步雜湊、水位、md 讀不到)〕:往返穩定含 \r／U+2028、CRLF／分類欄位／其他章／別名皆不觸發、改標題／概念換位／改重點即同步、水位、md 讀不到;describe〔同步入口同受筆記標準(ops/syncNotes)〕:Y1～Y11 同步過標準)、`test/unit-summarize-stores.test.mjs`〔內容同步(stores/noteSync)〕。
- **SUM-23 同步、存量處置之套用與回退、重標:任一步失敗或行程中止後,再執行一次即完成**(2026-12-26 裁定):重跑後之 md、記錄、處置帳之有效列、待判、狀態檔與「一次做完」相同(時刻、序號、輪次除外);未交付之通知於完成之那一次列出(至少一次,可能重複);使用者於兩次之間所改之檔不被覆寫。
  - 寫入順序:先落地線索,再寫資料;完成之依據只有一個。

    | 作業 | 順序 | 完成之依據 | 線索 |
    |---|---|---|---|
    | 存量套用 | 標記檔 → 帳列 → md → 回讀 → 記錄;待判:帳列 → 登錄 | 記錄 | 帳列與 `<處置帳>.note-apply.json` |
    | 存量回退 | 標記檔 → md → 記錄(一次)→ 回退列 | 回退列 | 帳列與 `<處置帳>.note-rollback.json` |
    | 筆記同步 | 待續列 → md → 回讀 → 待判 → 記錄;整次完成 → 水位 → 刪待續檔 | 記錄之 `knowledgeChangedAt` | `state/note-sync-open.jsonl` |
    | 重標 | 狀態檔記意向 → 記錄 → 回驗 → md → 存狀態檔 | 記錄之 `tagChangedAt` 與欄值 | `taxonomy.json` 之 `mdStale`(`at`、`to`、`job`)與 `run` |

  - 記錄一律一次寫入(`stores/notePatch.patchNoteRecord`:深合併會殘留者以 `replace` 寫整筆),不得先清空再寫新值:中斷於兩次之間者停在既非舊值亦非新值之狀態。
  - 標記檔、待續檔於第一次寫入前才建、正常結束即刪,沒有寫入之執行不建;壞檔即拋,不得當成沒有未完之執行。帳列已記而 md 未寫者附作廢列(`voided`)。續作時記錄之同步欄位只在使用者未改標題、概念、重點時一併寫,否則留給同步偵測。
  - 新增會寫 md、集合或狀態檔之步驟者:先定出中斷於該步前後時重跑讀到什麼,再於 `test/tools/faultScenes.mjs` 之情境涵蓋之。
  - 刻意不套:摘要落地(中斷於寫 md 與入庫之間者重摘,前次之檔依 SUM-22 ②保留)。人工匯入同此(2026-12-31):中斷於寫 md 與入庫之間者,重跑即入庫,前次之檔改名保留。
  - 盤點:`git grep --untracked -nE "openRunOf\(|appendJsonlRow\(|patchNoteRecord\(" -- src` → JSDoc 範例以外,`openRunOf`(抓取套件之件,`stores/openRun` 只轉出供下游)為 `stockFix` 2;`appendJsonlRow` 為 `syncNotes` 1;`patchNoteRecord` 為 `syncNotes` 1、`retagStage` 1、`stockFix` 3。
  - 測試:`test/unit-summarize-interrupt.test.mjs`、`unit-summarize-interrupt-retag.test.mjs`(以抓取套件之 `test/tools/faultKit.mjs` 逐一使第 k 個磁碟或集合動作拋錯、或行程於該處中止,再執行一次;每格另驗兩次之間使用者改檔)、`unit-summarize-stockfix`〔重跑、同一時刻、套用當下之現值〕、`unit-summarize-stores`〔notePatch〕。
