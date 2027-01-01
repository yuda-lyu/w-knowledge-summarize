# 規則帳本（w-knowledge-summarize）

> **藍圖**：以規則為單位記程式碼須長成什麼樣。本檔為索引與本套件之鐵則；條目分檔如下表。與現況比對看 `../state/state.md`。
> 規則 ID 沿用最初編號（GEN／SUM／STD）；缺號者見〈已移出〉；新規則在本檔新增節並編號。
> **路徑基準**：原始碼在 `src/`，分檔所列檔案路徑（`core/…`、`stages/…` 等）除已標 `src/` 或 `test/` 者外皆相對 `src/`；盤點指令在套件根重跑（`git grep` 只搜追蹤檔）。
> **用語**：「使用端」＝使用本套件之專案；「抓取套件」＝npm `w-knowledge-capture`；「下游」＝讀本套件產物之後續工作。

## 分檔

| 檔 | 內容 |
|---|---|
| `rulebook_general.md` | GEN-01 英文名唯一、02 領域中立、03 設定分段與驗證、04 只放新格式、06 模組邊界、07 hook 錨點全集、09 測試以檔案位置定根、15 評比總表在套件根、16 評分命令列與角色小件各一份 |
| `rulebook_upstream.md` | GEN-10 抓取之知識取自抓取套件、11 只依賴抓取套件且領域中立、24 抓取依賴為 npm 套件 |
| `rulebook_general_params.md` | GEN-18 自有套件匯入指定詞（含測試件發布面、模組私有標記之單例）、19 共用件之歸屬、25 傳給 wsemi 計算類函數之字數值先判定再取值、26 決定範圍、停止條件與寫入目標之選項給了而無效即拋（含空陣列之意義、不認得之鍵）、27 domain 之組提示詞成員可回傳 Promise、28 啟動期以生效值檢核（詞彙只有一份；功能與容量計入 `stageOpts`） |
| `rulebook_shared.md` | GEN-20 泛用開源套件與語言設定、21 跨套件收斂之共用件、22 測試件之共用與守門 |
| `rulebook_summarize.md` | SUM-01～10、14、24 摘要每輪只列出一次筆記集合、25 時刻之先後以所指之時刻比較（預篩、一次呼叫兩件事、失敗分帳與重開、驗證與落地同一規則、既有筆記不覆寫、筆記記錄欄位契約、prompt 逐字保真、素材問題回報抓取、長文打包與截斷、類別落點、預篩與摘要扣保留給後段之時間 SUM-14） |
| `rulebook_summarize_ops.md` | SUM-11 分類法版本與重標、12 重標之讀者（`tagChangedAt`）、13 筆記內容變更之偵測與同步、23 同步、存量處置與重標任一步中止後再執行一次即完成 |
| `rulebook_summarize_note.md` | SUM-15 筆記之產出鏈（`produced`）與依之選件、16 筆記 md 表格之儲存格、17 寫入 md 之值先壓單行、18 切章與讀清單只經 `core/md/sections`、19 入庫文字之截斷、20 日誌一筆一列、21 屬性區塊讀不到之筆記 md 不寫回與改寫時未改之列逐字保留、22 改寫前核對全文與新建不覆寫 |
| `rulebook_standards.md` | STD-00、01、02、03、04、05、07（標準框架、正體、數字紮根、文件原文之取用、標準表、納入閘、待判登錄） |
| `rulebook_standards_panel.md` | STD-10 判定小組與題組、13 預篩攔下之第二席確認 SS5、14 評分逐案化、16 忠實性覆核 SS14 與一席回覆之讀法（`votesByIndexOf`）、17 預篩與摘要相關性題組、28 判定小組之單頁執行器（`runPanelPage`） |
| `rulebook_standards_stock.md` | STD-22 存量處置工具、25 存量處置之回退＝撤銷、26 持久檔語意、29 已不再違反之存量待判結案 |

## 已移出

規則 ID 不重新編號；下列缺號之條目不屬本套件之程式碼要求，原文由原出處保有。

