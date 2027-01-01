# 規則帳本:檢定標準:判定小組、題組與覆核

本檔由 `rulebook_standards.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

以下各條原在 〈§11 檢定標準〉 之下.

- **STD-10 AI 標準之判定小組與題組**(AI 標準:SS5、SS14;SS9 重標之 AI 判定走批次重判,不經小組):
  - 判定小組單一實作 `src/core/standards/panel.mjs` 之 `decidePanel`(下游經本套件取用):兩票皆明確(非 `unsure`、非缺票)、`same` 相同、實際成交之供應者皆非空且不同 → 成立;否則未成立(`PANEL_WHY`:missing／same-provider／unsure／disagree,面向使用者字樣取 `PANEL_WHY_LABELS`)。`needThird`:未成立、無缺票、至少一票明確才叫第三席(第三席不是重試;缺票重試,兩票皆 unsure 不叫)。
  - 設定面 `src/core/standards/panelConfig.mjs`(`PANEL_SCHEMA`、`panelGroupOf`、`panelFindingsOf`、`panelSameProviderWarnings`、`panelSeatRowsOf`)與 `src/core/summarizeSettings.mjs` 之 `SUMMARIZE_FEATURES`／`summarizePanelsOf`:小組之開啟與必填席由功能表推導;首兩席同家(首選 `use` 相同)而無首選不同之第三席 → 判定小組永遠無法成立,啟動期警告。單頁執行器見 STD-28。
  - 題組:本套件內建 `src/bench/cases/<角色>-generic.json`(`{ id, holdout, type, input, expect, why }`;retag 另有 `focus`):應然由標準定義推得、只收判得清楚之案;保留題(`holdout`)不得用於調提示詞——若因失敗形狀調整提示詞,須新增同形狀之一般案並另加未見過之保留題後全組重跑。
  - 判準:逐案每回之類別皆＝應然才算該案通過,任一回不符即不通過(不以比率放行);比對粒度＝該標準之判定粒度(預篩 relevant／irrelevant、摘要 irrelevant／note-ok／note-bad、修補 fixed／unfixed、忠實性 faithful／unfaithful／unsure、重標之落點類別)。AI 標準之開啟條件為該角色題組以正式席位逐案兩回全過(STD-13、STD-16);題組亦為席位評比依據(`模型評比.csv`:一角色一模型一列,換席位前宜重跑確認)。本套件之真 AI 測試只報告、不設通過門檻(模型能力隨時間變動)。
  - **提示詞指紋**:評分以正式提示詞組題;`planSummarizeBench(role).promptFp`＝實際送出之提示詞之指紋(提示詞或分頁一改即變);評比表各列記「提示詞指紋」,與現行指紋不同之列為舊提示詞所評,以同角色同模型重評即覆蓋。
  - 盤點:`git grep -nE "decidePanel\(" -- src` → 除定義、JSDoc 範例與 `needThird` 內部呼叫外,只有 `core/standards/panelRun`(預設裁定)與 `stages/triageStage`(預篩確認)兩處;SS14 經 `runPanelPage`(`standards/faithCheck`)。
  - 測試:`test/unit-core.test.mjs`(`standards/panel`、`standards/panelConfig`、`standards/panelRun` 三組)、`unit-settings`(小組組成、同家警告)、`unit-summarize-bench`(題組形狀、指紋)。
- **STD-13 預篩攔下之第二席確認(SS5 新進)**(`src/stages/triageStage.mjs`;`summarize.standards.triageConfirm.enabled`,套件預設 false;席位 `summarize.standards.triageConfirm.ai { first, third }`):
  - 預篩席判無關(非素材問題)→ 不立即攔下:triage `reject-pending`(記預篩席之實際成交供應者 `triageRejectBy` 與理由)→ 本段末以確認席同一提示詞再判;判定小組成立「無關」才攔下(skipReason「預篩：…（兩席確認）」);成立「相關」→ 放行;不一致／不確定 → 放行交摘要(摘要以全文再判相關性——不誤殺);缺票或同一供應者 → 留待下輪(`triageConfirmTries`,逾 `summarize.triage.maxTries` 放行)。素材問題之退回不經確認。第三席(`ai.third`)只判兩席不一致者(`needThird`);第三席被略過(額度、時間預算、本機網路不通)→ 須第三席之篇本輪不判、不記次。確認容量同預篩(每輪至多 `summarize.triage.rounds×ai.parallel×summarize.triage.docsPerCall` 篇)。
  - 摘要只取 triage `relevant`;「待預篩」含 `reject-pending`(`stores/docStatus` 之 `TRIAGE_STATE`／`triagePendingOf`,預篩選池與摘要選池同讀)。
  - 確認席關閉之終止路徑:`summarize.standards.triageConfirm` 關閉而仍有 reject-pending 者,依預篩席之判定攔下(計 `confirmClosed`、INFO;摘要句「｜確認席關閉而依預篩攔下 N」)——否則永遠擱淺。開啟而缺確認席 `first` → 拋錯(`summarizeFeatureProblems`,不可當成關閉)。
  - 席位:確認席須異於預篩席(預篩席未設即沿用摘要席,`summarizeSeatOf`);同家(首選 `use` 相同)而無首選不同之第三席 → 啟動期警告「判定小組永遠無法成立」(`panelSameProviderWarnings`);開啟條件為 triage 角色題組(`src/bench/cases/triage-generic.json`)以正式席位逐案兩回全過。
  - **回報段**:摘要物件之固定格式摘要句尾附「｜預篩確認 N 篇（兩席攔下 a、推翻放行 b、不一致放行 c、留待下輪 d）」(本輪有經確認者才附;N＝四者之和)——「預篩 N 篇放行 M」之 M 只計預篩席放行者,故確認之去處另列(同 SS14 忠實性覆核之回報段)。`src/summarizeObject.mjs` 之 `summarizeSummaryOf`;測試 `unit-summarize-object`。
  - 測試:`test/unit-summarize-stages.test.mjs`(SS5:兩席確認攔下、第三席推翻放行、預篩席＋第三席成立攔下、無第三席之不一致放行、同一供應者留待下輪、確認席被略過不記次)、`unit-summarize-assembly`、`unit-settings`。
- **STD-14 評分逐案化**(比率指標留在評比、不作驗收):AI 能力評分(`src/bench/summarizeBench.mjs` 五角色)之判定一律過生產同一套納入閘／檢定標準——摘要角色之「筆記過閘」＝正式新進閘之同一組函數、同一順序(`gateNoteItem` → 組版 `buildNote` → `checkNote`),修補角色以同一閘複驗,忠實性角色用正式之票驗證規則;逐案各回之類別皆＝應然才算該案通過(不以比率放行);合契約率、耗時、呼叫失敗只列資訊。分頁比照生產(摘要依字數打包 `packDocsByChars`:每批 ≤ `summarize.docsPerCall` 篇、≤ `summarize.docsPerCall`×`summarize.charsPerDoc` 字,長文獨佔一批全文進 AI)。**不得以生產當時之判定為應然**:應然由規則逐案寫依據(題組各案附 `why`)。
  - 測試:`test/unit-summarize-bench.test.mjs`;真 AI:`test/api-summarize-bench-ai.test.mjs`(`WK_LIVE_AI=1`;評分只報告、不設通過門檻)。
- **STD-16 筆記忠實性覆核(SS14)**(`src/standards/faithCheck.mjs`、`src/stages/noteStage.mjs`;`src/core/stages/aiBatchStage.mjs` 選填 `reviewItems`／`onReviewRejected`;越界例由詞彙表 `guide.faith` 給回;`summarize.standards.faithCheck.enabled`,套件預設 false):
  - 時機:摘要批次回來、項目過確定性納入閘(`gateNoteItem`)之後、寫筆記之前,同一批合格項一次交判定小組(席位 `summarize.standards.faithCheck.ai`;first、second 必填);材料＝送給摘要 AI 之材料(與 SS4 同一 `sourceOf`);受檢文字＝`faithNoteText`(內容欄;概念、分類、線索不受檢)。
  - 裁決:faithful｜unfaithful(理由 ≥10 字,指出哪一欄與原文何處不符)｜unsure;判準:無據之結論、否定與方向、條件遺失而寫成普遍、證據等級誇大(數字紮根由 SS4)。
  - **一席回覆之讀法(各判定小組共用之一份;2027-01-02)**:一律經 `core/standards/panelVotes`(公開)之 `votesByIndexOf(items, { voteOf, seen?, same? })`:①項編號只收整數之數字,字串、布林、陣列、小數之項不採(寬鬆轉為數字者會與正確之票併成同編號矛盾而作廢);②只收本席所見之項;③同編號而兩票不同者作廢為缺票,其後再有相同之票亦不恢復;不合格之票與有效之票亦算不同;④裁決值與理由以 `verdictFieldsOf` 讀,只收字串。標準各自之差異(合法之裁決值、理由要件、兩票何時算相同)由呼叫端給。
    - 站點全集:`standards/faithCheck.seatFaithVotesOf`(SS14)、`stages/triageStage` 之預篩確認(SS5;不合形狀之項先濾掉,同預篩席)——已套。評分之缺票原因(`bench/summarizeBench` 之 `faithMissingOf`)以同一收受判定。欄位修補之回覆(`standards/noteRepair.applyRepairs`)不是票,仍收整數字串。
    - 下游(關聯、提煉)之讀票以此件取代自寫者。
    - 盤點:`git grep --untracked -nE "votesByIndexOf\(" -- src` → JSDoc 與定義以外 2 處(`standards/faithCheck`、`stages/triageStage`);`git grep --untracked -nE "Number\([a-z]+\??\.index\)" -- src` → 0。
    - 測試:`unit-summarize-panel-votes`(V1～V7)、`unit-summarize-standards`〈seatFaithVotesOf〉、`unit-summarize-bench`〈忠實性〉、`unit-summarize-stages`〈預篩確認〉。
  - 處置:忠實 → 照寫(其既有 SS14 待判結案);不忠實 → 不寫、`summarizeTries`＋1、`stdFeedback`「筆記不忠實於原文：…」、記產出者供應者(同 SS4 路徑,逾 maxTries → summarize-failed、原文已另存);判不了 → 不寫、待判(物件 doc,首次 pipeline:文件留 raw 下輪重摘重判;同鍵仍未結再判不了 → user＋文件 `faithHold`,選池排除);使用者 `requestRetry` → 解除排除再判;`waiveHold` → `faithWaived`,下輪不經覆核照寫;缺票／同一供應者 → `faithTries`＋1(不動 summarizeTries),逾 `summarize.standards.faithCheck.maxTries`(3)同判不了。覆核中止(預算／額度)→ 本批不寫、不記 tries(`aiBatchStage` 檔頭⑨)。
  - 計數(detail,開啟時):faithChecked／Rejected／Held／Retry／Calls／Resolved／Waived;摘要句「｜忠實性覆核 N 篇（不忠實 a、待判 b、重試 c）」。
  - 不忠實之終態:逾 maxTries 轉 summarize-failed 者另登錄 SS14 待判(user;`reviveFailedDocs` 重開或 `waiveHold`)——每次不忠實不登錄(否則下一次判不了會被當成「再判不了」直接轉使用者)。
  - 容量:每批多 2 次呼叫(＋第三席),摘要 AI 呼叫約 3 倍——開啟前依容量原則估算(見 `../proc/process_standards.md`);開啟條件為 faith 角色題組以正式席位逐案兩回全過;first、second 必填(`SUMMARIZE_FEATURES`,缺即拋錯),宜不同家且與摘要席不同家。存量(已入庫筆記)須原文,不覆核(registry `notProves`)。
  - 盤點:`git grep -nE "reviewItems" -- src` → `core/stages/aiBatchStage`(機制)、`stages/noteStage`(SS14 與修補)、`standards/faithCheck`(註解);`git grep -nE "faithHold" -- src` → 只在 `stages/noteStage`(選池與落帳)。
  - 測試:`test/unit-ai-batch.test.mjs`(`reviewItems` 機制)、`test/unit-summarize-faith.test.mjs`(忠實／不忠實、判不了兩次轉使用者與排除與 retry／waive、缺票記次與逾限、停用與缺席位拋錯、`FAITH_HOLD_NEXT`)、`test/unit-summarize-standards.test.mjs` 之「忠實性覆核」組(標準常值、受檢文字、單票驗證、判定小組與提示詞、無項目或缺 call、骨架同 panelRun)、`unit-summarize-object`(回報段)。
- **STD-17 預篩與摘要相關性題組(SS5)**:本套件內建通用題組 `src/bench/cases/triage-generic.json`(16 案,其中保留題 4;triage 角色,確認席與預篩席同一提示詞)與 `src/bench/cases/summarize-generic.json`(15 案,保留題 4;summarize 角色:SS5 全文再判＋新進閘,類別 irrelevant／note-ok／note-bad);領域中立、合成材料、無外部連結,各案附 `why`。判準與跑法見 STD-10。
  - 測試:`unit-summarize-bench`(題組形狀與角色判定);真 AI:`api-summarize-bench-ai`。
- **STD-28 判定小組之單頁執行器一份(`runPanelPage`,opt-in 擴充;GEN-19 ④)**:
  - 骨架只在 `src/core/standards/panelRun.mjs` 之 `runPanelPage`:提示詞先組後叫(`buildPrompt` 可回傳 Promise,依序等待;GEN-27)、第一、二席並行、第二席項序依 `sha1(<前綴>|<key>)` 逐項打亂而編號不變、前兩席任一中止即整頁中止、未成立而可成立者只送第三席、逐項裁定;回 `{ decisions, byIndex, calls, stopped, undecided }`。opt-in 參數(未給者行為與擴充前逐字同——本套件 SS14 不受影響):`secondOf`(第二席所見之子集;回空不叫)、`ballotOf`(該項之前兩票)、`decideOf`／`needThirdOf`(以項為參數)、`thirdStop`(`PANEL_THIRD_STOP.PAGE` 預設整頁丟棄｜`ITEMS` 只使送第三席之項不判、其餘照回)。
  - 第三席中止之語意:`ITEMS` 時送第三席之項本輪不判(不記 tries)、本頁其餘照回;`PAGE` 時整頁丟棄。
  - 盤點:`git grep -nE "runPanelPage\(" -- src` → 定義、JSDoc 範例與 `standards/faithCheck`(SS14)三行,本套件呼叫端只有 faithCheck;`git grep -nE "Promise\.all\(\[.*call\(" -- src` → 只 `core/standards/panelRun.mjs` 一處(段內不自寫兩席並行)。
  - 測試:`test/unit-core.test.mjs`(panelRun 組:含 opt-in 之 `secondOf`、`ballotOf`、`decideOf`／`needThirdOf`、`thirdStop` 與 `undecided`、先組後叫)、`unit-summarize-standards`(SS14 之骨架同 panelRun:第二席項序依 `sha1(ss14|<key>)` 打亂)。