| ID | 原標題 | 去處 |
|---|---|---|
| GEN-05 | 執行端只有一個組裝點 | 已移出（宿主專屬：使用端之組裝入口） |
| GEN-08 | 階段要求 | 已移出（宿主專屬：宿主專案之開發階段要求） |
| GEN-12 | 使用端之摘要一律取自本套件、不自行實作 | 已移出（宿主專屬）；套件側之取用契約已濃縮進 `../proc/process.md`〈使用端須知〉 |
| GEN-13 | 下游之獨立套件只依賴其上游套件 | 已移出（宿主與下游專屬） |
| GEN-14 | 使用端之下游工作一律取自下游之獨立套件、不自行實作 | 已移出（宿主與下游專屬） |
| GEN-17 | 宿主解體後之結構：執行殼與各套件各自獨立 | 已移出（宿主專屬：宿主專案之目錄結構） |
| STD-24 | 盤點表 B 之逐項歸類 | 已移出（宿主專屬：依附宿主之審計與巡檢） |
| STD-27 | 覆核類判定之核對件一份 | 已移出（下游專屬：全屬下游套件之站點） |

## 本套件之鐵則

1. **邊界**（GEN-06／11／18）：只 import 自己、`package.json` 所列套件與抓取套件；抓取只經 `src/core/capturePackage.mjs`（名單明列、每一名須有非測試取用；測試另經 `test/tools/captureForTest.mjs`）；core 與抓取之 core 無同相對路徑之檔。import 規範：`lodash-es` 取單函數路徑、wsemi 取 `wsemi/src/<函數>.mjs`、其他自有套件走其 `src/` 深層路徑、node 內建模組在 `src/` 無前綴（與 `toolg/gDistRollup.mjs` 之 external 清單一致）。守門：`test/unit-summarize-package.test.mjs` ①②。
2. **領域中立**（GEN-02）：原始碼、README、bench 不含領域詞、不提他工作之名（只稱「下游」）。守門：`unit-summarize-package` ②④。
3. **四子階段**（triage → summarize → retag → sync）與其狀態轉移：讀 `raw`，轉 `noted`／`skip`／`summarize-failed`；素材壞了而可換法重抓者退回抓取（狀態回 `new`，由抓取之 `refetchRequestOf` 決定欄位）。
4. **摘要納入閘**（STD-05）：正規化、硬性欄位、數字紮根（`core/standards/numbers`，STD-02 單一實作）→ 組 md → 落地前再驗筆記標準；不合格者不落地；可確定性修正者修正、修不了者登錄待判。
5. **分類法變更只改詞彙表**（SUM-10～12）：新增／改名／退役由 `categories`、`categoryRenames`、`categoryRetire` 宣告；移除而不宣告去向 → 每輪 WARN「分類法守門」、資料不動；`state/taxonomy.json` 為真理檔。
6. **內容同步**（sync，無 AI）：只讀 mtime 新於上次掃描者；同步入口過筆記標準；寫 `knowledgeChangedAt` 供下游重判。
7. **判定小組之家在本套件**（STD-10／28）：設定面 `core/standards/panelConfig.mjs`、未成立原因字樣表 `panel.mjs PANEL_WHY_LABELS`、單頁執行器 `runPanelPage`（opt-in 擴充：`secondOf`、`ballotOf`、`decideOf`、`thirdStop`）；下游經埠取用。
8. **存量處置**（STD-22／25／29）：預演 `opt.stds`；帳列記實際修改之單位（各內容章、H1、frontmatter 鍵）之 before／after，回退逐單位、現值≠after 報衝突；有 skipped 之標準（SS3 概念轉正體會改分群鍵者；SS3、SS4 讀不到來源章或投影章、或來源章被一級標題切斷者）列修不了；讀帳壞行即拒。
9. **發布面**：`main` 指 `dist/w-knowledge-summarize.umd.js`、**不設 `exports` 與 `files`**（下游以 `…/src/…`、`…/test/tools/…` 深層路徑取用）；**不提供 `.npmignore`**（使用者 2026-11-01 裁示：npm 包＝git 版控內容，依 `.gitignore`；本套件無外部執行檔、`test/`〔約 1.2MB〕與 `docs/`〔約 4.1MB〕皆 <10MB）——`sgud/`、`test/`（含 `test/tools/`、`golden/`）、`docs/` 皆隨包，`CLAUDE*.md`、`tmp`、`test/_tmp` 由 `.gitignore` 排除、不入包（以 `npm pack --dry-run` 清單驗：含 `sgud/` 與 `test/tools/`、不含 `CLAUDE*.md`）。範例 `g.mjs` 離線可執行、輸出與檔末 `// =>` 相符、README 之 Example 含其全文。守門：`unit-summarize-package` ②〈發布面〉（無 `.npmignore`、`.gitignore` 規則）與〈打包清單〉（`npm pack --dry-run`）。
10. **編譯清單與 JSDoc**：`toolg/gDistRollup.mjs` 之 external／globals 自 `src/WKnowledgeSummarize.mjs` 之 import 圖（含經抓取套件再引用之自有套件原始碼）盤點，`opencc-js/dict/*` 須打包；`src/` 每個匯出函數皆有說明、`@param`、`@returns`、`@example`（範例之 `// =>` 為實跑輸出）。盤點指令見下表。
11. **傳給 wsemi 計算類函數之值先判定、再取值**（GEN-25，2026-11-02）：字數類 opt（`summarizeCharsPerDoc`、`triageCharsPerDoc`、`longDocChars`）與逐篇 `budgets[i]` 以 `iseint(v, { use: 'count', min: 1 })` 判定、再 `Number(v)` 取值，非預期（含 `Infinity`、`'0x10'`、包裝物件、逾 4294967295 者）改用預設，不再 `ispint`→`cint`（`cint(Infinity)` 為 `Number.MAX_VALUE`）；對使用端之行為變化僅限非預期值。守門：`unit-summarize-charcount`（含 wsemi 第 3 輪嚴格版 `strTruncate` 替身下不拋錯、站點全集）。
12. **預篩、摘要、重標三段皆扣保留給後段之時間**（SUM-14，2026-11-05）：`opt.reserveMs` 明給者優先、未給取 `ctx.deps.reserveMs`、皆未給為 0（取值經抓取套件之 `stageReserveFnOf`，本套件不讀他工作之設定）；保留 > 0 時各段開工前與每輪開工前判「扣保留後剩餘 ≥ 該席位一次呼叫之估計」（抓取套件之 `captureCallMsOf`），每次呼叫以「剩餘−保留」封頂；時間不足是少做幾輪、不縮容量鍵，文件留池，`detail.deferred`；保留為 0 時行為與現版完全相同。**2026-11-11 起六站（預篩、SS5 兩席、摘要、修補、SS14 三席、重標）每次 AI 呼叫一律經抓取套件之 `reservedAiCallOf`**（逐次進門；遞補鏈內以 min(進門門檻, 席位 `minAttemptMs` ?? 60 秒) 判停；守門閘為抓取套件之 `stageReserveGateOf`；本套件之 `summarizeCallMsOf`、`reserveGateOf` 已刪）；覆寫之 `callAI` 收到之 callOpt 鍵不變；包裝不得包成 async。守門：`unit-summarize-reserve`、`unit-summarize-reserve-gate`、`unit-summarize-reserved-call`、`unit-summarize-retag`〈扣保留之 AI 呼叫〉、`unit-summarize-log-contract`。
13. **筆記之產出鏈**（SUM-15，2026-11-08；規格為跨套件之「知識套件之產出鏈」）：落筆記之站點（摘要新建、人工匯入、分類法重標、同步入口與存量處置之確定性修正）一律經 `stores/noteProduced.noteProducedOf` 組出，記錄加 `produced`／`producedHistory`（上限 50）／`producedHistoryDropped`，md front matter 只加純量鍵 `produced_stamp`／`produced_stage`／`produced_provider`；`provider` 取該次呼叫之 `providerId`（遞補者），成交條目未知者不寫；不呼叫 AI 者 seat／provider 皆 null；寫入記錄經 `patchNoteRecord`（深合併殘留之先清後寫）；依之選件 `ops/notesByProvenance`（純讀）。新增落筆記之站點須經 `noteProducedOf` 並登記於 SUM-15 站點表。守門：`unit-summarize-provenance`、`unit-flow-summarize-provenance`、`unit-summarize-retag`／`-sync`／`-stockfix` 之〈產出鏈〉組。
14. **解讀時刻字串之入口一律須帶時差**（2026-12-04；配合抓取套件 1.0.72，判準取其 `msOfTimeTZ`／`msOfTimeTZParam`，經抓取埠，不自寫）：只收 `YYYY-MM-DDTHH:mm:ss[.sss]` 加 `Z` 或 `±hh:mm`；給了而不合即拋、**先於任何寫入**（套用類入口在讀寫前驗；同一呼叫既結案又登錄者，期限先算）；已存舊值不合者走「無法解析」之處置，不依主機時區解讀。站點全集——**已套**：`standards/stockFix.applyNoteStockFix`（`opt.at`；未給時依抓取套件 `stockAtOf` 取 `deps.clock.iso8()`，回空值者取現在；期限於讀寫前先算）、`readNoteStockLedger` 之 `since`（經 `stockLedgerRowsOf`）、`ops/notesByProvenance`（`since`／`until`、已存之 `at`）、`ops/syncNotes`（`deps.clock.iso8()`；開 holds 時期限於寫入前先算；`stages/syncStage` 經它）、`stores/noteHolds`（`noteHoldDeadlineOf` 經 `holdDeadlineOf`；`putDocHold`／`syncNoteHolds` 起點只讀一次、於寫入前先算期限；`ops/noteRestoreGate` 之 `hold` 經 `syncNoteHolds`）、`stages/noteStage` 之 SS14 待判期限（`noteHoldDeadlineOf`）、`createKnowledgeSummarize` 之自訂時鐘（`resolveClockCfg`）；**刻意不收**（只寫入、不解讀）：`ops/reviveFailed`、`ops/taxonomyOps`、`stores/taxonomy`、`stores/noteBuild`、`ops/ingestNotes`、`stores/materialPolicy` 之 `nowIso`，`stores/noteHolds` 之只結案函數（`resolveDocHolds`、`resolveNoteHolds`、`settleRetagHolds`）之 `nowIso`，`planNoteStockFix`／`rollbackNoteStockFix` 之 `opt.at`，`bench/` 之 `opt.clock`，各段所寫之時刻欄，`stores/noteProduced` 之 `nowIso`（形狀不合改取機器本地現在，不解讀其值）。各子階段之 `deps.clock` 由總組裝建構期驗（直接組段者不另於段入口驗）。新增解讀時刻字串之入口須套本條，並於 `unit-summarize-time-zone` 之探針（`test/tools/timeZoneProbe.mjs`）加一項。守門：`unit-summarize-stockfix`〈時刻參數須帶時差〉、`unit-summarize-holds`、`unit-summarize-sync`、`unit-summarize-provenance`、`unit-summarize-assembly`、`unit-summarize-time-zone`。
15. **建置入口只用具名匯出**(對應 w-package-tools R29:`umd`／`iife`／`cjs`／`amd` 之入口同時有 default 與具名匯出即建置失敗):主入口不得有 `export default`(整組以 `import * as` 取用;以套件名經 UMD 取用者得同一組);`composeNamespaces('WKnowledgeSummarize', NAMESPACES)` 仍須於模組頂層呼叫作載入期重名檢查(回傳值不用),`NAMESPACES` 與 `export *` 為同一組模組。其餘模組之預設匯出為成員清單者(39 個),其鍵恰為該模組之全部具名匯出,增刪具名匯出時同改。守門:`unit-summarize-entry`。
16. **決定範圍、停止條件、批量與寫入目標之選項,給了而無效即拋**（GEN-26，2026-12-26）：一律經 `src/core/strictOpts.mjs`（內部小件，底層為 wsemi `getOptReader` 之嚴格讀取）於任何讀寫與任何 AI 呼叫之前判定；未給（`undefined`、`null`）用預設；設定（含開關與路徑上之各節）與 `opt` 同一判準；空陣列為一項都不選；存量處置、稽核、同步之 `opt` 含不認得之鍵即拋。守門：`unit-summarize-strict-range`。
17. **屬性區塊讀不到之筆記 md 不寫回,也不以其值覆寫記錄**（SUM-21，2026-12-26）：讀取一律經 `readMd`／`parseFrontmatter`（去除檔首 BOM）；寫回 md 或以 md 改記錄之站點，寫之前先以 `mdFrontProblemOf` 查，有問題者略過並列明。改寫既有 md 之全文一律經 `rewriteMdText`，屬性區塊內未改之列與不認得之鍵逐字保留（2026-12-31）。守門：`unit-summarize-md-front`、`unit-summarize-log-contract`。
18. **domain 之組提示詞成員可回傳 Promise,每一處皆須等待**（GEN-27，2026-12-26）。守門：`unit-summarize-async-domain`。
19. **排序不依執行環境之語系**（2026-12-26）：字串比較取抓取套件之 `cmp`（碼元序），非測試檔不得有 `localeCompare`、`Intl.Collator`。守門：`unit-summarize-package`。
20. **改寫筆記 md 前核對全文、新建不覆寫**（SUM-22，2026-12-26）：改寫一律經 `stores/noteFile.replaceNoteFile`，摘要落地與人工匯入一律經 `writeNewNoteFile`；比對與寫入之間不得有等待。守門：`unit-summarize-note-file`。
21. **會寫多處之作業須能中斷後重跑**（SUM-23，2026-12-26）：先落地線索再寫資料，完成之依據只有一個；記錄一次寫入。守門：`unit-summarize-interrupt`、`unit-summarize-interrupt-retag`。
22. **以預設參數收物件之對外函數,該參數為 `null` 者同未給**（2026-12-26 裁定）：預設參數只在 `undefined` 時生效，其後直接取屬性即拋 TypeError。寫法為函數起首 `o = o ?? {}` 或以 `?.` 取用；經 `strictReader` 者本已如此。刻意不套：`notesByProvenance` 之條件（`null` 另有「該欄為 null」之意，整個條件給 `null` 即拋）。守門：`unit-summarize-strict-range` R12。
23. **啟動期之檢核與各處所用之詞彙、設定,皆以生效值為準**（GEN-28，2026-12-31）：詞彙表只有一份（注入之 domain 所帶者優先，`cfg.data.vocab` 內容不同即拋），`info()`、每輪依賴、同步、存量處置與掃描同用；功能所需之席位與 domain 成員、容量警告，以設定加 `cfg.stageOpts` 覆寫後之值判定。守門：`unit-summarize-assembly`、`unit-settings`。
24. **使用者之編修不得因維運作業而消失**（STD-22、SUM-21、SUM-22，2026-12-31）：尚未同步之編修留給同步；屬性區塊未改之列逐字保留；同名而無記錄之檔改名保留。守門：`unit-summarize-stockfix`、`unit-summarize-md-front`、`unit-summarize-ops`。
25. **時刻之先後以所指之時刻比較，不比字面**（SUM-25，2027-01-02）：取抓取套件之 `timeOrderOf`、`byRetryTierFifo`、`msOfTimeTZ`。守門：`unit-summarize-time-order`。
26. **判定小組一席回覆之讀法只一份**（STD-16，2027-01-02）：`core/standards/panelVotes` 之 `votesByIndexOf`、`verdictFieldsOf`，本套件與下游同用；編號只收整數之數字，理由只收字串，同編號矛盾作廢為缺票。守門：`unit-summarize-panel-votes`。

## 盤點指令與判準

| 項 | 指令 | 判準 |
|---|---|---|
| 全套測試 | `npm test`(＝`mocha --parallel "test/*.test.mjs" --timeout 180000`) | 0 失敗；pending 只有真 AI 之案 |
| 結構與守門 | `unit-summarize-package`、`unit-summarize-entry`、`unit-summarize-contract`、`unit-summarize-log-contract`、`unit-summarize-registry` | 皆綠 |
| 提示詞基準 | `node test/tools/genPromptGolden.mjs`（比對模式「與標準檔逐字相同」） | exit 0；0 差 |
| 按需引入 | `git grep -nE "from 'lodash-es'" -- src toolg g.mjs`、`git grep -nE "from 'wsemi'" -- src toolg g.mjs`、`git grep -nE "from 'node:" -- src toolg g.mjs` | 三條皆無輸出 |
| 編譯 | `node toolg/gDistRollup.mjs` 後以 `require` 載入 `dist/w-knowledge-summarize.umd.js`，具名匯出鍵與型別須同主入口（ESM）之具名匯出 | exit 0；載入不拋；鍵集相同 |
| 文件 | `node node_modules/jsdoc/jsdoc.js -c .jsdoc`、`node toolg/gDocsExams.mjs` | 皆 exit 0；JSDoc 覆蓋 100%（匯出函數之說明、`@param`、`@returns`、`@example`） |
| 整輪預算之站點（SUM-14） | `git grep -nE "budgetOf\(\|budget\.(remainingMs\|shouldStop)" -- src`、`git grep -nE "(stageReserveGateOf\|stageReserveFnOf)\(" -- src/stages`、`git grep -nE "ai\.callJson\(\|opt\.callAI\(" -- src/stages/triageStage.mjs src/stages/noteStage.mjs src/stages/retagStage.mjs`、`git grep -nE "summarizeCallMsOf\|\breserveGateOf\|\breserveFnOf" -- src test` | 第一條只見 `createKnowledgeSummarize.mjs` 註解（閘之底層在抓取套件），各段不得直接用整輪預算；第二條見 `triageStage`、`noteStage` 各取值一次、建閘一次，`retagStage` 取值一次（重標之閘用抓取套件之 `reserveOf`）；第三條三段各一處 `ai.callJson`、一處 `opt.callAI`，皆在 `reservedAiCallOf` 之第一參數內（不得有繞過包裝之 AI 呼叫）；第四條只見 `unit-summarize-reserved-call` W7（斷言主入口不含之） |
| wsemi 計算類函數之傳入值 | `git grep -nE "strTruncate\(\|interp1\(\|arrGroupByMaxmin\(\|arrLookupByMaxmin\(" -- src`、`git grep -nE "\bcint\(\|import cint" -- src/domain` | 前者只 `domain/{triage,retag,note,digest}Domain.mjs` 之 9 處（`maxLen` 為字面值或 `iseint` 判定後之變數）、`interp1` 等 0 處；後者 0 命中（GEN-25；`unit-summarize-charcount` ③） |
| 落筆記之站點（SUM-15） | `git grep -nE "writeMd\(\|notes\.(patch\|insertNew)\(\|patchNoteRecord\(" -- src`、`git grep -nE "noteProducedOf\(" -- src` | 前者之站點（`noteStage`、`ingestNotes`、`retagStage`、`syncNotes`、`stockFix`、`notePatch` 本體、`noteBuild`／`noteRestoreGate` 只組或回傳）皆見於 SUM-15 站點表；後者五處各一（`noteStage`、`ingestNotes`、`retagStage`、`syncNotes`、`stockFix`）＋定義 |
| 時刻字串之解讀（鐵則 14） | `git grep -nE "Date\.parse\(" -- src`、`git grep -nE "msOfTimeTZ\|noteHoldDeadlineOf\(\|stockLedgerRowsOf\(\|resolveClockCfg\(" -- src` | 前者 0 命中（時刻字串之解讀只經抓取套件之判準）；後者之呼叫點皆在鐵則 14〈已套〉之列 |
| 選項之嚴格讀取（GEN-26） | `git grep --untracked -nE "\b(ispint\|isp0int\|cint)\(" -- src`、`git grep --untracked -nE "Number\.(isInteger\|isFinite)\((opt\|settings\|cfg\|ctx)\b" -- src` | 兩條皆 0 命中；新增決定範圍、上限、批量、寫入目標之鍵者取 `core/strictOpts` 之讀取函數並列入 GEN-26 站點表 |
| 組提示詞之等待（GEN-27） | `git grep --untracked -nE "\.(buildPrompt\|buildRepairPrompt\|buildFaithCheckPrompt)\(" -- src` | JSDoc 與範例以外之每一處皆見於 GEN-27 站點表，且為 `await`、回傳給會等待者，或屬評分 |
| 排序與語系（鐵則 19） | `git grep --untracked -nE "localeCompare\|Intl\.Collator" -- src toolg g.mjs` | 0 命中 |
| 寫回筆記 md 之前查屬性區塊（SUM-21） | `git grep --untracked -nE "mdFrontProblemOf\(" -- src`、`git grep --untracked -nE "\breadMd\(\|parseFrontmatter\(" -- src` | 前者於 `src/core/md` 以外為 9 處（`syncNotes` 1、`stockFix` 6、`retagStage` 1、`noteRestoreGate` 1）；後者之每個讀取點,其後會寫 md 或記錄者皆在前者之列 |
| 設定之逐節讀取（GEN-26） | `git grep --untracked -nE "settings\??\.\w+\??\." -- src/stages src/ops` | JSDoc 與註解以外之命中皆不含開關（`enabled`）與席位以外之巢狀節，或屬 GEN-26〈刻意不套〉⑧ |
| 以預設參數收物件者（鐵則 22） | `git grep --untracked -nE "^export (async )?function .*= \{\}\)" -- src` | 每一個以 `null` 代入皆與未給同結果；新增者列入 `unit-summarize-strict-range` R12 |
| 入口匯出形式（鐵則 15） | `git grep -n "export default" -- src/WKnowledgeSummarize.mjs` | 0 筆 |
| 下游回歸 | 下游套件全套＋使用端全套 | 0 失敗 |

| 生效之詞彙與設定（GEN-28） | `git grep --untracked -nE "resolveSummarizeVocab\(" -- src`、`git grep --untracked -nE "summarizeFeatureProblems\(\|summarizeCapacityOf\(\|summarizeWarningsOf\(" -- src` | JSDoc 範例以外，前者為 4 個 domain 工廠、`summarizeRuntime.effectiveVocabOf` 2 與 `retagStage` 之後備（直接組段而未給 `deps.vocab` 者）；後者於總組裝（`createKnowledgeSummarize`、`summarizeRuntime`）之呼叫皆計入 `stageOpts`，子階段以自身之 `opt` 判定，設定解析（`resolveSummarizeSettings`）沒有 `stageOpts` 可看 |

## 測試清單（`test/`）

- 核心與結構：`unit-core`、`unit-settings`、`unit-vocab`、`unit-evidence`、`unit-summarize-entry`、`unit-summarize-package`、`unit-summarize-contract`、`unit-summarize-registry`、`unit-summarize-log-contract`、`unit-summarize-locale`、`unit-summarize-assembly`、`unit-summarize-object`、`unit-summarize-time-zone`（鐵則 14：UTC、台北、紐約子行程同果）
- 子階段與判定：`unit-summarize-stages`、`unit-flow-summarize`、`unit-ai-batch`、`unit-summarize-domain`、`unit-summarize-material`、`unit-summarize-digest`、`unit-summarize-faith`、`unit-summarize-retag`、`unit-summarize-sync`、`unit-summarize-repair`、`unit-summarize-standards`、`unit-summarize-audit`、`unit-summarize-stockfix`、`unit-summarize-holds`、`unit-summarize-stores`、`unit-summarize-ops`、`unit-summarize-strict-range`（GEN-26：各入口之有效、未給、無效值，與先於讀寫及 AI 呼叫；空陣列、不認得之鍵）、`unit-summarize-async-domain`（GEN-27：非同步 domain 之預篩、摘要、修補、覆核、重標與組字期間之時間判定）、`unit-summarize-md-front`（SUM-21：BOM、讀不到、沒有標題、兩段屬性區塊、概念讀不成陣列之各寫回路徑）、`unit-summarize-note-file`（SUM-22）、`unit-summarize-interrupt`、`unit-summarize-interrupt-retag`（SUM-23）、`unit-summarize-charcount`（GEN-25：字數類 opt／逐篇 budgets 之判定、wsemi 第 3 輪嚴格版 `strTruncate` 替身〔`test/tools/strictWsemi*.mjs`、`strictProbe.mjs`、`charCountKit.mjs`〕、站點全集）、`unit-summarize-reserve`、`unit-summarize-reserve-gate`、`unit-summarize-reserved-call`（SUM-14：預篩與摘要扣保留給後段之時間；六站經抓取套件 `reservedAiCallOf` 之接線，含接縫一案〔真調度層、本機假端點，固定埠 8847〕）、`unit-summarize-provenance`、`unit-flow-summarize-provenance`（SUM-15：筆記之產出鏈、深合併、選件、預篩確認之票）
- 評分：`unit-summarize-bench`；真 AI：`api-summarize-bench-ai`
