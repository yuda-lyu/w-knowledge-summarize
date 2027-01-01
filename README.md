# w-knowledge-summarize
A general-purpose pipeline for summarizing knowledge: triage, note-taking, relabeling and syncing.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-knowledge-summarize.svg?style=flat)](https://npmjs.org/package/w-knowledge-summarize) 
[![license](https://img.shields.io/npm/l/w-knowledge-summarize.svg?style=flat)](https://npmjs.org/package/w-knowledge-summarize) 
[![npm download](https://img.shields.io/npm/dt/w-knowledge-summarize.svg)](https://npmjs.org/package/w-knowledge-summarize) 
[![npm download](https://img.shields.io/npm/dm/w-knowledge-summarize.svg)](https://npmjs.org/package/w-knowledge-summarize) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-knowledge-summarize.svg)](https://www.jsdelivr.com/package/npm/w-knowledge-summarize)

## 定位
通用知識摘要之管線:預篩、摘要成筆記、重標與同步

## 何時用 / 不適用
- 適用:把抓取套件交出之文章(`docs` 中 `status:'raw'` 者)預篩並摘要成結構化之知識筆記(md＋記錄)。
- 適用:分類法變更(新增類別,或於詞彙表宣告之改名、退役)後,要自動重標既有筆記。
- 適用:使用者手改筆記 md 之標題、概念(皆在 frontmatter)或「一句話重點」章後,要同步回記錄供下游重判(其他章之改動不同步)。
- 不適用:抓取文章(請用 w-knowledge-capture)。
- 不適用:跨多篇筆記之整理與歸納(屬下游之工作,本套件不做)。
- 不適用:只要呼叫一次 AI 摘要一段文字、不需要筆記庫(請直接用 w-dispatch-ai)。
- 不適用:超長文件之分段摘要再合併(單篇逾每批字數上限〔`docsPerCall`×`charsPerDoc`,預設 18000 字〕者截至上限並明示)。

## API 一覽
<!-- wpt:api:start files=WKnowledgeSummarize.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| createKnowledgeSummarize | [cfg], cfg.workDir, [cfg.name], [cfg.dirs], [cfg.timeZone], [cfg.clock], [cfg.lang], [cfg.data], [cfg.prompts], [cfg.domains], [cfg.conceptFold], [cfg.ai], [cfg.summarize], [cfg.capture], [cfg.scheduleLimitMin], [cfg.deadlineMs], [cfg.lockStaleMs], [cfg.lock], [cfg.envFile], [cfg.aiWorkspace], [cfg.aiAdapter], [cfg.aiOptions], [cfg.stages], [cfg.stageOpts], [cfg.dedup], [cfg.lmdb], [cfg.cores], [cfg.logFactory], [cfg.afterRun], [cfg.netGuard] | 總組裝:通用知識摘要(安裝即用,僅 workDir 必填;擴充入口見檔頭) |
| summarizeSummaryOf | reports | 摘要之固定格式摘要(預設子階段全數成功時):格式為對外契約——外部巡檢之正則退路依此解析逐輪統計(logContract 之 SUMMARIZE_LOG_PARSE), |
| createSummarizeObject | [opt], [opt.stages], [opt.triage], [opt.summarize], [opt.retag], [opt.sync], [opt.name], [opt.onError] | 摘要物件:triage(預篩:標題＋片段攔下明確無關者)→ summarize(放行文件 → md 知識筆記)→ retag(分類法變更 → 既有筆記重標) |
| resolveSummarizeData | d | 摘要所讀之資料(cfg.data 之 vocab)之檢核與正規化(抓取套件之 resolveDataCfg;各工作同一份);cfg.data 之鍵集由呼叫端檢核(各總組裝之 cfg.data 可另有其鍵) |
| createSummarizeRuntime | cfg, settings, [opt], [opt.vocab], [opt.prompts], [opt.domains], [opt.stageOpts] | 組裝摘要執行期件(檔頭):建構期即驗資料、編譯素材樣式、設定概念鍵之折疊、建 domain 並檢核啟用之功能——設定錯誤要在啟動期爆 |
| summarizeSeatOf | summarize, [stage] | 摘要各步之生效席位(唯一一份;子階段之呼叫、判定小組之預篩席同讀,不各寫「\|\| summarize.ai」):預篩、重標未設(null)即沿用摘要席位 |
| triageEnabledOf | summarize | 預篩是否啟用之單一判準(summarize.triage.enabled 為 true;未給者〔含未經解析之裸設定〕視為未啟用):預篩子階段之開關、摘要之「只取已放行者」 |
| summarizeCapacityOf | settings, [o], [o.stageOpts] | 摘要之每輪容量與進料上界(由已解析設定推導之唯一來源;容量自洽檢核、組裝者之下游檢核與巡檢取用,不另推導)。 |
| notesInflowOf | settings | 筆記進料之上界(摘要之下游關卡之進料;唯一一份,組裝者交下游之容量警告之 opt.inflow,不另寫推導與說明): |
| notesInflowProblem | inflow | 筆記進料上界之形狀問題(下游關卡之容量警告之 opt.inflow 同一判準與字樣;合格回 '') |
| summarizeFeaturesOnOf | settings, [stageOpts] | 生效之功能(設定加子階段選項之覆寫;啟動期檢核所用):子階段之選項給了該功能之開關者以其為準,未給者依設定;該子階段停用者其功能不生效 |
| summarizeFeatureProblems | settings, domain, [o] | 摘要之功能之問題(功能表之單一判定;抓取套件之 featureProblemsOf):已開啟之功能所需之判定小組必填席與摘要 domain 之函數成員 |
| summarizePanelsOf | settings | 摘要之判定小組(席位檢核工具與啟動期同家警告同讀;呼叫端不另寫小組之組成;core/standards/panelConfig 之 panelGroupOf):各組之標準、設定路徑、 |
| resolveSummarizeSettings | [cfg], [cfg.ai], [cfg.summarize], [cfg.capture] | 各段逐組覆寫(ai／summarize／capture;capture 委由抓取套件之 resolveCaptureSettings),每組依 schema 驗鍵集、型別與值域(檔頭); |
| summarizeWarningsOf | settings, [o] | 摘要之啟動期警告(容量自洽、已開啟之判定小組兩席同家;resolveSummarizeSettings 之 warnings 即此):他總組裝以自己解析之同形設定 |
| summarizeSeatsOf | settings | 摘要之 AI 席位(設定路徑 → 席位;只列已設者——null＝沿用摘要席位或未啟用之空席,不列):啟動期席位檢核、主力供應商計算與席位檢核工具取用, |
| guideDefaultOf | [domain] | 依主題範圍產生提示詞領域句之預設值(套件中立句;有 domain 時數句帶入主題) |
| resolveSummarizeVocab | [override] | 合併內建預設詞彙表與執行端覆寫(整鍵替換;guide 逐欄回退預設,預設 guide 依 domain 產生) |
| assertSummarizeVocab | vocab, [where] | 確認詞彙表為 resolveSummarizeVocab 之產物(證據規則等之取用入口;缺即拋,不靜默退回預設)。判準:evidenceRule 為已編譯之規則物件 |
| summarizeVocabProblem | vocab, [where] | 詞彙表是否為 resolveSummarizeVocab 之產物之問題(assertSummarizeVocab 之判準;不拋錯之版本——注入 domain 之形狀檢核以之列問題) |
| pickSummarizeVocab | [vocab] | 自任意詞彙表取本套件所讀之鍵(SUMMARIZE_VOCAB_KEYS;guide 只取 triage、summarize、faith 三段):他段與本套件共用一份詞彙表時, |
| conceptVocabulary | notes, [limit], [opt], [opt.counts] | 既有概念詞彙表（依使用篇數降冪），餵回摘要 prompt 令標籤收斂成共用詞彙 |
| suggestConceptRenames | notes, [opt], [opt.minSuffix] | 概念標籤之清理建議(維運用;不自動改任何資料):供安裝方審閱後貼入 vocab.conceptRenames／conceptAliases |
| tagSuspects | tags | 可疑之概念標籤(括號說明／英文對照,或一個標籤擠多個概念;摘要段只計數、不改資料——判準同 suggestConceptRenames 之 annotated／multi) |
| evidenceCaveatsOf | [front], [record] | 筆記之 caveats(front 優先,其次記錄;皆非陣列為 [])——判定與存量修正取同一來源 |
| evidenceMessagesOf | rule | 本規則之訊息產生函數(判定之說明、回饋之更正方向、新進修正說明、存量變更說明);caveat 原文取前 60 字 |
| isEvidenceRule | x | 是否為已編譯之規則物件(evidenceRuleOf 之產物,含停用者) |
| evidenceRuleOf | [rule], [name] | 驗證並編譯證據規則(vocab.evidenceRule) |
| noTopEvidenceOf | [o], [rule] | 是否自承無最高證據等級之要件(且無另一種合格證據):caveats 有一則命中嚴式或寬式(states／admits),而證據說明與 caveats 皆無一句肯定陳述 |
| stripIdentifiers | text, [patterns] | 去除兩側皆不屬內容之識別碼(網址、連結、代號、slug 尾碼、DOI、arXiv)並 NFKC |
| outputNumbers | text, [opt] | 受檢側之數字事實(阿拉伯數字與科學記號;一位整數須帶事實單位) |
| materialValues | material, [opt] | 材料側之數值集合(阿拉伯數字含量級換算、中文數字、英文數字詞、小數逗號、空白千分位、科學記號;一位數亦收) |
| materialExactValues | material, [opt] | 材料側之黏連數字切段(只供逐字相等之比對):爬回之原文常有數字黏連(Annual Review in 20261. Overview、value = 100100), |
| ungroundedNumbers | text, material, [opt] | 未紮根之數字:受檢文字中之數字事實在材料中找不到者 |
| numberSet | text, [opt] | 數字集合(判兩句是否同一主張時比對用):受檢側規則之數值,依量級換算後之值(超過安全整數之整數為其數字串) |
| decidePanel | votes, [o] | 判定小組之裁定 |
| needThird | votes, [o] | 前兩票未成立時,是否值得叫第三席:未成立、無缺票、且至少一票明確 |
| panelSeats | votes | 票之供應者串(紀錄之 seats 欄;「供應者\|供應者\|…」,缺者記 '-') |
| panelGroupOf | def, settings, features | 一個判定小組之組成(檔頭【小組之定義】【開啟與必填由功能表推導】) |
| panelFindingsOf | g | 一組判定小組之問題(同家＝首選 use 相同):必填而未設之成員;各投票組合之首兩票同家者(third＝首選不同之第三席之顯示名,無者為 ''—— |
| panelSameProviderWarnings | groups | 判定小組之同家警告(啟動期;各工作之設定解析同用):已開啟之小組,其任一投票組合之首兩票同家而無首選不同之第三席 → 兩票恆為同一供應者, |
| panelSeatRowsOf | base, seats, of | 判定小組之各席之席位表列(設定路徑、顯示名、取席位之函數;各工作之席位表同用) |
| runPanelPage | o | 判定小組之單頁執行器(見檔頭) |
| verdictFieldsOf | raw | 一項裁決之裁決值與理由:裁決值去頭尾空白並轉小寫,理由壓成單行並去頭尾空白;非字串者為空字串(檔頭④) |
| votesByIndexOf | items, o, o.voteOf, [o.seen], [o.same] | 判定小組一席回覆之各項 → 逐項票:編號只收整數之數字,只收本席所見之項,同編號而兩票不同者作廢為缺票(檔頭①～③) |
| runAiBatchStage | cfg, cfg.pickPool, cfg.batchSize, cfg.parallel, cfg.rounds, cfg.buildPrompt, cfg.checkResult, cfg.isValidItem, cfg.indexOf, cfg.callAI, cfg.applyItem, cfg.onMissed, [cfg.onBatchFailed], [cfg.packBatches], [cfg.reviewItems], [cfg.onReviewRejected], [cfg.shouldStop], cfg.log | 執行一個「批次 AI 處理」階段。 |
| renderFrontmatter | front | 組出 frontmatter 區塊字串(--- 包夾之 key: value 清單);陣列值以雙引號逗號分隔清單呈現,數字／布林原樣,其餘字串加雙引號 |
| parseFrontmatter | text | 解析 md 檔頭之 frontmatter 區塊(--- 包夾),還原純量與一維字串陣列;無 frontmatter 區塊時回空 front、原文全文為 body |
| mdFrontProblemOf | md | 筆記 md 之屬性區塊(frontmatter)是否可信:寫回 md 或以 md 之標題、概念覆寫記錄之前先查,有問題者該篇略過並列明—— |
| writeMd | file, front, body | 寫入 md 檔(frontmatter ＋ 空行 ＋ 本文),自動建立父目錄 |
| mdText | front, body | 組 md 全文(frontmatter＋本文),與 writeMd 寫出者逐字相同(供寫前計算雜湊,如核心 md 之手改偵測) |
| rewriteMdText | raw, front, body | 改寫既有 md 之全文:屬性區塊只重寫值有變之鍵,其餘各列逐字保留(parseFrontmatter 不讀之列亦然——中文或含連字號之鍵、分行之清單、註解、空行) |
| readMd | file | 讀 md 檔並解析 frontmatter;file 非有效字串、讀取失敗或解析拋錯皆回 null(維持「失敗回 null」語意) |
| section | title, content | 以 md 章節組裝：section('標題', 內容) → '## 標題\n\n內容' 或空字串(內容為陣列時逐項轉為 - 開頭清單,過濾空白項) |
| sectionOf | body, title | 找出 H2 章節「## title」的範圍：自標題起、到下一個 H2 之前(或檔尾)；來源章與下游投影章止於一級標題。找不到回 null。 |
| dropSection | body, title | 移除 H2 章節「## title」(僅該章,不動其後章節),回傳整理過空行的正文(下游重算其投影章時先清舊章)；章之範圍同 sectionOf: |
| summaryTextOf | md | 讀回筆記 md 之「一句話重點」全文(單一實作:摘要之內容同步欄位,及下游工作讀取筆記重點全文;記錄之 summary 有 300 字上限,不足以代表全文) |
| noteContentText | body | 筆記之內容章(去掉 NON_CONTENT_SECTIONS 之章——來源章與下游投影章;保留「# 標題」行) |
| sectionBodyOf | body, title | 某章之內文(去章標題行;無此章回 '') |
| sectionItemsOf | body, title | 某章之條列項(「- 」或「* 」起首之行,去前綴與頭尾空白、略空項;無此章或無條列回 [])——版型之條列章(核心知識、適用條件與限制…)之讀法, |
| originalTitleOf | body | 原文標題(來源章「原文標題：」行;數字紮根之材料之一) |
| publishedOf | body | 原文之發布時間(來源章「發布時間：」行;未提供者版型寫「（未提供）」,視為無)——下游以筆記為據之材料之一(如批次摘要所附之發布時間) |
| evidenceNoteOf | body | 證據說明(「品質與證據標注」章之「- 證據等級：&lt;等級>（&lt;說明>）」行之括號內文;最高證據等級之要件判定(SS11)取之,以辨認 |
| noteMaterialText | body | 筆記之存量材料(原文標題＋內容章):下游以筆記為據之數字紮根材料(下游產出所引之數字須見於所據之筆記) |
| mwSettleTriage |  | 錨點:settleTriage(落帳:放行標 relevant;攔下轉 skip(記錄保留,skipReason 帶「預篩：」可稽核)) |
| stageTriage | [opt], [opt.chain], [opt.tap], [opt.domain], [opt.callAI], [opt.docsPerBatch], [opt.parallel], [opt.rounds], [opt.maxTries], [opt.statuses], [opt.enabled], [opt.confirm], [opt.material], [opt.rank], [opt.reserveMs] | 預篩子階段:raw 文件之標題＋開頭片段 → 放行／攔下,摘要只讀放行者。hook 錨點:summarize.triage.settleTriage |
| mwSaveClues | [opt], [opt.clueTypes] | 錨點:saveClues(線索回收:略過的文件仍收線索——彙整貼文不成筆記,但它列的題目正是最值得追的) |
| mwSkipGate |  | 錨點:skipGate(非知識判定:標記略過並短路,不進版型/落庫;理由直指素材壞了者改退回抓取) |
| mwRenderNote |  | 錨點:renderNote(產物組裝:依 domain 之產物契約(contract.buildNote)組記錄與 md,不落地;replace 此環＝換筆記版型) |
| mwGateNote |  | 錨點:gateNote(納入閘之最後一道:以 noteStandards.checkNote 檢定組好之產物,只跑契約所列之標準(contract.standards);任一標準不合格或未能判定 → 不落地) |
| mwPersistNote | [opt], [opt.sink] | 錨點:persistNote(落地:寫 md(契約有 md 者)＋記錄入庫;同文件已有筆記者不覆寫——改用既有 slug 回鏈,不計新知識;opt.sink 給了即由宿主落地) |
| mwMarkDoc |  | 錨點:markDoc(文件終態:noted＋回鏈 slug) |
| stageSummarize | [opt], [opt.chain], [opt.tap], [opt.domain], [opt.callAI], [opt.docsPerBatch], [opt.parallel], [opt.rounds], [opt.maxTries], [opt.clueTypes], [opt.statuses], [opt.triesField], [opt.requireTriage], [opt.material], [opt.packByChars], [opt.repair], [opt.faithCheck], [opt.knownConcept], [opt.sink], [opt.reserveMs] | 摘要子階段:佇列→批次 AI 摘要→逐項動作鏈→線索回收。hook 錨點:summarize.summarize.{saveClues, skipGate, renderNote, gateNote, persistNote, markDoc} |
| stageRetag | [opt], [opt.enabled], [opt.domain], [opt.callAI], [opt.store], [opt.perRun], [opt.batch], [opt.mechanicalPerRun], [opt.reserveMs] | 重標子階段:分類法同步(每輪)＋工作處理(時間允許時)。hook 錨點:無(機制性子階段,整段可由 opt.enabled:false 停用) |
| stageSync | [opt], [opt.enabled] | 筆記同步子階段 |
| createTriageDomain | [opt], [opt.vocab], [opt.triageCharsPerDoc], [opt.longDocChars], [opt.prompts], [opt.locale] | 建立預篩之內建領域預設 |
| createSummarizeDomain | [opt], [opt.vocab], [opt.summarizeCharsPerDoc], [opt.prompts], [opt.limits], [opt.locale] | 建立摘要之內建領域預設 |
| createDigestDomain | [opt], [opt.vocab], [opt.shortMax], [opt.longMax], [opt.tolerance], [opt.standards], [opt.prompts], [opt.summarizeCharsPerDoc], [opt.locale] | 建立速報 domain(產物契約 kind 'digest') |
| createRetagDomain | [opt], [opt.vocab], [opt.prompts] | 建立重標之內建領域預設 |
| mergeContractLimits | fields, limits | 契約欄位之上限覆寫之合併(createSummarizeDomain 之 opt.limits):{ 欄位: { maxChars?, maxItems? } } 併入 fields;鍵限 fields 之欄位、值須為正整數 |
| contractProblem | c | 契約之形狀問題(注入之 domain 之 contract 於建構期驗;自組契約亦可自驗) |
| noteContractOf | domain, [o] | 內建 note 契約(檔頭【產物契約】):欄位＝NOTE_CONTRACT_FIELDS(併 o.limits)、組裝＝本檔之 buildNote(經 domain 之 normalizeQuality／renderNoteBody)、 |
| contractOf | domain | 生效之契約:domain.contract 有且合格者取之;無者退為內建 note 契約(摘要段與人工匯入同一取法) |
| categoryOf | raw, vocab | 類別落點:去頭尾空白後在清單內即採用,否則落 fallbackCategory(並回傳原給之類別供 categoryRaw) |
| buildNote | o, o.k, o.doc, o.domain, o.notesDir, o.nowIso, [o.chars], [o.locale] | 組裝一篇筆記(不落地):slug、md 路徑、frontmatter、本文、筆記索引記錄 |
| syncFieldsOf | md | 由 md 讀回同步欄位 |
| syncHashOf | f | 同步雜湊 |
| recordPatchOf | f | 變更時寫回記錄之欄位(summary 同建立時之 300 字上限;不切開字元,切點落在字元中間者少 1) |
| syncPendingOf | rec, md | 筆記是否有尚未同步之編修:記錄之同步雜湊與 md 現值不同(沒有雜湊者首見不視為變更,回 false) |
| syncPatchOf | rec, md | 同步以外之改寫於寫 md 後須一併寫回記錄之同步欄位(標題、概念、一句話重點;記錄原有同步雜湊者重算之——下次同步不報內容變更) |
| diffLabelOf | rec, f | 兩組欄位之差異描述(日誌用) |
| knownConceptOf | stores | 讀既有概念集合,回傳判定函數 |
| packDocsByChars | items, opt, opt.batchSize, opt.charsPerDoc | 依字數打包文件為批次 |
| noteHoldDeadlineOf | nowIso | 摘要之待判之期限時刻(登錄時刻＋NOTE_HOLD_DEADLINE_DAYS 天;抓取套件之 holdDeadlineOf) |
| putDocHold | holds, doc, o | 登錄文件之不納入(閘門標準:每次;SS14:只在終態);終態時該文件其餘未結待判一併轉使用者 |
| escalateDocHolds | holds, doc, o | 文件轉 summarize-failed(終態)時,其未結之待判一律改由使用者處置 |
| resolveDocHolds | holds, docId, o | 結案文件之未結待判(文件已納入、判非知識、退回抓取,或使用者重開) |
| syncNoteHolds | holds, note, results, o | 筆記之待判依判定結果更新(同步入口):不合格／未能判定 → 登錄(使用者);經判定合格且有未結者 → 結案 |
| resolveNoteHolds | holds, noteId, o | 筆記已不存在者,其未結之筆記待判結案 |
| putRetagHold | holds, note, o | 登錄重標待判:退役類別之重判逾次未成(筆記仍在清單外之類別) |
| settleRetagHolds | holds, notesById, categories, o | 重標待判之結案與重試(重標子階段每輪):筆記不在 → 結案;類別已在清單內 → 結案;使用者要求重試(抓取套件之 retryRequestedOf:要求晚於 |
| retagJobLabelOf | j | 重標工作之名稱(單一來源:重標子階段之日誌、維運之狀態預覽同用)——改名「&lt;欄位>改名「舊」→「新」」、重判「&lt;原因>「類別」」 |
| taxonomyOf | vocab | 由詞彙表取分類法之正準形(清單與對照之鍵依碼元序排序;版本雜湊與差異之輸入) |
| taxonomyVersion | tax | 分類法版本(正準形之雜湊前 12 碼) |
| queueRejudge | state, reason, category, nowIso, [event] | 排入重判工作(就地修改狀態並記沿革;同一 id 已在則不重複)——維運之 requeue(ops/taxonomyOps)與重標待判之重試 |
| diffTaxonomy | applied, cur | 已套用清單 vs 現行分類法 → 新工作與未宣告之移除 |
| resolveJob | job, cur | 工作依現行分類法重新定界(檔頭【連續改版】) |
| createTaxonomyStore | file | 建立分類法狀態檔之讀寫器 |
| taxonomySnapshotOf | stateDir | 分類法狀態之唯讀快照(巡檢、近況總覽用;不同步、不讀筆記、不拋錯——狀態檔之格式只在本檔解讀) |
| syncTaxonomy | state, vocab, nowIso | 依現行詞彙表同步狀態:首次只記錄;版本變動即差異轉工作;未宣告之移除逐輪重驗(已宣告轉工作、已恢復撤銷);工作重新定界 |
| inAddScope | note, category, cur | 筆記是否落在新增類別之重判範圍:落點類別、或標題／概念／一句話重點含 categoryHints 之關鍵詞 |
| jobScope | job, notes, cur | 工作之待處理範圍(子階段處理與維運預覽同一份):機械＝改名之舊值筆記、新增類別之 categoryRaw 恰為該類別者;AI＝新增類別之落點／關鍵詞相符者、 |
| rewriteFieldOf | md, f, value | 依新值改寫 md 之單一分類欄位(純函數):frontmatter 該鍵;有品質章行者(內容類型／證據等級)整行之值改寫至「（」或行尾 |
| taxonomyFixOf | record, cur | 管線外寫入入口(如還原筆記)之分類欄位確定性對應(純函數;檢定標準 SS9):依現行分類法—— |
| retagTargetOf | job, note, category, cur | 重標回覆之可採類別(見檔頭【可採類別】):新增類別之工作,非落點之筆記(原類別在清單且非落點類別)回覆平移至另一既有類別者 → 維持原類別 |
| createMaterialPolicy | [opt], [opt.patterns], [opt.max] | 建立素材問題判定器 |
| poolOrderOf | triesField | 取件之序(檔頭【取件之序】;抓取套件之 byRetryTierFifo):試過次數升冪 → 來源層級 → 收錄時刻 → id |
| triageReadyOf | doc | 預篩放行(摘要只取此類;預篩停用時摘要不看此欄) |
| triagePendingOf | doc | 待預篩(含攔下待第二席確認):未放行亦未攔下 |
| rawPoolSplitOf | rawDocs | raw 池依預篩之分法(兩關容量不同,合計會誤判塞在哪一關):已放行待摘要 ready、待預篩 untriaged(含待確認)——與摘要選池同一判準 |
| mergeExactOf | cur, next | 深合併(物件逐鍵、陣列依索引;非物件值以新值取代)之結果是否恰等於新值:舊值之鍵或索引不在新值者會殘留,即不等 |
| patchNoteRecord | store, cur, patch, [opt], [opt.verify], [opt.unset], [opt.label] | 寫入筆記記錄之欄位:一次寫入(深合併會殘留者以整筆取代),寫後讀回逐欄回驗 |
| producedFrontOf | produced | 由一筆 produced 取 md front matter 之純量鍵(值為 null 之鍵省略) |
| withProducedFront | front, produced | 把產出鏈之純量鍵併入既有之 front matter(不改輸入):既有之 produced_* 鍵原位更新、新值為 null 者刪除、尚無者附於最後;其餘鍵原樣 |
| noteProducedOf | cur, o, o.stage, [o.stamp], [o.ai], [o.nowIso] | 組一次寫入之產出鏈:produced(makeProduced)、追加歷史(appendProduced)、md front matter 之純量鍵 |
| conceptCountDetail | n | 概念個數不合之說明(SS2;落地檢定與 AI 輸出端之硬性欄位同一字樣) |
| standardsVocabOf | vocab, [where] | 本層之詞彙取用(檔頭【詞彙之送達】):未給(undefined／null)回 null;給了須為 resolveSummarizeVocab 之產物 |
| conceptLabelProblem | label | 概念標籤之形式問題(SS6) |
| checkNote | note, [ctx] | 檢定一篇筆記(SS2、SS3、SS4、SS6、SS11) |
| noteFeedbackOf | r, [opt] | 判定結果之回饋文字(附於下次摘要提示詞;摘要段之不納入與人工匯入之訊息共用):`<標準> <說明>`;證據等級之未能判定(SS11:涉及要件而 |
| noteMaterialOf | src, [record], [body] | 數字紮根之材料:原文標題＋摘要當時送出之內文(processedChars 有值者只取前段——與摘要提示詞之截斷同一位置)。 |
| cleanStrList | v | 清洗字串清單(驗證與落地同一規則):只收字串或數字元素、去頭尾空白、濾空;物件元素丟棄(否則落地成 "[object Object]") |
| contractFieldProblems | item, fields | 契約欄位之形狀問題(domain.contract.fields 之判定;單一實作——摘要之納入閘與自組契約皆據以判 SS2): |
| shortText | s, [n] | 訊息用之短文字(壓空白、去頭尾空白;逾 n 字截斷並加「…」,不切開字元)——納入閘之移除紀錄、修補紀錄與待判原因同一寫法 |
| flattenEl | x | 清單元素攤平為字串(物件之值以「：」串接;巢狀陣列以「、」串接;布林／null 為空) |
| normConcepts | raw, fixes, [opt] | 概念標籤之確定性修正(計數尾碼、括號外分隔、跨文字系統之括號註記;轉正體、去重、至多 CONCEPT_COUNT.max 個)——新進(normalizeNoteItem) |
| normalizeNoteItem | it, [opt] | 摘要項目之確定性正規化(不修改輸入) |
| noteItemFieldProblems | k, [vocab] | 正規化後之硬性欄位問題(結構化:SS2 之可於 AI 輸出端判定者;納入閘據以不納入、修補呼叫據以指出欄位) |
| noteItemProblems | k, [vocab] | 正規化後之硬性欄位問題(SS2 之可於 AI 輸出端判定者;有問題即不納入、交重試)——noteItemFieldProblems 之說明文字 |
| ungroundedLinesOf | k, material | 含原文沒有之數字之欄位與行(SS4 受檢範圍之單一實作;依標題、一句話重點、各清單欄、參數列、概念、樣本期間、證據說明之順序) |
| dropUngrounded | k, material | 逐條移除含原文沒有之數字者(SS4 之確定性處置) |
| gateNoteItem | it, [opt] | 摘要項目之納入閘(非知識項原樣放行——判非知識不是本閘之事) |
| fieldPlaceOf | p | 須修補之處之稱呼:欄位中文名,清單／參數／概念另附「（第 N 行／列／個）」(修補紀錄與修補提示詞共用) |
| repairProblemsOf | k, [o] | 須修補之處(正規化後之項目;非知識項回空) |
| checkRepairReply | d | 修補回覆之形狀驗證(callJson 之 check:物件且 repairs 為陣列) |
| applyRepairs | k, problems, reply | 套用修補回覆(只改被指出之處;不修改輸入) |
| faithNoteText | it | 筆記之受檢文字(摘要項目之內容欄;概念、分類、線索不在其中——那是標注,不是對原文之陳述) |
| checkFaithVerdictOf | raw | 單票驗證(裁決值與理由之讀法為 verdictFieldsOf:非字串者視為沒有) |
| seatFaithVotesOf | data, [indices] | 一席之回覆({ checks:[{ index, verdict, reason }] })→ 逐項票;同編號矛盾者作廢為缺票 |
| checkFaithChecks | d | 覆核席回覆之形狀檢查(作為 AI 呼叫之 check):回覆須為物件且 checks 為陣列 |
| runFaithCheck | o | 判定小組之執行(一批為一頁,交 runPanelPage:第一、二席並行,第二席項序打亂、編號不變;未成立而可成立者叫第三席,只送該些項; |
| auditSummarizeStandards | deps, [opt], [opt.only], [opt.material], [opt.maxIds], [opt.onNote] | 摘要檢定標準之符合度掃描(唯讀) |
| summarizeScanOf | rep | 掃描結果 → 總覽之形狀(檔頭【總覽之形狀】;抓取套件之 standardsScanOf):標準列之對象為 SUMMARIZE_SCAN_OBJECT;AI 列只取來源為待判登錄而 |
| renameKeysObsoleteOf | [vocab] | 詞彙表 conceptRenames 中之多概念鍵(SS6 之修正把擠一標籤之多概念拆開——拆開後已無標籤用此鍵;改詞彙表屬安裝方,列出供其一併處理) |
| planNoteStockFix | deps, [opt], [opt.stds], [opt.ids], [opt.limit], [opt.material], [opt.at] | 預演:列出各篇筆記之處置(不寫任何東西) |
| applyNoteStockFix | deps, plan, [opt], [opt.at], [opt.ledgerFile], [opt.stamp] | 套用預演之計畫:逐篇以現值重算再寫(記帳、md 原子寫、回讀驗、寫記錄與回驗);修不了者登錄待判;不碰下游(連鎖交呼叫端,檔頭)。 |
| verifyNoteStockChain | deps, rows | 套用後之連鎖斷言(本套件可驗者):筆記之記錄 syncHash＝現行 md 之同步雜湊(下輪同步不報內容變更)、knowledgeChangedAt 未被寫 |
| readNoteStockLedger | file, [opt], [opt.since], [opt.at], [opt.allowBad] | 讀處置帳(JSONL;抓取套件之帳協定):本模組之列(筆記列、筆記之待判列),排除回退列與已被回退者;檔案不存在回空陣列 |
| rollbackNoteStockFix | deps, rows, [opt], [opt.at], [opt.ledgerFile], [opt.acceptCurrent] | 回退:依帳逆序還原(筆記列:逐單位之回退防護——rollbackNoteRow;待判列:只動同一登錄——使用者其後之裁示、他次登錄不被改寫);無衝突者附寫回退列 |
| taxonomyStatus | deps, [opt] | 分類法狀態預覽(唯讀):已套用版本、現行版本、本次將排入之工作與守門、各工作之待處理篇數與預估 AI 呼叫數 |
| requeueCategory | deps, category, [opt] | 排入重判:現行清單內之類別,其筆記由 AI 依現行清單重判(如 guide 措辭或類別定義改了而清單未變) |
| proposalsOf | notes, [opt] | 類別提案之彙整(純函數;維運與巡檢共用):筆記之 categoryRaw 依篇數降冪、同篇數者依碼元序 |
| categoryProposals | stores, [opt] | 類別提案:彙整筆記之 categoryRaw(模型給之清單外類別) |
| syncNotes | deps, [opt] | 掃描筆記內容變更並同步回記錄(雜湊不同者先過筆記標準;檔頭) |
| createNoteRestoreGate | deps | 建立還原筆記之標準閘 |
| mapContentSections | body, fn | 只對內容章(與 H1 所在之開頭段)套用 fn;非內容章(來源章與下游投影之章)原樣。來源章與投影章止於一級標題,其後由一級標題起之段落算內容、亦套用 |
| noteFixOf | md, [record], [ctx] | 一篇筆記之存量確定性修正 |
| reviveFailedDocs | stores, cfg, cfg.match, cfg.nowIso, [cfg.apply] | 重開 summarize-failed 之文件(依 match 篩選;預設預演) |
| ingestNotes | deps, deps.stores, deps.dirs, deps.clock, deps.domain, deps.identity, [deps.stamp], items | 批次將人工／代理撰寫之知識筆記寫入庫(md 檔＋notes 索引＋docs 同步登記為 noted), |
| notesByProvenance | deps, deps.stores, [cond], [cond.stamp], [cond.stage], [cond.provider], [cond.seat], [cond.since], [cond.until], [cond.history] | 依產出鏈選件(純讀;檔頭) |
| benchAdmitNoteItem | item, o, o.domain, o.doc, o.material, o.count, [o.chars], [o.format] | 評分用之納入閘:與正式新進閘同一組函數、同一順序——正規化與硬性欄位、數字紮根(gateNoteItem;逐條移除後仍成立)→ |
| summarizeBenchRoleOf | id | 依 id 取角色 |
| runSummarizeBench | roleId, opt | 摘要之 AI 能力評分(單一角色;判準、分頁、失敗與停測、回傳形狀見核心之 runBench) |
| planSummarizeBench | roleId, [opt] | 評分之準備(不呼叫 AI):驗題組、建 domain、分頁、組各頁提示詞並算指紋(核心之 planBench) |
| parseSummarizeBenchArgs | argv | 解析 --role 並取出其餘參數(其餘參數交核心逐角色解析;--role 缺值、重複、不認得即拋;all 時給 --cases 或角色專屬參數即拋) |
| runSummarizeBenchCli | argv, [inject], [inject.aiAdapter], [inject.log] | 命令列主流程:解析 --role → 各角色之準備期檢核(全部角色皆過才開始)→ 依序交核心之 runBenchCli(逐回進度檔、報表、--board 評比表)。 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-knowledge-summarize
```

#### Example:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-knowledge-summarize/blob/master/g.mjs)]
```alias
import fs from 'fs'
import * as WKnowledgeSummarize from './src/WKnowledgeSummarize.mjs'


let { createKnowledgeSummarize } = WKnowledgeSummarize


let test = async () => {
    let ms = []

    //workDir, 知識庫根目錄(唯一必填): db/log/state/knowledge/tmp 等皆由此展開, 筆記 md 寫入 knowledge/notes
    let workDir = './_test_knowledge_summarize'
    fs.rmSync(workDir, { recursive: true, force: true })

    //docs, 模擬抓取套件交出之 raw 文件(status 為 raw, 正文在 text), 實務上由 w-knowledge-capture 寫入同一個 workDir
    let rawDoc = (id, title, text) => {
        return {
            id,
            url: `https://example.com/post/${id}`,
            title,
            text,
            status: 'raw',
            sourceName: '範例天文部落格',
            sourceTier: 1,
            collectedAt: '2026-09-01T00:00:00+08:00',
            rawAt: '2026-09-01T00:00:00+08:00',
            textFrom: 'full',
        }
    }
    let docs = [
        rawDoc('d1', '黑洞吸積盤之輻射機制', '黑洞吸積盤中的氣體因摩擦而加熱，並以 X 射線輻射出重力位能。觀測者可由光譜線的輪廓推估盤的內緣位置與黑洞自旋。'.repeat(4)),
        rawDoc('d2', '系外行星大氣之光譜分析', '行星凌星時，恆星光線穿過行星大氣，不同波長被吸收的程度不同，由穿越光譜即可推估大氣成分與雲層高度。'.repeat(4)),
        rawDoc('d3', 'Weekly Roundup', '本週貼文彙整，內容為各篇文章之連結與標題。'.repeat(8)),
    ]

    //aiAdapter, AI 調度層替身(cfg.aiAdapter 為正當擴充口): 依提示詞之角色作答, 預篩攔下彙整貼文, 摘要逐篇給合格項目, 離線可跑
    let calls = { triage: 0, summarize: 0 }
    let titlesOf = (prompt, re) => [...prompt.matchAll(re)].map((m) => m[1])
    let answerOf = (prompt) => {
        if (/的預篩器/.test(prompt)) {
            calls.triage++
            return titlesOf(prompt, /^\d+\. 【(.+?)】/gm).map((t, i) => {
                let relevant = !/Roundup/.test(t)
                return { index: i + 1, relevant, reason: relevant ? '' : '彙整貼文' }
            })
        }
        if (/的萃取器。請閱讀/.test(prompt)) {
            calls.summarize++
            return titlesOf(prompt, /^--- 第\d+篇 ---\n標題：(.*)$/gm).map((t, i) => {
                return {
                    index: i + 1,
                    relevant: true,
                    reason: '',
                    title: t,
                    summary: `${t}之重點說明`,
                    key_points: ['機制之成因', '觀測之方法'],
                    concepts: ['天文觀測', '光譜分析'],
                    category: '方法與技術',
                    claim_type: '實證研究',
                    evidence_level: '中',
                    evidence_note: '單一研究',
                    caveats: ['適用範圍狹窄'],
                    sample_period: '未載明',
                    explore: [],
                }
            })
        }
        return []
    }
    let aiAdapter = {
        callJson: async (prompt, check, opt) => {
            let data = answerOf(prompt)
            let ok = typeof check !== 'function' || check(data) === true
            return { ok, data: ok ? data : null, error: ok ? '' : '替身形狀不合', providerId: ok ? String(opt?.spec?.use || 'stub') : '', attempts: 1, skipped: false }
        },
        drainStats: () => '無呼叫',
        aiUsageToday: () => ({ today: '', used: 0, byKey: {} }),
    }

    //flow, 總組裝: 內建設定/詞彙/提示詞/筆記標準/LMDB/鎖/日誌/執行摘要走預設, 只置換 AI 調度層
    let silent = { info: () => {}, warn: () => {}, error: () => {} }
    let flow = createKnowledgeSummarize({
        workDir,
        data: {
            vocab: { domain: '天文學' }, //主題範圍(選填), 提示詞之領域句據此限定, 未給即不限主題
        },
        aiAdapter,
        scheduleLimitMin: 60, //排程執行上限(分鐘), 整輪時間預算與鎖陳舊期限由此推導
        netGuard: null, //不探測本機網路(預設會探測 AI 供應商之端點)
        afterRun: false, //無收尾鉤子
        logFactory: () => silent, //靜音日誌(預設每輪寫 log/<day>/<stamp>-run.log)
    })

    //stores, 寫入 raw 文件(實務上由抓取套件寫入, 此處直接插入作為輸入)
    let stores = flow.openStores()
    await stores.docs.insertNew(docs)
    await flow.closeStores(stores)

    //run, 一輪: 預篩 → 摘要 → 重標 → 同步
    let r = await flow.run()
    ms.push({ round: `ok[${r.ok}], ` + r.stages.map((s) => `${s.name}[${s.status}]`).join(', ') })
    for (let s of r.stages) {
        ms.push({ [s.name]: s.result.summary })
    }

    //stores, 讀回結果(預篩攔下者轉 skip, 其餘成筆記轉 noted)
    stores = flow.openStores()
    let ds = await stores.docs.select()
    ms.push({ docs: ds.map((d) => `${d.title}｜${d.status}`).sort() })
    let ns = await stores.notes.select()
    ms.push({ notes: ns.map((n) => `${n.title}｜${n.category}｜${n.concepts.join('、')}`).sort() })
    await flow.closeStores(stores)
    ms.push({ calls })

    //clear
    fs.rmSync(workDir, { recursive: true, force: true })

    console.log('ms', ms)
    return ms
}
await test()
    .catch((err) => {
        console.log(err)
    })
// => ms [
//   { round: 'ok[true], 摘要[ok]' },
//   { '摘要': '處理 2、新知識 2、略過 0、線索 0（AI 1 次）｜預篩 3 篇放行 2（AI 1 次）' },
//   {
//     docs: [ 'Weekly Roundup｜skip', '系外行星大氣之光譜分析｜noted', '黑洞吸積盤之輻射機制｜noted' ]
//   },
//   {
//     notes: [ '系外行星大氣之光譜分析｜方法與技術｜天文觀測、光譜分析', '黑洞吸積盤之輻射機制｜方法與技術｜天文觀測、光譜分析' ]
//   },
//   { calls: { triage: 1, summarize: 1 } }
// ]
```

---

## 用法

最小範例:以替身置換 AI 調度層(`cfg.aiAdapter`),不連網、不呼叫真 AI 即可跑完一輪。實際使用請照第 3 節〈快速開始〉(內建席位需 opencode CLI,見第 2 節);勿直接改本範例執行——它寫入示範資料,末行會刪除整個 `workDir`。較完整之離線示範見上方 Installation 之 Example。

```js
import fs from 'fs'
import * as WKnowledgeSummarize from 'w-knowledge-summarize/src/WKnowledgeSummarize.mjs'

let workDir = './_demo_knowledge_summarize' //知識庫根目錄(唯一必填)
let title = '黑洞吸積盤之輻射機制'
let text = '黑洞吸積盤中的氣體因摩擦而加熱，並以 X 射線輻射出重力位能。觀測者可由光譜線的輪廓推估盤的內緣位置與黑洞自旋。'.repeat(4)

//AI 調度層替身: 預篩一律放行, 摘要回一則合格項目(概念須 2～6 個)
let note = { index: 1, relevant: true, reason: '', title, summary: `${title}之重點說明`, key_points: ['機制之成因', '觀測之方法'], concepts: ['天文觀測', '光譜分析'], category: '方法與技術', claim_type: '實證研究', evidence_level: '中', evidence_note: '單一研究', caveats: ['適用範圍狹窄'], sample_period: '未載明', explore: [] }
let aiAdapter = {
    callJson: async (prompt, check) => {
        let data = /的預篩器/.test(prompt) ? [{ index: 1, relevant: true, reason: '' }] : [note]
        let ok = typeof check !== 'function' || check(data) === true
        return { ok, data: ok ? data : null, error: '', providerId: 'stub', attempts: 1, skipped: false }
    },
    drainStats: () => '無呼叫',
    aiUsageToday: () => ({ today: '', used: 0, byKey: {} }),
}

let flow = WKnowledgeSummarize.createKnowledgeSummarize({ workDir, aiAdapter, scheduleLimitMin: 60, netGuard: null })

//輸入: 抓取套件交出之 raw 文件(此處直接寫入)
let stores = flow.openStores()
await stores.docs.insertNew([{ id: 'd1', url: 'https://example.com/post/d1', title, text, status: 'raw', textFrom: 'article', sourceName: '範例天文部落格', sourceTier: 1, collectedAt: '2026-09-01T00:00:00+08:00', rawAt: '2026-09-01T00:00:00+08:00' }])
await flow.closeStores(stores)

let report = await flow.run() //一輪: 預篩 → 摘要 → 重標 → 同步

stores = flow.openStores()
let notes = await stores.notes.select()
await flow.closeStores(stores)
console.log(report.ok, notes.map((n) => `${n.title}｜${n.category}`))

fs.rmSync(workDir, { recursive: true, force: true }) //清掉示範用之目錄
// => (日誌行之後) true [ '黑洞吸積盤之輻射機制｜方法與技術' ]
```

---

## 概述

通用知識摘要:把抓取套件交出之文章(`docs` 中 `status:'raw'` 者)先預篩、再摘要成結構化之知識筆記(md＋記錄),分類法變更時自動重標既有筆記,並偵測使用者對筆記之修改、同步回記錄供下游重判。

- **領域中立**:預設不綁任何主題。主題範圍、知識庫稱呼、分類法、內容類型與證據等級之清單、提示詞之領域句、最高證據等級之要件,全由使用方給。
- **逐層可覆寫**:設定、詞彙、提示詞、domain、子階段與動作鏈、AI 調度層、儲存皆有預設,使用方只給要改的部分。
- **自成一體**:本套件只 import 自己的檔案、`package.json` 所列套件,以及抓取套件(經單一匯入點 `src/core/capturePackage.mjs`);原始碼在 `src/`,下文所列檔案路徑(`core/…`、`stages/…`、`createKnowledgeSummarize.mjs` 等)皆相對 `src/`(測試輔助件在 `test/tools/`,隨 npm 包發布供下游取用)。

---

## 1. 一輪做什麼

`flow.run()` 依序跑四個子階段(`cfg.stageOpts` 之鍵):

| 子階段 | 鍵 | 做什麼 | 呼叫 AI |
|---|---|---|---|
| 預篩 | `triage` | 未預篩之 raw 文件以「標題＋開頭片段(長文另附中段)」判是否含可長期複用之知識;明確無關者攔下(轉 `skip`,理由「預篩：…」),拿不準一律放行;失敗達上限亦放行(fail-open) | 是(席位 `summarize.triage.ai`,未設即 `summarize.ai`) |
| 摘要 | `summarize` | 已放行之文件依字數打包成批,AI 逐篇萃取欄位與待探索線索 → 納入閘(正規化、硬性欄位、數字紮根)→ 組 md 筆記 → 落地前再驗筆記標準 → 寫 md、入 `notes`、文件轉 `noted`;判非知識者轉 `skip` 但仍收線索 | 是(`summarize.ai`) |
| 重標 | `retag` | 每輪以現行詞彙表同步分類法狀態;改名者機械改寫、新增／退役之類別由 AI 重判落點類別之筆記;未宣告之移除只守門告警、資料不動 | 有工作時(`summarize.retag.ai`,未設即 `summarize.ai`) |
| 同步 | `sync` | 筆記 md 之標題／概念／一句話重點被改者,先過筆記標準(確定性修正、仍不合格者登錄待判),再同步回記錄並寫 `knowledgeChangedAt` | 否 |

文件狀態(值域屬抓取套件):本套件讀 `raw`,轉為 `noted`(已成筆記)、`skip`(預篩攔下、判非知識或素材壞了而不能換法重抓)或 `summarize-failed`(試滿 `maxTries` 仍做不出合格筆記;`reviveFailedDocs` 可重開)。素材壞了(亂碼、正文未載入、被截斷…)而抓取套件判可換法重抓者,退回抓取(狀態回 `new`)。

### 與上下游之介面

| 方向 | 內容 |
|---|---|
| 抓取 → 本套件 | `docs` 中 `status:'raw'` 之文件(正文在 `text`、取得方式在 `textFrom`、進入 raw 之時刻 `rawAt`);原文另存在 `docTexts`(唯讀,筆記標準之數字紮根以之為材料) |
| 本套件 → 抓取 | ①文件之狀態轉移與欄位:預篩判定 `triage`／`triagedAt`／`triageTries`、摘要 `summarizeTries`／`summarizeProviders`／`stdFeedback`／`lastError`、略過 `skipKind`／`skipReason`、成筆記 `noteSlug`／`notedAt`、素材退回之欄位(由抓取套件之 `refetchRequestOf` 決定);②**待探索線索**以抓取套件之 `saveClues` 寫入 `frontier`(知識文件 `doc:<id>`、略過文件 `skip:<id>`) |
| 本套件 → 下游 | ①**筆記記錄**(`notes`):`id`、`title`、`category`(清單外之原值存 `categoryRaw`)、`concepts`、`summary`、`claimType`、`evidenceLevel`、`caveats`、`samplePeriod`、`sourceUrl`、`sourceName`、`docId`、`sourceChars`／`processedChars`(截斷明示)、`file`、`createdAt`、`syncHash`、`stdFixes`;下游處理時刻之欄位 `relatedAt`、`extractedAt` 初值為空字串、由下游寫。②**筆記 md**:frontmatter 與章名、行首標籤為版型契約(「一句話重點」「品質與證據標注」「核心知識」「關鍵參數」「方法與步驟」「適用條件與限制」「利弊與取捨」「時效與機制相依」「爭議與反方觀點」「可驗證要點」「來源」);「關聯」「⚠ 衝突與反例」兩章由下游寫入,本套件不讀不寫(`NON_CONTENT_SECTIONS`)。下游讀版型一律取本套件之讀法件:`noteContentText`、`noteMaterialText`、`sectionBodyOf`、`sectionItemsOf`(條列章之項:「- 」「* 」起首之行)、`originalTitleOf`、`publishedOf`(來源章之「發布時間：」;「（未提供）」為空)、`evidenceNoteOf` |
| 變更之通知 | **跨套件一律以記錄欄為準**:分類已改 → `tagChangedAt`;內容已改 → `knowledgeChangedAt`。ctx 旗標 `notesTagChanged`(重標寫)、`notesChanged`(同步寫)為本輪篇數之累計,**只在同一條管線內**有效(下游段與本套件同一 `definePipeline` 時才讀得到) |
| 執行摘要 | run.json 中段名「摘要」之段,其 `sub` 為 `triage`／`summarize`／`retag`／`sync` 之 report;鍵之全集見 `SUMMARIZE_REPORT_KEYS`(`logContract.mjs`) |
| 日誌 | 外部巡檢所需之字樣與正則:`SUMMARIZE_LOG_KNOWN`(已知常態)、`SUMMARIZE_LOG_MUST_SEE`(一律須見)、`SUMMARIZE_LOG_PARSE`(run.json 缺時之退路);皆以實際日誌驗證 |
| 還原閘 | 下游把封存之筆記放回庫時,注入 `createNoteRestoreGate({ stores, vocab, clock })` 之 `{ check({ record, md }), hold(record, results) }`:check 回確定性修正後之 md、記錄 patch、各標準之判定與 `contentChanged`(內容章有變)／`titleChanged`(標題有變)兩旗標(與存量處置之帳列同義;已被下游消化者任一為真即須重設基準);hold 把仍不合格或未能判定者登錄待判 |
| 筆記之刪除與還原 | 由下游之維運執行(刪除連帶撤邊、封存;還原自封存整份放回):本套件不提供刪除,亦不重組被還原之筆記內容——還原時之內容判定與修正一律經上列還原閘 |

---

## 2. 安裝與執行環境

```
npm i w-knowledge-summarize
```

需 Node.js 24 以上(wsemi 之要求)。

依賴套件(`dependencies`,隨本套件一併安裝):w-knowledge-capture、wsemi。

| 外部程式 | 用途 | 沒有時 |
|---|---|---|
| opencode CLI | 預設 AI 席位(免費模型,免金鑰) | 各段之 AI 呼叫失敗:預篩失敗達上限即放行、摘要記 tries(達上限轉 `summarize-failed`) |

金鑰(付費或 REST 供應商)放 `<workDir>/.env`(或 `cfg.envFile`),不寫在設定裡。與抓取套件共用同一個 LMDB(`<workDir>/db`,庫名 `knowledge`)時,集合名一致即可,不必遷移。

---

## 3. 快速開始

```js
import * as W from 'w-knowledge-summarize/src/WKnowledgeSummarize.mjs'

const flow = W.createKnowledgeSummarize({
    workDir: 'd:/my-kb', //唯一必填(與抓取套件同一個 workDir:讀其 docs)
    data: {
        vocab: { kbLabel: '天文學知識庫', domain: '天文學' }, //皆選填;未給 domain 即不限主題
    },
    scheduleLimitMin: 60, //每輪時間上限(分),據以推導整輪預算與鎖之陳舊期限
})
const report = await flow.run()
console.log(report.ok, report.summaryFile) //筆記寫入 d:/my-kb/knowledge/notes
```

`createKnowledgeSummarize` 回傳 `{ run, openStores, closeStores, info }`:`run` 跑一輪;`openStores`／`closeStores` 給維運工具開關集合;`info()` 揭露生效之目錄、設定、時鐘、AI 調度層、domain(與管線同一份)、去重身分、詞彙、時間預算與集合名。

**設定錯誤一律在建構期拋錯**:`cfg` 與設定(`ai`、`summarize`、`capture`)之不認得鍵、型別或值域不合、詞彙表不合規格、注入之 domain 缺成員、啟用之功能缺 domain 成員或判定小組席位、AI 席位引用不存在之條目 id、時區無效、樣式無法編譯——都不會靜默改用預設。

---

## 4. 覆寫點一覽

| 層 | cfg 鍵 | 預設 |
|---|---|---|
| 路徑 | `workDir`(必填)、`dirs`(逐鍵:`db`、`log`、`tmp`、`state`、`knowledge`、`notes`) | `<workDir>/db` 等;筆記 `<workDir>/knowledge/notes`(不隨 `knowledge` 之覆寫移動) |
| 管線名 | `name`(日誌之管道名與執行摘要 `run.json` 之 `name`;非空字串) | `'知識摘要'` |
| 時鐘 | `timeZone`(IANA 時區)、`clock`(整組置換) | `'Asia/Taipei'` |
| 語言 | `lang`(BCP 47 代碼;抓取套件之 `resolveLocale`):提示詞之輸出語言句(三個內建 domain 與速報 domain)、筆記標準 SS3 之適用(只有繁體中文有字形標準——其餘語言掃描逐篇列「不適用」、納入閘、存量處置與內容同步不轉字形)、概念標籤跨文字系統註記之保留方向(中文保留漢字半、其餘保留非漢字半)、概念鍵之繁簡折疊(中文才折)、筆記 slug 之字元政策。每輪依賴 `deps.locale` 與 `info().locale` 為解析後之語言設定;domain 工廠收 `opt.locale`,摘要 domain 帶 `locale` 成員(注入者須與 `lang` 同一語言) | `'zh-TW'` |
| 設定 | `ai`、`summarize`、`capture`(組逐層合併,見 §5) | `core/summarizeSettings.mjs` |
| 資料 | `data.vocab`(見 §6) | 中立之預設詞彙 |
| 提示詞 | `prompts.{triage,summarize,faith,repair,retag}`(見 §7) | 內建通用提示詞 |
| domain | `domains.{triage,summarize,retag}`(整組置換;見 §7);摘要 domain 之 `contract`(產物契約:欄位、組裝、適用之標準;見 §9) | 內建三工廠(摘要為筆記契約;另有速報 `createDigestDomain`) |
| 子階段 | `stageOpts.<鍵>`(各子階段之 opt,含動作鏈 `tap`;`triage`／`summarize`／`retag` 之 `reserveMs`;契約欄位 `enabled:false` 停用、`when(ctx)` 條件執行,每個子階段皆收——停用者 report 為 `{ detail:{ disabled:true } }`)或 `stages`(整組自訂,與 `stageOpts` 擇一) | 四個內建子階段 |
| AI | `aiAdapter`(整組置換)、`aiOptions`(內建調度層之建構選項:`providerPick`、`exes`、`persistStore`、`usageCounter`;抓取套件之 `AI_OPTIONS_KEYS`)、`envFile`、`aiWorkspace` | 內建調度層(抓取套件之 `createAiAdapter`) |
| 儲存 | `lmdb`:`WOrm`、`path`、`db`、`cls`(集合名);`cores`;`dedup` | w-orm-lmdb、`<workDir>/db`、`'knowledge'` |
| 時間與鎖 | `scheduleLimitMin`、`deadlineMs`、`lockStaleMs`、`lock` | 預算 50 分、鎖 `<workDir>/tmp/run.lock` |
| 其他 | `conceptFold`(繁簡折疊;與抓取套件同一單例)、`netGuard`(本機網路判斷;`null` 不判斷)、`logFactory`、`afterRun`(收尾鉤子) | 內建 |

可用鍵之全集在 `createKnowledgeSummarize.mjs` 之 `CFG_KEYS`、`DATA_KEYS`、`PROMPT_KEYS`、`COLLECTION_KEYS`。

**相對路徑之基準各鍵不同**:`envFile` 以 `workDir` 為基準;`lock`(字串)與 `aiWorkspace` 以執行時之 cwd 為基準。`info()` 回報的是解析後之絕對路徑。

**集合**:`docs`、`docTexts`(唯讀)、`frontier`、`notes`、`holds`(待判登錄);`cfg.cores` 給 `true` 或集合名才唯讀加開 `cores`(下游之核心集合:擠在一個標籤之多概念以「各段皆為既有概念」為拆分條件,既有概念另含核心之概念)。

---

## 5. 設定(`ai`／`summarize`／`capture`)

**合併規則**:**組**(物件)逐鍵遞迴合併——給了的鍵取代預設、其餘沿用;**葉**(席位物件、樣式陣列)整個取代、不逐層合併。完整鍵、型別與註解以 `core/summarizeSettings.mjs` 為準(`SUMMARIZE_DEFAULT`／`SUMMARIZE_SCHEMA`／`SUMMARIZE_AI_DEFAULT`／`SUMMARIZE_AI_SCHEMA`;合併與型別規則取自抓取套件,兩套件同一份)。

```js
createKnowledgeSummarize({
    workDir,
    summarize: {
        rounds: 8,                                              //只改所給之鍵
        triage: { docsPerCall: 40 },                            //巢狀組逐層合併:其餘 triage 鍵沿用預設
        ai: { use: 'oc:opencode/big-pickle' },                  //葉(席位)整個取代:不與預設之 fallback 合併
    },
    ai: { parallel: 2 },
})
```

| 組 | 鍵 | 預設 | 意義 |
|---|---|---|---|
| `summarize` | `rounds`／`docsPerCall` | 6／3 | 摘要容量＝`rounds`×`ai.parallel`×`docsPerCall`(54 篇/輪) |
| | `charsPerDoc` | 6000 | 每篇送 AI 之字數;每批字數上限＝`docsPerCall`×本值,依字數打包,單篇逾上限者獨佔一批並截至上限(截斷明示) |
| | `yieldRate` | 0.5 | 產出率估計值(`capacity.notesOut` 供下游之容量檢核;取偏高) |
| | `ai` | 見 §8 | 摘要席位(修補呼叫同席) |
| `summarize.triage` | `enabled` | true | 預篩;停用時摘要不看 `triage` 欄 |
| | `rounds`／`docsPerCall`／`charsPerDoc` | 2／20／400 | 預篩容量＝`rounds`×`ai.parallel`×`docsPerCall`(120 篇/輪);每篇片段字數 |
| | `maxTries`／`passRate` | 2／0.5 | 失敗幾次即放行;放行率估計值(容量自洽檢核用) |
| | `ai` | null | 預篩席位;null＝沿用 `summarize.ai` |
| `summarize.refetch` | `patterns`／`max` | `[]`／1 | 素材問題之追加樣式(接在內建之後)／同一篇至多退回抓取幾次(0＝停用) |
| `summarize.retag` | `perRun`／`notesPerCall`／`mechanicalPerRun` | 60／20／500 | AI 每輪至多重判篇數／每次呼叫篇數／機械改名每輪上限 |
| | `ai` | null | 重標席位;null＝沿用 `summarize.ai` |
| `summarize.standards` | `triageConfirm` | `{ enabled:false, ai:{ first:null, third:null } }` | 預篩攔下之第二席確認(預篩席即另一票,故無 second) |
| | `faithCheck` | `{ enabled:false, maxTries:3, ai:{ first, second, third } }` | 筆記忠實性覆核之判定小組(first、second 必填) |
| | `repair` | `{ enabled:false }` | 欄位定向修補呼叫(未過閘者先依原文修補一次) |
| | `scanEachRun` | false | 每輪結束掃一次可確定性判定之標準(大庫耗時) |
| `ai` | 抓取套件之 `AI_SCHEMA` 各鍵 | 同抓取套件 | `timeoutMs`、`maxRetries`、`cooldownMs`、`providerTimeouts`、`extraProviders`、`pools`、`providerLimits` |
| | `healthStreak` | **3** | 供應商健康降序:同一條目連續幾次整組皆敗即降至鏈尾(抓取套件預設 0＝不開;摘要為呼叫量最大之工作) |
| | `parallel` | 3 | 同時併發之 AI 呼叫數(預篩、摘要、重標各批共用) |
| `capture` | 抓取套件之設定 | 同抓取套件 | 交抓取套件驗;本套件只用素材退回抓取之欄位與 raw 進料上界 |

**字數類之取值**(`summarize.charsPerDoc`、`summarize.triage.charsPerDoc`,及直接使用內建 domain 工廠時之 `createSummarizeDomain`／`createDigestDomain` 的 `summarizeCharsPerDoc`、`createTriageDomain` 的 `triageCharsPerDoc`／`longDocChars`、`buildPrompt` 的 `budgets[i]`):有效值為 1～4294967295 之整數(domain 工廠之 opt 與 `budgets[i]` 亦收其十進位數字字串,如 `'400'`)。`cfg.summarize` 之設定給了非正整數(含 `Infinity`、字串)啟動期拋錯;domain 工廠之 opt 與 `budgets[i]` 給了非預期值(`Infinity`、`'0x10'`、`new Number(n)` 等包裝物件、逾 4294967295 者、`0`、負數、非整數、非數字)視為未給、改用預設(`budgets[i]` 無效則用該 domain 之 `summarizeCharsPerDoc`)。**`Infinity` 不再等於「不截斷」**(舊版經 `Number.MAX_VALUE` 實際不截斷);需「幾乎不截斷」者請給足夠大之有限值,如 `4294967295`。

**容量自洽(啟動期警告)**:抓取(raw 進料上界,取抓取套件之 `captureCapacityOf`)→ 預篩 → 摘要,每關每輪容量須 ≥ 該關之進料上界;只警告「進料 > 容量」。已開啟之判定小組其兩席首選同家且無不同家之第三席者,亦於啟動期警告(兩票恆為同一供應者,永遠判不成)。推導值在 `settings.capacity`(`summarizeCapacityOf`)。名額由 `cfg.stageOpts` 覆寫者以覆寫後之值計;抓取之進料不設上限者寫「不限」。

**功能之建構期檢核**:預篩確認、修補、忠實性覆核所需之席位與 domain 成員,以設定加 `cfg.stageOpts` 之有效值判:由選項開啟而有缺者於建構時拋,由選項關閉、或所屬子階段停用者不檢。給了 `cfg.stages`(自組)者只依設定判。

**席位之形狀**:`{ use, fallback?, timeoutMs?, minAttemptMs?, budgetMs? }`——`use` 為條目 id、`fallback` 為條目 id 之陣列、數值鍵為正數(毫秒),其他鍵拋錯(規則取自抓取套件之 `seatProblem`)。可為 null 者只有 `triage.ai`、`retag.ai`(null＝沿用 `summarize.ai`)與判定小組各席;`summarize.ai` 不得為 null。

---

## 6. 資料(`cfg.data.vocab`)

`cfg.data` 只收 `vocab`。詞彙表**整鍵替換**(給 `categories` 就整組換),唯 `guide` 逐欄回退預設;不認得之鍵拋錯。與他段共用一份詞彙表者,以 `pickSummarizeVocab(vocab)` 取本套件所讀之鍵。

**生效之詞彙表只有一份**:注入 `cfg.domains` 者取其 `vocab`,預篩、摘要、重標、同步、存量處置、符合度掃描與 `info().vocab` 皆用之;沒有注入者用 `cfg.data.vocab`。兩處皆給而內容不同者建構時拋錯,並列出不同之鍵。直接給子階段之 domain(`stageOpts.<子階段>.domain`)屬自組,不比對。

| 鍵 | 預設 | 說明 |
|---|---|---|
| `domain`、`kbLabel` | `''` | 主題範圍(提示詞之範圍句;空＝不限)、知識庫稱呼(與抓取套件共用之鍵) |
| `conceptRenames`、`conceptAliases` | `{}` | 概念鍵之改名與別名(與抓取套件同一折疊) |
| `categories`／`fallbackCategory` | 9 類中立類別／`'其他'` | 分類清單(提示詞之單選清單);清單外之類別落 `fallbackCategory`(須在清單內) |
| `categoryRenames`／`categoryRetire`／`categoryHints` | `{}`／`[]`／`{}` | 分類法變更之宣告:改名(機械改寫)、退役(AI 依現行清單重判)、新增類別之重判範圍關鍵詞 |
| `claimTypes`／`evidenceLevels` | 6 種內容類型／`['高','中','低']` | 品質標注之清單(證據等級由高至低) |
| `claimTypeRenames`／`evidenceLevelRenames` | `{}` | 內容類型／證據等級改名之機械對照 |
| `guide` | 中立句 | 提示詞之領域句,三段:`triage`(預篩之判斷對象、排除與放行清單…)、`summarize`(萃取對象、相關性判準、證據等級定義、品質疑慮例…)、`faith`(忠實性判準之條件詞 `scope` 與誇大例 `overclaim`);欄位見 `SUMMARIZE_GUIDE_FIELDS` |
| `evidenceRule` | `null`(**不啟用**) | 最高證據等級之要件 `{ subject, check, strict:[樣式], loose:[樣式], alt?:[樣式] }`:最高級而 caveat 明確自承無此要件(嚴式)→ 降一級;只涉及而未明確(寬式)→ 未能判定。最高級之定義為「A 或 B」者,以 `alt` 給另一種合格證據 B 之樣式:證據說明(品質章「證據等級：高（…）」之括號內文)或 caveats 有一句(以逗號、句號等切分)命中 `alt` 即判合格、不降級——否定、展望與「只是資料來源」之句由樣式自行排除:全句不含否定與展望詞、關鍵詞之前不含「非」、關鍵詞之後接結果類名詞(例:`'^(?!.*(?:未\|無\|不\|待\|需\|可能))(?:(?!非).)*真實世界數據(?:之)?(?:結果\|分析\|佐證)'`)。未給 `alt` 者規則指紋不變。預設不啟用(最高級之定義因領域而異,通用規則會系統性誤判) |

---

## 7. 提示詞(三層覆寫)

輸出契約(欄位、格式、驗證、md 版型)固定;覆寫的是「怎麼問」。

1. **`vocab.guide` 逐句**:填回自己調校過之領域句即可逐字重現自己的提示詞,輸出契約仍隨套件演進。
2. **`cfg.prompts` 整個提示詞函數**:收原參數＋末參數 `ctx:{ kbLabel, domain, vocab, defaultPrompt }`(`defaultPrompt` 為內建提示詞函數,可包裝而不必重寫):

   ```js
   createKnowledgeSummarize({
       workDir,
       prompts: {
           triage: (docs, ctx) => `${ctx.defaultPrompt(docs)}\n（補充：…）`,
           summarize: (docs, conceptVocab, o, ctx) => ctx.defaultPrompt(docs, conceptVocab, o),
           faith: (input, ctx) => ctx.defaultPrompt(input),
           repair: (input, ctx) => ctx.defaultPrompt(input),
           retag: (items, o, ctx) => ctx.defaultPrompt(items, o),
       },
   })
   ```
   回傳非空字串之外者於組提示詞時拋錯(該批落帳為批次例外)。
3. **`cfg.domains` 整組 domain**:`{ triage?, summarize?, retag? }`,須具備內建 domain 之全部成員(建議以 `createSummarizeDomain({ vocab, prompts })` 等工廠之產物展開後覆寫),其 `vocab` 須為 `resolveSummarizeVocab` 之產物。摘要 domain 之 `buildFaithCheckPrompt`、`buildRepairPrompt` 為選填,缺之則對應功能不可開啟(開啟即建構期拋錯)。同一 domain 不可同時給 `cfg.prompts` 之對應提示詞(注入者整組置換內建者,提示詞覆寫會靜默失效——給了即拋)。`buildPrompt`、`buildRepairPrompt`、`buildFaithCheckPrompt` 可回傳 Promise(各段皆等待;組字所費時間計入本輪時間預算);其餘成員須同步。評分(§13)只收同步之提示詞。

**生效之 domain 只有一份**:`info().domains` 即每輪 `deps.domains`;維運工具(人工匯入、評分)取 `info().domains` 即與管線同一套提示詞。子階段之 `opt.domain` 仍可另給(屬自組)。

---

## 8. AI 調度

- **預設席位全為免費模型**:`summarize.ai = { use: 'oc:opencode/mimo-v2.6-flash-free', fallback: ['oc:opencode/big-pickle'] }`;預篩、重標未設即沿用;判定小組預設關閉。付費家請自行加在 `fallback` 尾端。免費模型之目錄會隨供應方變動,實際可用之條目以 `opencode models` 之輸出為準。
- 席位不在 `ai` 段:各子階段於 `callJson` 之 `callOpt.spec` 給(席位清單 `summarizeSeatsOf`、顯示名 `SUMMARIZE_SEAT_LABELS`;啟動期交調度層之 `validateSeats` 檢核,不可解析即拋)。判定小組之組成(兩組:預篩確認 SS5、忠實性覆核 SS14;成員、必填、投票組合、是否開啟)以 `summarizePanelsOf(settings)` 取——席位檢核工具與啟動期之同家警告同讀這一份,呼叫端不另寫。
- **逐次截斷放行**:陣列輸出之呼叫點(預篩、預篩確認、摘要、重標)每次給 `acceptTruncated:true`——輸出被截斷時收前段完整項目,未涵蓋者記 tries 留佇列(部分接受);物件輸出之修補與忠實性覆核不給。建構期不開,故同一調度實例給多個工作共用時互不影響。
- **避開**:摘要之末次重試給 `avoid`(曾對本批文件產出不合格結果之供應者);避開後無條目則不避。
- **扣保留之 AI 呼叫**:預篩、預篩確認(SS5)、摘要、修補、忠實性覆核(SS14)、重標之每次呼叫一律經抓取套件之 `reservedAiCallOf`——送出前以該席位一次呼叫之估計進門(抓取套件之 `captureCallMsOf`;重標固定 5 分;未給保留時預篩與摘要為 0),遞補鏈內(主席失敗後之嘗試之間)以續派門檻 min(進門門檻, 席位 `minAttemptMs` ?? 60 秒)判停,`budgetMs`＝整輪剩餘−保留;重標之本輪 AI 名額用盡併入判停。守門閘:預篩與摘要取抓取套件之 `stageReserveGateOf`(保留為 0 時只看整輪是否逾期),重標維持 `reserveOf`(恆以 5 分為門檻)。整輪已逾期時每次送出前即不送出(同調度層之略過,不記失敗)。覆寫之 `callAI` 收到之 `callOpt` 鍵與以往相同;判定小組之呼叫次數(`confirmCalls`、`faithCalls`)只計確實送出者。
- **免費池額度**(`ai.pools`)、**健康降序**(`ai.healthStreak`,預設 3)、**能力預篩**(`ai.providerLimits` 逐條目上限;內建調度層另計條目與 kind 之固有上限):事件各以 WARN 一行寫入當輪日誌(「供應商額度：」「供應商健康：」「供應商能力：」;注入 `cfg.aiAdapter` 時不接)。
- **失敗預覽**:內建調度層之失敗形狀帶 `preview`(模型回覆之前 120 字),批次失敗之 WARN 附之。
- **斷網不計**:本機網路判斷器(預設依 `capture.network` 建立;`cfg.netGuard` 置換、`null` 不判斷)確認不通時,整鏈皆敗之呼叫回 `skipped`——該批中止、不記 tries。
- **整組置換**:`cfg.aiAdapter` 給一個具 `callJson(prompt, check, { spec, budgetMs?, shouldStop?, avoid?, acceptTruncated? })` 之物件,回傳 `{ ok, data, error, providerId, attempts, skipped, preview?, truncated? }`;`validateSeats`、`drainStats`、`aiUsageToday` 選用。多工作共用調度狀態(冷卻、健康、用量)時,注入同一個實例。
- CLI 型條目讀取哪些檔由 CLI 決定(會讀工作目錄上層之指示檔);要量不受其影響之能力,把 `aiWorkspace` 放在沒有這些檔之目錄樹。

---

## 9. 擴充點

| 要做的事 | 作法 |
|---|---|
| 改某一環之行為 | `cfg.stageOpts.<triage|summarize>.tap`:對動作鏈之錨點 before／after／replace(預篩:`settleTriage`;摘要:`saveClues`、`skipGate`、`renderNote`、`gateNote`、`persistNote`、`markDoc`);重標與同步無動作鏈(給 tap 即拋) |
| 換筆記版型 | `stageOpts.summarize.tap.renderNote.replace`,或注入摘要 domain 之 `renderNoteBody` |
| 換產物(不是筆記) | 摘要 domain 之 `contract = { kind, fields, buildNote(item, doc, { notesDir, nowIso, chars }) → { record, md\|null, text? }, standards }`:`fields` 為 AI 項目之欄位 schema(`required`／`type`／`maxChars`／`maxItems`;納入閘以 SS2 判)、`buildNote` 組記錄(與 md,無 md 者給 `text` 供 SS3／SS4 判)、`standards` 為落地前以筆記標準判之子集。內建 `createSummarizeDomain` 之契約即現行筆記(`noteContractOf`;`limits` 可加欄位上限);速報 `createDigestDomain({ shortMax, longMax, tolerance })` 為第二實例(§15) |
| 自己落地 | `stageOpts.summarize.sink({ record, md, doc, ctx })`(取代寫 md 與入庫;回 `{ id }` 者作文件回鏈之 slug;既有產物之判定仍以 `notes`) |
| 預篩後自己選文 | `stageOpts.triage.rank(docs, { ctx })` 回要留者(docs＝已放行待摘要之文件);未入選者攔下(`skipReason`「預篩：未入選」)、report 計 `ranked`／`rankSkipped` |
| 關掉某子階段／條件執行 | `stageOpts.<子階段>.enabled:false`(report 為 `{ detail:{ disabled:true } }`)、`when(ctx)`;每個子階段皆收(抓取套件之 `stageFields`) |
| 換掉整條管線 | `cfg.stages` 給 `[{ name, run(ctx) }]`(與 `stageOpts` 擇一);可用匯出之子階段工廠自組,依賴一律走 `ctx.deps` |
| 換掉動作鏈或子階段序列 | `stageTriage`、`stageSummarize` 之 `chain`;`createSummarizeObject` 之 `stages`。給了之後不起作用之選項見 §11 |
| 他總組裝共用摘要件 | `createSummarizeRuntime(cfg, settings, { vocab, prompts, domains })`:資料、詞彙、折疊、素材樣式、domain 與其檢核、去重身分、網路判斷——與本套件之總組裝同一份;集合鍵 `SUMMARIZE_STORE_KEYS`、目錄 `SUMMARIZE_DIRS` |
| 他工作以判定小組判定 AI 標準 | `runPanelPage({ local, buildPrompt, shufflePrefix, call, seats, votesOf, stages?, same?, secondOf?, ballotOf?, decideOf?, needThirdOf?, thirdStop? })`(`core/standards/panelRun.mjs`):提示詞先組後叫、第一、二席並行(第二席項序依前綴與鍵之雜湊打亂、編號不變)、前兩席任一中止即整頁中止、未成立而可成立者只送第三席、逐項 `decidePanel`;回 `{ decisions, byIndex, calls, stopped, undecided }`。opt-in(皆未給即預設骨架):`secondOf(local)` 第二席所見之子集(回空即不叫)、`ballotOf(x, a, b)` 該項之前兩票、`decideOf(x, votes)`／`needThirdOf(x, votes)` 以項為參數之裁定與是否叫第三席、`thirdStop`(`PANEL_THIRD_STOP.PAGE` 預設:第三席中止整頁丟棄;`ITEMS`:只使送第三席之項不判、其餘照回,`undecided` 列其編號)。呼叫結果之正規化(`{ ok, data, providerId, stop }`)、分頁、跨頁合成與裁定後之衍生欄位由呼叫端;本套件之忠實性覆核 `runFaithCheck` 即以之執行;下游以 opt-in 給自己的票組與裁定 |
| 他工作讀判定小組一席之回覆 | `votesByIndexOf(items, { voteOf, seen?, same? })`(`core/standards/panelVotes.mjs`):一席回覆之各項(各帶 `index`)→ `Map(編號 → 票)`,供 `runPanelPage` 之 `votesOf` 取用。編號只收整數之數字(字串、布林、陣列、小數之項不採);`seen`(編號之 `Set` 或 `(編號) => Boolean`)限本席所見之項;`voteOf(項, 編號)` 回明確之票、`PANEL_UNSURE` 或 `null`(不合格＝缺票);同編號而兩票不同者作廢為缺票,`same(a, b)` 自定兩票(皆為物件時)是否相同,未給者內容相同即相同。單票之裁決值與理由以 `verdictFieldsOf(項)` 取得:只收字串,裁決值去頭尾空白並轉小寫、理由壓成單行,非字串者為空字串;須附理由之裁決其最少字數為 `VERDICT_MIN_REASON`(10)。本套件之預篩確認與忠實性覆核皆以之讀票 |
| 保留時間給後段 | `cfg.stageOpts.<triage｜summarize｜retag>.reserveMs`(毫秒數或 `(ctx) => 毫秒數`)。預篩(含第二席確認)、摘要(含修補、忠實性覆核)、重標三段皆扣保留:保留 > 0 時開工前與每輪(wave)開工前須「扣保留後剩餘 ≥ 該席位一次呼叫之估計」(鏈首家之單次逾時:席位 `timeoutMs` → `ai.providerTimeouts[use]` → `ai.extraProviders` 該條目自帶 `timeoutMs` → `ai.timeoutMs` → 300000),不足則少做幾輪(不縮 `rounds`／`docsPerCall`)、文件原樣留池待下輪,report `detail.deferred:true`,日誌寫明;每次 AI 呼叫以「剩餘−保留」封頂;修補與覆核不足時本批不套用、不記次。重標之開工門檻仍為 5 分。他總組裝亦可於每輪依賴給 `deps.reserveMs`(同形;`opt.reserveMs` 未給時三段同取),自組之管線與預設管線一體適用;保留未給則預篩與摘要行為不變 |
| 換儲存 | `cfg.lmdb.WOrm` 給相容之 ORM 建構函數 |
| 收尾通知／巡檢 | `cfg.afterRun({ report, summaryFile, log, deps })`(管線之外、摘要之後;失敗只記 WARN) |

---

## 10. 執行輸出

| 檔案 | 內容 |
|---|---|
| `<log>/<日>/<時間戳>-run.start.json` | 開工標記(本輪上限之宣告);取鎖之前寫入 |
| `<log>/<日>/<時間戳>-run.log` | 本輪日誌 |
| `<log>/<日>/<時間戳>-<n>-run.{start.json,log,json}` | 同一秒內另一輪(含因鎖被占用而未執行者)之同組檔案,`n` 自 2 起;依檔名找最近一輪者須收此形 |
| `<log>/<日>/<時間戳>-run.json` | 結構化摘要(管線名預設「知識摘要」〔`cfg.name` 可覆寫〕、段「摘要」與四個子階段之 report、AI 實績) |
| `<notes>/<slug>.md` | 知識筆記 |
| `<notes>/<slug>.md.orphan-<時刻>` | 摘要落地或人工匯入時同名之檔已存在而沒有筆記記錄指向它者,改名保留於此(不讀取、不自動刪除);見 §11〈改寫與新建筆記 md〉 |
| `<state>/taxonomy.json` | 分類法狀態(已套用之版本、重標工作、守門、md 待修補) |
| `<state>/note-sync.json` | 筆記同步之掃描水位;上次讀不到或寫回前被改動之筆記 id 列於 `retryIds`,下次不看修改時刻必讀 |
| `<state>/note-sync-open.jsonl` | 筆記同步進行中之待續列;正常結束即刪,留著者為上次中斷,下次據以續作 |
| `<處置帳>.note-apply.json`、`<處置帳>.note-rollback.json` | 存量處置之套用、回退進行中之標記;正常完成即刪,留著者以同一計畫(回退為同一批帳列)再執行一次即完成 |

**筆記之產出鏈(`produced`)**:每次本套件落筆記(新建與改寫)即於記錄追加一筆產出紀錄,供「出問題時依輪次、席位、實際成交條目、提示詞版本定位、成批重處理或移除」:

| 位置 | 內容 |
|---|---|
| 記錄 `produced` | 最後一筆:`{ v:1, stamp, stage, seat, provider, promptFp?, pkg, at }`——`stamp` 為該輪 `run.json` 之 `stamp`(輪次外之維運呼叫為 `null`);`stage` 為 `summarize`(摘要新建)、`ingest`(人工匯入)、`retag`(分類法重標之 AI 重判)、`standards-fix`(重標之機械改名與 categoryRaw 採納、同步修正、存量處置);`seat` 為設定路徑(`summarize.ai`;重標席未設即沿用);`provider` 為**該次呼叫實際成交之條目**(遞補時為遞補者,非席位之主席);不呼叫 AI 之寫入(機械改名、確定性修正、人工匯入)`seat`／`provider` 同時為 `null`;`promptFp` 為該角色之提示詞指紋(與評分之 `promptFp` 同一算法,算不出者省略);`pkg` 為 `名稱@版本`;`at` 為寫入時刻 |
| 記錄 `producedHistory`／`producedHistoryDropped` | 每次寫入追加一筆(含最後一筆),至多 50 筆,超出捨最舊並累計捨去數 |
| md front matter | 只加純量鍵 `produced_stamp`、`produced_stage`、`produced_provider`(值為 `null` 者省略;物件不入 front matter);僅供人與檔案搜尋,查詢以記錄為準 |
| 文件記錄 `triageVotes` | 預篩確認小組(`summarize.standards.triageConfirm`)做成決定者:`[{ seat, provider, verdict }]` |

成交條目未知者(覆寫之 `callAI` 未回 `providerId`)不寫產出鏈,筆記照寫;舊記錄不回填。依之選件見〈維運 API〉之 `notesByProvenance`。

段之摘要為固定格式(對外契約;`summarizeSummaryOf`):`處理 N、新知識 N、略過 N、線索 N（AI N 次）`,其後依序附(>0 才附)預篩、素材退回、長文截斷、重標、內容變更、標準修正、忠實性覆核、修補、入待判、同步標準修正、確認席關閉、預篩確認(SS5 開啟時:`預篩確認 N 篇（兩席攔下 N、推翻放行 N、不一致放行 N、留待下輪 N）`;預篩段之「放行」只計預篩席放行者)等段;有子階段失敗時改為通用摘要並列出失敗者;摘要子階段停用而沒有處理篇數者亦為通用摘要。

---

## 11. 維運 API

皆為具名匯出;**寫入者由呼叫端負責取執行鎖(與管線互斥)、備份與同意**。

| 函數 | 寫入 | 做什麼 |
|---|---|---|
| `listHolds(holds, { status, object, std, owner })`、`overdueHolds(rows, nowIso)`(抓取套件) | 否 | 待判登錄(鍵 `<物件>:<id>:<標準>`)之列表與逾期者——待判登錄為四工作同一機制,其件屬抓取套件(經其主入口取用);本套件之筆記待判之期限為 `noteHoldDeadlineOf`(`NOTE_HOLD_DEADLINE_DAYS` 天) |
| `requestRetry(holds, id, { at })`、`waiveHold(holds, id, { by, ruling, at })`(抓取套件) | 是 | 使用者處置待判:要求重試(由負責之子階段下輪執行)／豁免(須記裁示者與內容) |
| `reviveFailedDocs(stores, { match, nowIso, apply })` | apply 時 | `summarize-failed` 之文件重開回待摘要(原文自另存回填、tries 歸零;預設預演) |
| `ingestNotes({ stores, dirs, clock, domain, identity }, items)` | 是 | 人工／代理撰寫之筆記入庫(與管線同一組裝與納入閘;`domain`、`identity` 取 `info()`);記產出鏈(`seat`／`provider` 為 `null`);回 `{ added, dup, bad, messages }`,已有筆記者略過並計 `dup` |
| `syncNotes({ stores, dirs, clock, log, vocab }, { all, ids, nowMs, stamp })` | 是 | 筆記內容變更之掃描(同步子階段之同一實作);確定性修正有寫回者記產出鏈(`stamp` 輪次外不給＝`null`);屬性區塊讀不到或不完整之 md 略過並列明(見下) |
| `notesByProvenance({ stores }, { stamp, stage, provider, seat, since, until, history })` | 否 | 依產出鏈選件:回 `[{ slug, produced }]`(依 slug 升冪)。條件皆選填、為「且」;`stamp`／`seat`／`provider` 給 `null` 選該欄為 `null` 者;`since`／`until`(帶時差,見下)以時刻比對 `produced.at`(含邊界;已存之 `at` 不帶時差者有時刻條件時不符);預設只比對最後一筆,`history: true` 比對 `producedHistory` 任一筆(回傳符合之最近一筆);無產出鏈之舊記錄不出現;條件不合(含第二參數非一般物件、`since` 晚於 `until`)即拋。選出後之重處理走既有路徑(重摘要、稽核撤出) |
| `taxonomyStatus({ stores, dirs, vocab, settings }, { nowIso })` | 否 | 分類法狀態預覽(若現在跑會排哪些工作) |
| `requeueCategory({ dirs, vocab }, category, { nowIso })`、`categoryProposals(stores)` | 是／否 | 排入某類別之重判／清單外類別之提案彙整 |
| `createNoteRestoreGate({ stores, vocab, clock })` | 否(hold 登錄待判) | 還原筆記之標準閘(§1 介面) |

**決定範圍、上限與寫入目標之參數**:下表之鍵給了而無效即拋(`invalid <名稱>: must be <種類>`,訊息不含傳入之值),先於任何讀寫與任何 AI 呼叫;未給(`undefined`、`null`)用預設。整數收十進位數字字串(`limit: '1'` 即 1)。`opt` 本身給了而非一般物件亦拋。`stds`、`ids`、`only` 之空陣列為「一項都不選」(不處理任何筆記、不判任何標準);要全部者不給該鍵。

| 入口 | 鍵 |
|---|---|
| `planNoteStockFix` | `stds`、`ids`(非空字串之陣列;任一為空陣列即回空計畫,不讀 md)、`limit`(正整數)、`material`(布林) |
| `applyNoteStockFix`、`rollbackNoteStockFix` | `ledgerFile`(非空字串) |
| `readNoteStockLedger` | `at`(非空字串) |
| `noteFixOf`、`checkNote` | `ctx.stds`;`ctx.only`(非空字串之陣列) |
| `auditSummarizeStandards` | `only`(非空字串之陣列)、`maxIds`(非負整數)、`material`(布林) |
| `syncNotes` | `all`(布林)、`ids`(非空字串之陣列)、`nowMs`(非負數) |
| `taxonomyStatus` | 設定之 `summarize.retag.notesPerCall`(正整數) |
| `proposalsOf`、`categoryProposals` | `top`(正整數)、`samples`(非負整數) |
| `conceptVocabulary`、`suggestConceptRenames` | `limit`(正整數);`minSuffix`(整數) |
| `stageTriage` | `docsPerBatch`、`parallel`、`maxTries`(正整數)、`rounds`(非負整數)、`enabled`、`confirm`(布林)、`rank`(函數)、`statuses` |
| `stageSummarize` | `docsPerBatch`、`parallel`、`maxTries`(正整數)、`rounds`(非負整數)、`enabled`、`requireTriage`、`packByChars`、`repair`、`faithCheck`(布林)、`clueTypes`(陣列)、`triesField`(非空字串)、`sink`(函數)、`statuses` |
| `stageRetag` | `batch`(正整數)、`perRun`、`mechanicalPerRun`(非負整數)、`enabled`(布林)、`store`(具 `load`、`save` 函數) |
| `stageSync` | `enabled`(布林) |
| `createSummarizeObject` | `stages`(判準同 `cfg.stages`)、`triage`／`summarize`／`retag`／`sync`(物件;停用者給 `{ enabled:false }`) |
| `createDigestDomain`、`createMaterialPolicy` | `shortMax`、`longMax`(正整數)、`tolerance`(≥1);`max`(非負整數) |
| `runAiBatchStage` | `batchSize`、`parallel`(正整數)、`rounds`(非負整數);三鍵皆必填,未給亦拋,訊息為「runAiBatchStage 需要 cfg.<鍵> …」 |

`statuses` 為 `{ pending, failed }`,值為非空字串,含他鍵即拋。子階段之 `opt`(含 `cfg.stageOpts`)於建構時驗;同一上限改由設定給者(`summarize`、`ai.parallel`),於該段開工前以同一判準再驗(訊息之名稱為設定路徑)。設定內之開關(`summarize.triage.enabled`、`summarize.standards` 下 `triageConfirm`、`faithCheck`、`repair` 之 `enabled`)須為布林,`'true'`、`1` 即拋;設定路徑上任一節給了而非一般物件亦拋,並指出該節(如 `invalid settings.summarize.standards: …`)。

**自組動作鏈或子階段者**:`stageTriage` 給了 `chain` 時,`tap` 不起作用;`stageSummarize` 給了 `chain` 時,`tap`、`clueTypes`、`sink` 不起作用;`createSummarizeObject` 給了 `stages` 時,`triage`／`summarize`／`retag`／`sync` 與平鋪之子階段選項皆不起作用,只有 `name`、`onError`、`when` 等階段契約欄位照用。不起作用之選項仍於建構時驗,給了而無效即拋。

**設定檔與選項之差異**:設定檔(`cfg.summarize` 等,經 `resolveSummarizeSettings`)之整數只收數值,給 `'5'` 即拋;直接給函數或子階段之選項另收十進位數字字串,`'5'` 即 5。

**不認得之鍵**:下列入口之 `opt` 含表列以外之鍵即拋(訊息列出可用鍵;值為 `undefined` 者亦算),先於任何讀寫,例如 `planNoteStockFix(deps, { limt: 1 })` 不會處置全部筆記。

| 入口 | 可用鍵 |
|---|---|
| `planNoteStockFix` | `stds`、`ids`、`limit`、`material`、`at` |
| `applyNoteStockFix` | `at`、`ledgerFile`、`stamp` |
| `rollbackNoteStockFix` | `at`、`ledgerFile`、`acceptCurrent` |
| `readNoteStockLedger` | `since`、`at`、`allowBad` |
| `auditSummarizeStandards` | `only`、`material`、`maxIds`、`onNote` |
| `syncNotes` | `all`、`ids`、`nowMs`、`stamp` |
| `notesByProvenance`(第二參數) | `stamp`、`stage`、`provider`、`seat`、`since`、`until`、`history` |

**屬性區塊(frontmatter)讀不到之筆記 md**:檔首之 BOM 於讀檔時去除,寫回者不帶 BOM。屬性區塊讀不到、沒有 `title` 鍵、`concepts` 或 `caveats` 有列而不是 `["甲", "乙"]` 之形式(如分行之清單、元素未以雙引號包住),或本文起首另有一段屬性區塊者,不改寫該 md,也不以其空值覆寫記錄之標題與概念;修好該檔檔首後照常處理。屬性區塊之終止列須為整列之 `---`(其後只許空白);`concepts: []` 為清空概念。判定為 `mdFrontProblemOf(md)`(`md` 為 `readMd` 之產物;回問題之說明,無問題回空字串),下游自行寫回筆記 md 之前可用同一函數。

| 路徑 | 處置 |
|---|---|
| 筆記同步 | 該篇略過;回傳附 `frontMissing`(篇數)與 `frontMissingSample`(至多三篇之「id：說明」),子階段記 WARN 並於 `detail.frontMissing` 計數 |
| 存量處置 | 預演列入 `unfixable`(未違反任何標準者亦列);套用時,預演即讀不到者登錄待判,預演時正常而套用時才讀不到者列入 `errors`;連鎖斷言列入 `problems`;回退列入 `conflicts` |
| 分類法重標 | 記錄之分類照改,md 記改寫失敗,下輪再試 |
| 還原閘 | `check` 回一項 SS2 違反,記錄 patch 為空 |

**改寫與新建筆記 md**:寫回既有之 md(筆記同步、存量處置之套用與回退、分類法重標)前重讀全文,與本次讀到者不同即不寫,留待下次以現況處置,使用者於執行期間所存之內容不被覆寫。屬性區塊只改本次要改之鍵,其餘各列(使用者或他工具所加之屬性、清單、註解)逐字保留。列明之處:筆記同步回傳附 `mdChanged`(篇數)與 `mdChangedSample`(至多三個 id)並記 WARN;存量處置列入 `errors`;重標計入 `mdFailed`。摘要新建筆記時,同名之檔已存在而沒有筆記記錄指向它者,先改名為 `<原檔名>.orphan-<時刻>` 再寫新檔,記 WARN 並於報告計 `mdOrphaned`,內容由使用者檢視後併回或刪除;有他篇筆記之記錄指向它、或改名失敗者不寫,該篇記為失敗、文件留待下輪。人工匯入同此:有筆記記錄者略過(計 `dup`),沒有記錄指向者改名保留後寫新檔,於 `messages` 列明。

**使用者已改而尚未同步之筆記**:存量處置之套用與回退、還原閘照改 md 與記錄之其他欄位,但不寫記錄之標題、概念、重點與同步雜湊,下一次同步仍會報該次編修為內容變更。

**中斷後重跑**:人工匯入、筆記同步、存量處置之套用與回退、分類法重標於任一步失敗或行程中止後,再執行一次(套用用同一計畫,回退用同一批帳列)即完成;未交付之結果(`applied`、`notes`、`changedIds` 等)於完成之那一次列出,可能與前次重複,不會遺漏。續作失敗之筆記列入 `errors`,帳列留待下次。

**時刻字串須帶時差**(與抓取套件同一判準):只收 `YYYY-MM-DDTHH:mm:ss[.sss]` 加 `Z` 或 `±hh:mm`,給了而不合即拋、先於任何寫入,同一輸入之結果與主機時區無關。適用:`applyNoteStockFix` 之 `opt.at`、`planNoteStockFix`／`applyNoteStockFix`／`rollbackNoteStockFix` 未給 `opt.at` 時所取之 `deps.clock.iso8()`(回 `undefined`、`null`、空字串者取現在,其餘同判準)、`readNoteStockLedger` 之 `since`、`notesByProvenance` 之 `since`／`until`、`syncNotes`(含 `stageSync`)之 `deps.clock.iso8()`(未開 `holds` 亦驗)、待判登錄(`putDocHold`、`escalateDocHolds`、`syncNoteHolds`、`putRetagHold`、`noteHoldDeadlineOf`,及還原閘之 `hold`)需登錄時之時刻、抓取套件之 `overdueHolds` 之 `nowIso`(必給)、自訂 `cfg.clock` 之 `iso8()`(建構期驗)。直接組子階段(不經總組裝)者,自備之 `deps.clock` 同判準。只寫入而不解讀之時刻不驗:`reviveFailedDocs`、`taxonomyStatus`、`requeueCategory` 之 `nowIso`,`planNoteStockFix`、`rollbackNoteStockFix` 之 `opt.at`。

---

## 12. 檢定標準

`SUMMARIZE_STANDARDS`(`standards/registry.mjs`)一條一列:對象與入口、判定類別、能證明／不能證明、執行處(`檔案:函數`,同一標準之各寫入入口皆列)、是否可存量掃描。程式判定之筆記標準(SS2／SS3／SS4／SS6／SS11)之標題與版本取自 `NOTE_STANDARDS`(判定改變即升版)。

| id | 標準 | 類別 | 存量掃描 |
|---|---|---|---|
| SS1 | AI 輸出之結構與涵蓋(JSON 陣列、逐篇一項;未涵蓋者留待下輪) | 程式 | 否(產出當下驗) |
| SS2 | 筆記欄位齊全與型別(標題、一句話重點、核心知識、概念個數、清單內之內容類型與證據等級、無空白列) | 程式 | 是 |
| SS3 | 正體(簡體專用字、同形誤用、誤用詞為 0) | 程式 | 是 |
| SS4 | 數字紮根:筆記之數字皆見於原文(原文不可得記未能判定) | 程式 | 是 |
| SS5 | 屬本知識庫範疇(預篩攔下須第二席確認;摘要以全文再判) | AI | 只計待確認(見 §13) |
| SS6 | 概念標籤之形式(無計數尾碼、一標籤一概念、無跨文字括號) | 程式 | 是 |
| SS7 | 素材問題退回抓取換法重抓,不以壞素材判非知識 | 程式＋AI | 否 |
| SS8 | 長文截斷明示(不靜默截斷) | 程式 | 否(明示之取捨) |
| SS9 | 分類在清單內;分類法變更觸發重標 | 程式＋AI | 只計重標待判(見 §13) |
| SS11 | 最高證據等級與「明確自承無 {check}」不並存——**規則屬安裝方**(`vocab.evidenceRule`;未給判不適用) | 程式 | 是(報告附規則指紋 `fp`) |
| SS14 | 筆記忠實於原文(寫入前由判定小組覆核;預設關) | AI | 只計待判(見 §13) |

(SS10、SS12、SS13 不存在;新標準另取新號。)

- **新進即受標準**:摘要之納入閘、修補後重閘、人工匯入、筆記同步、還原筆記、存量處置與掃描呼叫**同一判定**(`checkNote`;輸入為落地形態之 md 與記錄)——掃描之結果即現行標準下存量之真實違反數。未達標準之新進者不納入、附回饋重摘,逾次登錄待判(`<物件>:<id>:<標準>`)。
- **存量掃描(唯讀)**:`auditSummarizeStandards({ stores, vocab }, { only, material, maxIds })` → 逐標準之總量、合格／不合格／未能判定／不適用／已豁免與 id;AI 標準(SS5、SS9、SS14)只計待判(`ai.<標準>.open／waived`;來源集合未給者為 `null`,不報為零)。`vocab` 給了須為 `resolveSummarizeVocab` 之產物(否則拋)。**管線每輪掃描**:`summarize.standards.scanEachRun: true`(預設關;大庫耗時)——管線之後、執行摘要之前掃 SS2／SS3／SS4／SS6／SS11,計數入 `run.json` 之 `standards`(本輪已逾時間預算者略過,失敗只留 WARN)。
- **存量處置**:`planNoteStockFix(deps, { stds, ids, limit, material })`(預演,不寫;`stds` 為處置之標準,SS4 須原文——範圍含 SS4 才讀;md 讀不到者列於 `unread`)→ `applyNoteStockFix`(逐篇以現值重算再寫:先記存量處置帳 `stock-fix.jsonl`〔抓取套件之帳協定,四工作與宿主同一本帳〕,再原子寫 md,最後以一次寫入更新記錄並回驗;修不了者〔未修之標準,與有修正而仍有殘留者——擠標籤未拆之段、SS3 轉正體會改分群鍵而不改之概念、讀不到來源章而不動之本文;後者之 `detail` 為不改之理由〕以抓取套件之存量待判件登錄待判,故套用後重掃之不合格＝修不了者;套用當下已合格或筆記已不在者不登錄,列入 `stale`;失敗之件逐件隔離、記 `{ id, object, error }`)→ `verifyNoteStockChain`(套用後之連鎖斷言:記錄之同步雜湊＝現行 md、未寫 `knowledgeChangedAt`、待判已登錄)→ `rollbackNoteStockFix`(依帳逆序回退;讀帳 `readNoteStockLedger` 遇無法解析之列即拒,`allowBad` 才略過;帳上已回退、已作廢、已接受現值之列與重複給者不再處置,列於 `skipped`;回退之 `titleChanged` 取帳列所記;回退＝撤銷該次處置之效果:帳列記該次所改之單位〔front 之鍵、章前文字、各章、來源章與投影章之後由一級標題起之段落〕,逐單位三態——其後被改動者報 `conflicts` 不覆寫、他單位照回,下游之投影章與使用者新增之章不動,`acceptCurrent` 記取代列)。修法即新進閘之同一確定性修正(`noteFixOf`:SS2 壞行、SS3 正體、SS4 移除原文沒有之數字〔須原文〕、SS6 拆擠標籤〔各段皆既有概念才拆〕、SS11 嚴式命中降一級)。**寫入者由呼叫端負責取執行鎖、備份與同意**;不碰下游(回傳 `applied` 之 `titleChanged`／`contentChanged`／`consumed`／`conceptKeys` 供呼叫端連鎖)。
- **使用者豁免**:待判之 `waiveHold(holds, id, { by, ruling })`(抓取套件);掃描把「不合格／未能判定而有豁免」計為已豁免並逐一列出——豁免是裁示,不是合格。
- **下游共用 SS11 之判準**:`noTopEvidenceOf({ caveats, evidence }, rule)`——caveats 有一則命中嚴式或寬式、且證據說明與 caveats 皆無另一種合格證據之肯定陳述 → true(與最高級之筆記判不合格或未能判定同一條件);規則未給或停用、caveats 空或非陣列 → false;規則為不合規格之設定即拋(不靜默當成停用)。

---

## 13. 免費 AI 能力評分(五角色;核心為抓取套件之 benchKit)

量的是本套件五個 AI 呼叫點在**正式提示詞與正式輸出契約**下之判斷品質;角色以抓取套件之角色化核心(`defineBenchRole`／`runBench`／`runBenchCli`)定義,逐案判準、停測、報表與評比表與其他套件之角色同一套。每頁之逐次呼叫選項與正式呼叫一致(預篩／摘要／重標為陣列輸出,逐次 `acceptTruncated:true`;修補／覆核不給)。

| 角色(`--role`) | 對應標準 | 一頁 | 類別(應然) | 內建題組 |
|---|---|---|---|---|
| `triage` 預篩 | SS5 | 20 案 | 放行／攔下 | `bench/cases/triage-generic.json`(16 案) |
| `summarize` 摘要 | SS5(全文再判)＋新進閘 | 依字數打包(≤3 篇、每篇 6,000 字單位) | 非知識／筆記過閘／筆記不過閘 | `summarize-generic.json`(15 案) |
| `repair` 修補 | SS2＋SS4 | 1 案 | 修好／未修好(以正式納入閘複驗) | `repair-generic.json`(15 案) |
| `faith` 忠實性 | SS14 | 10 案 | 忠實／不忠實 | `faith-generic.json`(15 案) |
| `retag` 重標 | SS9 | 同一焦點(新增／退役／排入之類別)、至多 20 案 | 改歸之類別 | `retag-generic.json`(16 案) |

```
node src/bench/cli.mjs [--role <triage|summarize|repair|faith|retag|all>] [--models <id,…>|free] [--cases <題組 json>] [--vocab <詞彙 json> [--vocab-pick]] [--runs 2] [--out <目錄>] [--env <金鑰檔>] [--timeout <毫秒>] [--concurrency <n>] [--tz <IANA 時區>] [--board <評比表 csv>]
```

- **`--role all`**(預設):依序跑五角色,各用內建通用題組;前面角色已停測之模型(限流、連續失敗)不再於後續角色受測。指定題組或角色專屬參數(`--batch`、`--docs-per-call`、`--chars-per-doc`)須配單一 `--role`。
- **計分**:每案呼叫 `runs` 回,**各回之類別皆等於應然才算通過**(不以比率放行);保留題分列;合契約率、平均耗時、呼叫失敗只列資訊。題組無網址與文獻,各案附 `why`;於任何呼叫之前以正式之 domain 組出提示詞並驗完。
- **自己的題組與詞彙**:`--cases` 給與內建同形之題組(SS5／SS14／SS9 之題組可直接用)、`--vocab` 給詞彙物件之 JSON(只收本套件之鍵,他鍵拋錯;與他段共用一份詞彙表者加 `--vocab-pick`——以 `pickSummarizeVocab` 取子集、子集寫入 `--out` 之 `summarize-vocab-<時間戳>.json` 並以之評分;最高證據等級之要件與忠實性之領域句一併填回)——即以自己的正式提示詞量自己的題組。程式呼叫:`runSummarizeBench(role, { models, cases, runs, aiAdapter, vocab, ... })`、`planSummarizeBench(role, opt)`(只備題、不呼叫 AI)、`runSummarizeBenchCli(argv)`。
- **評比表 `模型評比.csv`**(套件根):`--board 模型評比.csv` 產生與更新,一角色一模型一列;本次覆蓋同角色同模型之舊列,**停測或有未呼叫回合者不寫**。欄位含「AI 工作目錄」:CLI 型模型會讀該目錄上層之指示檔(§8),**量通用能力時 `--out` 放在任何專案之外**(AI 工作目錄＝`<out>/ai-workspace`,結束即刪)。各列之「評比時間」「提示詞指紋」可辨批次與所用之提示詞:指紋與現行提示詞之指紋(`planSummarizeBench(role, opt).promptFp`)不同之列為舊提示詞所評,以同角色同模型重評即覆蓋。
- **免費額度**:opencode 免費模型有每日額度(UTC 0 時重置)。`--role all` 一次全量每模型每回 26 次呼叫(8 模型 × 2 回 ≈ 416 次),可能逾當日額度——撞額度之模型以逾時停測、該角色不寫入評比表,隔日以 `--role <角色> --models <id>` 補跑。分數會浮動(每案只跑 `runs` 回),據以換席位前宜重跑確認。
- **報表**:`<out>/<角色>-bench-<時間戳>` 之逐模型 CSV、逐案 CSV、Markdown、JSON;逐回進度 `.progress.jsonl`(中途被終止也留得下)。

---

## 14. 測試

在套件根執行(`package.json` 之 scripts 為 `test` 與 `deploy`):

```
npm test                                                        # mocha --parallel "test/*.test.mjs" --timeout 180000
node <mocha 路徑>/bin/mocha.js --timeout 180000 test/<檔名>      # 單檔
```

| 層 | 檔案 | 內容 |
|---|---|---|
| 核心與設定 | `unit-core`、`unit-settings`、`unit-vocab`、`unit-evidence`、`unit-ai-batch`、`unit-summarize-numbers` | 本套件之核心件、設定與詞彙之逐鍵檢核、證據規則、批次 AI 機制、數字紮根之量級與數字寫法 |
| 模組 | `unit-summarize-{standards,panel-votes,domain,stores,holds,faith,repair,stages,round-notes,round-notes-list,retag,sync,ops}` | 筆記標準與納入閘、判定小組一席回覆之讀法、提示詞與 domain、筆記組裝與分類法、待判、忠實性覆核、修補、各子階段、一輪內筆記集合之讀取次數與提示詞不變、維運 |
| 時間(保留) | `unit-summarize-{reserve,reserve-gate,reserved-call}` | 預篩、第二席確認、摘要、修補、忠實性覆核扣保留給後段之時間(開工前與每輪開工前守門、呼叫以「剩餘−保留」封頂、不足時文件留池、保留未給行為不變;以注入之虛擬時鐘同步)；取值器,與所依之抓取套件一次呼叫之估計、守門閘;六站經抓取套件 `reservedAiCallOf` 之接線(逐次進門、遞補鏈內之續派門檻、覆寫之 `callAI` 之鍵、覆核第一席同步拋出不呼叫第二席;接縫一案以真調度層與本機假端點驗遞補是否派出;重標之接線案在 `unit-summarize-retag`) |
| 中斷與改檔 | `unit-summarize-{interrupt,interrupt-retag}`、`unit-summarize-note-file` | 存量套用、回退、筆記同步、重標:逐一使每個磁碟或集合動作拋錯、或行程於該處中止,再執行一次之結果與一次做完者相同,其間使用者之改動不被覆寫(注入工具取自抓取套件之 `test/tools/faultKit.mjs`、情境 `test/tools/faultScenes.mjs`);寫回前之全文核對、同名檔之改名保留 |
| 檢定標準 | `unit-summarize-{registry,audit,stockfix}` | 標準之登記(執行處之檔與函數存在、版本單一來源)、存量掃描(與新進閘同一判定、豁免、AI 標準只計待判、真 LMDB)、存量處置(預演／套用／回驗／回退、處置帳) |
| 物件與組裝 | `unit-summarize-object`、`unit-summarize-assembly`、`unit-summarize-entry`、`unit-summarize-package` | 物件之子階段序列與固定格式摘要;總組裝之逐鍵檢核、domain 與提示詞、核心集合、網路判斷、去重身分、席位與調度層事件、保留時間;入口匯出;**套件邊界、依賴、發布面(不設 `exports` 與 `files`、`.npmignore`、`LICENSE`)、範例 `g.mjs` 離線可執行且 README 含其全文、發布內容不帶宿主之痕跡、預設領域中立、舊名、沿革與面向使用者之字樣**(判準取抓取套件之 `test/tools/historyMarks`,四套件同一份;不以名指下游之工作) |
| 時刻 | `unit-summarize-time-zone`、`unit-summarize-time-order` | 同一組輸入於 UTC、台北、紐約之子行程(`env.TZ`,斷言偏移已生效)結果相同:時刻判定不依主機時區(探針 `test/tools/timeZoneProbe.mjs`);各入口不帶時差即拋、不改寫資料之案在所屬模組之測試。取件與預篩確認依所指之時刻排先後,並掃描原始碼確認沒有以字面比時刻者 |
| 契約與流程 | `unit-summarize-log-contract`、`unit-flow-summarize`、`unit-summarize-contract`、`unit-summarize-material` | 日誌字樣、正則與 report 鍵對實際產出;真 LMDB 上兩輪之完整流程;筆記標準於各寫入入口之處置一致與還原閘之對外契約;素材退回抓取之往返 |
| 評分 | `unit-summarize-bench`、`api-summarize-bench-ai` | 評分角色與題組;真 AI(`WK_LIVE_AI=1` 才跑) |

- **固定埠**(≥8000、不隨機):8841 為無人監聽之埠(內建調度層之「整鏈皆敗」)、8842 為本機假 REST(截斷與失敗預覽)、8847 為本機假 REST(`unit-summarize-reserved-call` 之接縫案);8843～8846、8848～8849 保留。
- **暫存**:各測試自建 `test/_tmp/<名>-<pid>`,測完刪除。
- 測試中之 AI 一律為替身或本機假端點,不連外網、不燒額度。
- **跨工作之原案不在本套件重現,改以本套件一側之契約測試驗其介面**:`unit-summarize-contract`(筆記標準於各寫入入口之處置一致——最高證據等級之要件於新進、修補後重閘、同步、還原、存量處置與掃描,正體與概念標籤於修補後重閘、人工匯入、還原與掃描;還原閘之對外契約)、`unit-summarize-material`(素材退回抓取之往返;抓取之件經測試專用之橋接 `test/tools/captureForTest.mjs`,套件程式碼不 import);領域中立掃描共用之詞表取抓取套件之 `test/tools/domainTerms.mjs`(經 `test/tools/captureForTest.mjs`;四套件同一份,自檢在抓取套件之 `unit-domain-terms`)。本套件 `test/tools/stageKit.mjs` 之子階段 ctx(`bagCtx`:以 Map 為底之 get／set,旗標可斷言)為下游之段測試同一份(經其 `summarizeForTest` 取用);題組檔(`bench/cases/*.json`)之說明文字(頂層 `note` 與各案 `why`)與原始碼同受沿革守門,材料與應然不掃。

---

## 15. 收斂到特定主題

套件預設不限主題;要專注某一領域,只給資料與設定,不改程式。以天文學知識庫為例:

```js
createKnowledgeSummarize({
    workDir: 'd:/astro-kb',
    data: {
        vocab: {
            kbLabel: '天文學知識庫', domain: '天文學',
            categories: ['觀測方法', '儀器與資料', '理論模型', '數值模擬', '其他'],
            guide: {
                summarize: { caveatExamples: ['樣本數少', '單一觀測站', '未經獨立觀測'] },
                faith: { scope: '特定波段、觀測期間或天區', overclaim: '原文只有單次觀測，筆記寫成已獲獨立觀測證實' },
            },
            //最高證據等級須經獨立觀測:caveat 明確自承未經者降一級
            evidenceRule: { subject: '獨立觀測', check: '獨立觀測證實', strict: [{ p: '(?:未經|沒有|無)獨立觀測' }], loose: [{ p: '(?:未|無)[^；;。]{0,10}獨立觀測' }] },
        },
    },
    summarize: { rounds: 8 },
})
```

**整合進多工作之知識庫專案**(專案之設定檔頂層有 `ai`、`capture`、`summarize` 等段,各工作各佔一段):

- **設定**:專案之 `summarize` 段原樣給 `cfg.summarize`(鍵與型別見 §5);`ai` 段只挑本套件認得之鍵(`SUMMARIZE_AI_SCHEMA`)——供應商池等他工作之鍵會被拒收;`capture` 段原樣給 `cfg.capture`。
- **詞彙**:專案之詞彙表含他段之鍵時,以 `pickSummarizeVocab` 取子集;要逐字重現既有之提示詞,把既有之領域措辭填回 `guide`(含 `faith` 段),最高證據等級之要件填回 `evidenceRule`。
- **時間**:同一輪後段另有耗時之工作者,以 `cfg.stageOpts.<triage｜summarize｜retag>.reserveMs`(或其函數形式)保留其時間;他總組裝以自己之每輪依賴驅動本套件之物件者,於依賴給 `reserveMs` 一次即可(預篩、摘要、重標之 `opt.reserveMs` 未給時皆取之)——本套件不讀他工作之設定。時間不足是「少做幾輪」不是「縮容量」,巡檢以 `detail.deferred` 分辨時間不足與容量不足。
- **AI 調度**:多工作共用冷卻、健康與用量者,建一個調度實例以 `cfg.aiAdapter` 注入各工作(截斷放行為逐次給,共用不互相影響)。
- **共用一庫**:`lmdb.db`／`lmdb.cls` 對齊既有之庫名與集合名;既有庫有核心集合者給 `cores: true`。

**速報(digest)契約之零件庫用法**(宿主只要每篇一句話與一段摘要、自己落地、不要筆記 md 與分類):

```js
import { createKnowledgeSummarize, createDigestDomain } from 'w-knowledge-summarize/src/WKnowledgeSummarize.mjs'

const flow = createKnowledgeSummarize({
    workDir: 'd:/daily-brief',
    domains: { summarize: createDigestDomain({ shortMax: 60, longMax: 200, tolerance: 1.5 }) },   //產物契約:short／long、不落 md、落地前判 SS3／SS4
    summarize: { triage: { enabled: true }, docsPerCall: 5 },
    stageOpts: {
        triage: { rank: async (docs) => (await rankByTitle(docs)).slice(0, 10) },             //預篩放行者再由宿主選前 10 篇
        summarize: { sink: async ({ record, doc }) => { await sendTelegram(record); return { id: record.id } } },   //自己落地(不入庫、不寫檔)
        retag: { enabled: false }, sync: { enabled: false },
    },
})
await flow.run()   //文件 noted 並回鏈 record.id;未達契約(欄位逾上限×容差、簡體、原文沒有之數字)者不納入、附回饋下輪重摘
```

---

## Breaking changes

- **移除 `reserveFnOf`**(1.0.102 之後之版本):改用 w-knowledge-capture 之 `stageReserveFnOf(opt, 子階段名)`,參數、取值與錯誤相同。原始碼路徑 `src/core/stages/stageReserve.mjs` 一併移除。
- **`stageOpts.triage.enabled` 給了布林者,摘要是否只取已預篩放行者亦從之**(1.0.102 之後之版本):設定關閉預篩而由選項開啟者,摘要改為只取已放行者(修前連未經預篩者一併摘要);反之照舊不要求放行。`requireTriage` 給 `null` 視為未給。明給 `requireTriage` 之布林者從其給。
- **摘要子階段停用時,該輪之摘要句為通用摘要**(1.0.102 之後之版本):`summarizeSummaryOf` 於摘要之 `detail` 沒有處理篇數時回空字串(修前以 `undefined` 填入各數)。
- **存量處置之時刻**(1.0.102 之後之版本;§11):`planNoteStockFix`、`rollbackNoteStockFix` 之 `opt.at` 與 `applyNoteStockFix` 同一判準——須為帶時差之時刻字串,不合即拋、先於任何讀寫。`readNoteStockLedger` 給了 `since` 而帳內有時刻無法解析之列者改為拋並指名該列(修前略過該列);要略過者給 `allowBad: true`。
- **`syncNoteHolds` 只結案而不登錄時亦驗 `nowIso`**(1.0.102 之後之版本):須為帶時差之時刻字串,不合即拋、先於任何寫入。
- **取件與預篩確認之先後依時刻比較**(1.0.102 之後之版本):收錄時刻、預篩時刻以所指之時刻比先後,不依字面;時差寫法不一者之次序可能改變。收錄時刻缺或無法解析者排在同層之最後,預篩時刻缺或無法解析者最先確認。
- **摘要每輪只列出一次筆記集合**(1.0.102 之後之版本):概念詞彙表與既有概念以本輪首次需要時之全部筆記加上本段其後之寫入為準;同一輪內他處(人工同步、匯入、另一行程)新增或改寫者,下一輪才見於詞彙表(修前每批各讀一次)。
  - `tap`、`chain`、`sink` 另行增、改、刪筆記者,以 `ctx.deps.stores.notes` 之 `insertNew`、`patch`、`replace`、`del` 為之,其後各批之詞彙表即反映;經 `raw` 或自持之集合者,同他處之寫入。落地本篇之筆記不在此限:本輪之列表沒有該篇者,隨即重讀。
  - 文件是否已有筆記:本輪之列表、同 id 之記錄、該文件之 `noteSlug` 任一指得到而屬該文件者即是,皆取當下之記錄。他處於同一輪內為文件新增筆記而尚未寫回其 `noteSlug`,或把既有筆記改屬該文件者,下一輪才認得。
- **判定小組之回覆**(1.0.102 之後之版本;忠實性覆核、預篩確認與其評分):項編號只收整數之數字(修前亦收整數字串),理由只收字串。不採之項視為缺票,依既有之缺票處置。新增匯出 `votesByIndexOf`、`verdictFieldsOf`、`VERDICT_MIN_REASON`(§9)。
- **須搭配 w-knowledge-capture 1.0.112 以上**(1.0.102 之後之版本)。
- **生效之詞彙表只有一份**(1.0.101 之後之版本;§6):注入 `cfg.domains` 者,同步、存量處置、符合度掃描與 `info().vocab` 改用該 domain 之 `vocab`(修前用 `cfg.data.vocab`,未給即內建預設,納入閘收下之筆記會被同步與掃描判為不合格)。
  - `cfg.data.vocab` 與注入之 domain 之 `vocab` 內容不同,或注入之各 domain 之間不同者,建構時拋錯並列出不同之鍵(修前不報錯)。
  - 使用端:兩處交同一份詞彙表,或只由 domain 給、不給 `cfg.data.vocab`。內容相同者不受影響(鍵序不計)。
- **功能所需之席位與 domain 成員,以設定加 `cfg.stageOpts` 之有效值於建構時檢核**(1.0.101 之後之版本;§5):以 `stageOpts.triage.confirm`、`stageOpts.summarize.repair`、`stageOpts.summarize.faithCheck` 開啟而缺席位或成員者改為建構時拋(修前於該段第一次執行才失敗);反之,設定開啟而由選項關閉、或該子階段停用者不再被擋。
- **容量警告計入 `cfg.stageOpts` 覆寫之名額**(1.0.101 之後之版本):`triage`、`summarize` 之 `rounds`、`parallel`、`docsPerBatch` 由選項覆寫者,啟動期警告之有無與數字可能改變;抓取之進料不設上限(`sources.itemsPerSource: 0`)者警告寫「不限」。自行組裝者以 `summarizeCapacityOf(settings, { stageOpts })`、`summarizeWarningsOf(settings, { stageOpts })` 取同一值(`stageOpts` 另收抓取套件各子階段之名額);不給第二參數者照舊。
- **標準 SS4(數字紮根)升為第 2 版**(1.0.101 之後之版本):既有筆記之掃描結果可能改變,新進者依新判定修正或退回。
  - 改判為無依據:受檢為「5 億」「30%」而材料只有不帶該量級或百分比之「5」「30」者(材料之表頭、單位列有該字樣者仍有依據);緊接網址、DOI、arXiv 編號之後之中文內之數字(修前併入識別碼而不檢);材料只有「十分重要」「千萬別」「萬一」「萬分」、助動詞 May 者(修前當成 10、一千萬、一萬、5 月);受檢之科學記號(`3.2e-5`、`6.02 × 10²³`)材料沒有者(修前不檢)。
  - 改判為有依據:材料以小數逗號(`3,5 %`)、空白千分位(`1 234 567`)或科學記號書寫者。逾安全整數之整數逐字比對,`numberSet` 對其回傳數字串(修前為失去精度之數值)。
- **標準 SS3(正體)升為第 3 版**(1.0.101 之後之版本):沒有 md 之產物(自訂契約之 `text`)不再以原文標題判定;標題、概念、本文照檢。
- **使用者已改而尚未同步之筆記,存量處置與還原閘不改其同步欄位**(1.0.101 之後之版本;§11):修前以處置後之 md 更新同步雜湊,該次編修不再被報為內容變更。現在 md 與其他欄位照處置,記錄之標題、概念、重點與同步雜湊留給下一次同步。處置帳之該列多 `syncPending: true`。
- **改寫筆記 md 時,屬性區塊未改之各列逐字保留**(1.0.101 之後之版本;§11):修前不認得之鍵一律改寫成字串,如 `related: [a, b]` 成為 `related: "[a, b]"`,巢狀清單與註解遺失。已被舊版改寫者不自動還原。
- **存量處置之回退先讀處置帳**(1.0.101 之後之版本):已回退、已作廢、已接受現值之列與重複給者不再處置,列於回傳新增之 `skipped:[{ id, object, at, seq?, kind }]`(修前再還原一次,覆寫其後之處置)。處置帳讀不到(不存在者除外)時,套用與回退於寫入前即拋(修前逐篇列入 `errors`)。
- **`planNoteStockFix`、`rollbackNoteStockFix` 之 `opt.at`** 給了而非非空字串改為拋(1.0.101 之後之版本;修前略過而改取時鐘)。`planNoteStockFix` 之回傳多 `unread:[{ id, detail }]`,列明 md 讀不到而未能判定之筆記(修前不列)。
- **人工匯入中斷後可重跑**(1.0.101 之後之版本;§11):`ingestNotes` 遇同名之 md 而沒有筆記記錄指向它者,改名保留為 `.orphan-<時刻>` 後寫新檔並入庫(修前略過並計入 `dup`,須手動刪檔);有記錄者照舊略過。查不到檔案狀態(被占用、權限)者改為拋,該篇未寫任何東西(修前當成不存在而覆寫)。
- **取件順序之末位鍵為 id**(1.0.101 之後之版本):預篩、預篩確認與摘要之選取,其他排序依據(重試次數、來源層級、收錄時刻;確認為預篩時刻)皆同者依 id 之字元碼排序(修前依集合之讀出順序)。
- **`createSummarizeObject` 之 `run(ctx, { signal })`** 轉交中止訊號(1.0.101 之後之版本;修前不轉交,中止後照跑其後之子階段)。
- **`producedAtOf` 收帶毫秒與 `Z` 之時刻**(1.0.101 之後之版本):自備時鐘回此類寫法者,建構時已收而寫入產出鏈時拋錯,今兩處同一判準。
- **移除 `NOTE_ARRAY_FIELDS`、`NOTE_PRODUCED_FIELDS`**(1.0.101 之後之版本):兩常數自 `patchNoteRecord` 改為一次寫入後即無作用。取用者刪去該匯入,陣列欄之清除由 `patchNoteRecord` 自行處理。
- **須搭配 w-knowledge-capture 1.0.111 以上**(1.0.101 之後之版本)。
- **決定範圍、上限與寫入目標之參數給了而無效,一律拋錯**(1.0.97 之後之版本;鍵與種類見 §11 之表):修前改用預設或照單使用,例如 `planNoteStockFix` 之 `limit: '1'`、`ids: 'n1'` 皆處置全部筆記,`syncNotes` 之 `ids: 'n1'` 掃描全部,`stageOpts.summarize.maxTries: 'abc'` 使文件永不標為失敗。升版時另須注意:
  - 數字字串改照其數值;`Infinity`、逾 4294967295 之整數、`'0x10'` 之類改為拋(不限者不給該鍵)。陣列之元素須為非空字串(`planNoteStockFix` 之數字 id 修前轉成字串)。
  - `opt` 給了而非一般物件(字串、陣列、`Object.create(…)` 等)改為拋,修前視為無選項。`resolveSummarizeSettings` 之設定、`noteFixOf` 與 `checkNote` 之 `ctx` 同此。
  - `createSummarizeObject` 之 `retag: false` 等改為拋(修前該子階段照跑),停用者給 `{ enabled: false }`;`stages` 給 `false`、空字串、空陣列等亦拋。
  - 子階段之 `statuses` 含 `pending`、`failed` 以外之鍵即拋;其值為 `null`、`undefined` 者視為未給(修前以 `null` 為狀態名,或使該階段失敗)。`triesField`、`readNoteStockLedger` 之 `at` 給空字串改為拋。
  - 未經 `resolveSummarizeSettings` 解析而直接給子階段之設定亦受同一判準:如 `ai.parallel: 0` 於重標改為拋(修前當成 1)。
  - `createDigestDomain` 之 `shortMax`、`longMax`、`tolerance` 給 `null` 改為用預設(修前拋),錯誤訊息改為上述形式。
  - 直接給子階段之設定,其開關(`summarize.triage.enabled` 等)給了而非布林改為拋(修前 `'true'` 視為關閉);設定路徑上任一節給了而非一般物件改為拋(修前視為未給而退回預設)。`triageEnabledOf`、`summarizeSeatOf`、`summarizePanelsOf`、`summarizeSeatsOf`、`summarizeFeatureProblems` 同此。
  - 給了 `chain` 或 `stages` 時,不起作用之選項(§11)給了而無效改為拋(修前不驗);`chain` 給 `false`、空字串亦拋(修前視為未給)。
  - `planNoteStockFix`、`rollbackNoteStockFix` 未給 `opt.at` 而 `deps.clock.iso8()` 回空值以外之無效時刻改為拋(修前改取現在或照用)。
- **空陣列一律為「一項都不選」**(1.0.97 之後之版本):`planNoteStockFix` 之 `stds: []`、`ids: []` 改為回空計畫(修前處置全部),`noteFixOf` 之 `ctx.stds: []` 改為不修(修前修全部標準),`auditSummarizeStandards` 之 `only: []` 改為不掃任何標準(修前掃全部);`syncNotes` 之 `ids: []`、`checkNote` 之 `ctx.only: []` 本即如此。要全部者不給該鍵。自組計畫而某項之 `stds` 為空陣列或皆不認得者,`applyNoteStockFix` 列入 `stale` 而不處置(修前套用全部標準)。
- **選項含不認得之鍵即拋**(1.0.97 之後之版本;入口與可用鍵見 §11):修前略過,鍵名打錯者等於未給而處置全部。整包轉交 `opt` 者只傳表列之鍵。
- **排序改為依字元碼,不隨機器之語系而異**(1.0.97 之後之版本):
  - 分類法之版本雜湊改變(內建詞彙亦然)。升版後第一輪於 `taxonomy.json` 更新 `version` 並多一筆沿革;不重標、不呼叫 AI、不改 md,未完之重標工作照留。同一詞彙表自此在各機器得同一雜湊。
  - 同一次改版有多個重標工作時之先後、`categoryProposals` 與 `suggestConceptRenames` 中篇數相同者之先後可能改變(`categoryProposals` 之 `top` 因此可能取到不同類別);預篩確認之先後只在時刻字串之寫法不一時改變。
- **讀不到屬性區塊之筆記 md 不再被改寫,也不再清空記錄之標題與概念**(§11):修前使用者刪去屬性區塊,或以會加 BOM 之編輯器存檔後,同步即以空值覆寫記錄,確定性修正另在原內容之前多寫一段屬性區塊。現在去除檔首 BOM 後照常讀取;仍讀不到、沒有 `title`,或本文起首另有一段屬性區塊者略過並列明。回傳與紀錄隨之改變:`syncNotes` 之結果可能多 `frontMissing`、`frontMissingSample`;存量處置之 `unfixable`、`errors`、`problems`、`conflicts`,重標之 md 改寫失敗與還原閘之 SS2 違反可能含此類筆記;存量處置之回退遇此類檔時,記錄亦不改(修前列為衝突而記錄仍被清空)。`parseFrontmatter`、`readMd` 之 `body` 不含檔首 BOM。
  - 屬性區塊之終止列須為整列之 `---`:修前 `---文字` 亦算,其後之鍵落入本文。`concepts`、`caveats` 有列而讀不成陣列者(分行之清單、`[甲, 乙]` 等)同列為讀不到(修前以空陣列或字串覆寫記錄);`parseFrontmatter` 對 `[甲, 乙]` 改回原字串(修前為空陣列)。
  - **已被舊版清空標題與概念之記錄**:md 之屬性區塊完好者(含帶 BOM 者),升版後執行一次 `syncNotes(deps, { all: true })` 即由 md 還原。檔首已有兩段屬性區塊者列於 `frontMissing`,須先刪去多出之第一段。
- **寫回筆記 md 前核對全文,中斷後可重跑**(1.0.97 之後之版本;§11):修前於讀取後、寫入前被使用者改動之 md 會被覆寫;存量處置於寫 md 之後中斷者,重跑時該篇列入 `stale` 而記錄未更新。回傳與檔案隨之改變:
  - `syncNotes` 之結果可能多 `mdChanged`、`mdChangedSample`;同步、重標、摘要三段之 `detail` 可能多 `mdChanged`、`resumed`、`mdOrphaned`。
  - 狀態資料夾可能多待續檔與標記檔(§10),`note-sync.json` 可能多 `retryIds`,`taxonomy.json` 之 `mdStale` 元素可能多 `at`、`to`、`job`,另可能有 `run`。備份或搬移狀態資料夾者一併處理。
  - `patchNoteRecord` 改為一次寫入:會殘留舊值者以集合之 `replace` 寫整筆(修前先清為 `null` 再寫)。自備之筆記集合沒有 `replace` 而遇此情形者,寫後回驗不符即拋;本套件之 LMDB 集合皆有 `replace`。另增 `opt.unset`(刪除之鍵)。
- **摘要不覆寫既有之同名 md**(1.0.97 之後之版本;§11):修前直接覆寫。沒有筆記記錄指向者改名保留;有他篇筆記之記錄指向者,該篇記為失敗而不寫。
- **存量處置之修不了者於套用當下重判**(1.0.97 之後之版本):已合格或筆記已不在者列入 `stale`,不登錄待判(修前照登錄)。預演另列屬性區塊讀不到而未違反任何標準之筆記。
- **修補呼叫回覆之項編號**(`applyRepairs`;評分之欄位修補同):只收整數與整數字串,`true`、`[2]`、`'0x2'` 等不採(修前轉成數字而可能改到別項)。
- **`notesByProvenance`** 之條件含不認得之鍵時,錯誤訊息改為一次列出全部(修前只列第一個)。
- **標題含單獨之 CR 等空白之筆記,同步不再中止**:此類筆記有確定性修正時,修前以「回驗不符」中止該次同步,其後之筆記都不處理,且每輪重複。
- **筆記 md 之值一律單行**:標題、一句話重點與各清單項內之空白(含換行、Tab、全形空格、不換行空格)壓成一個半形空格(修前換行會產生假章)。一句話重點去掉開頭之 `#` 記號;它與清單項亦去掉開頭之 `~~~`(連同結尾之 `~~~`)或其後再無反引號之三個反引號;去掉後為空之項不寫入。一項內自帶之子清單併入該項。概念、限制與數據樣本期間之記錄值與 md 同為單行。既有 md 不改寫。
- **筆記 md 之參數表**:儲存格之 `|` 寫成 `\|`(修前改成全形 `／`),標籤起首之 `<` 寫成 `&lt;`。自行解析者須還原。
- **切章**(`sectionOf`、`dropSection`、`noteContentText`、`sectionBodyOf`、`sectionItemsOf`、`mapContentSections`):程式碼區塊內之 `## ` 不再當成章,區塊內之列與以圍欄起首之項(如 `- ~~~甲`)不再是清單項;標題可縮排 1 至 3 格、可有結尾之 `#`,可無標題文字;單獨之 CR 視為換行,既有筆記含此者切章可能改變。沒有關閉之程式碼區塊會與其後之圍欄配成一對,其間之章與清單項讀不到;修前寫入之筆記含多行程式碼要點者,該要點之結尾圍欄與其後任一圍欄(含使用者自加者)配對,屬此類。內容章仍延伸到下一個二級標題;來源章、投影章止於一級標題,其後之段落算內容(修前隨該章移除)。`mapContentSections` 之回呼多一個參數(該段之 `level`、`title`;來源章或投影章之後由一級標題起之段落另有 `afterSource`)。
- **存量處置、筆記同步與還原閘不改程式寫入之來源章**(SS3、SS4):上項之配對使來源章或下游投影章讀不到者,本文不動,須改者列「修不了：程式碼區塊未成對，讀不到來源章或下游投影章」並入待判,front matter 照常處置;來源章被一級標題切斷者,其後以來源章欄名(`原文標題`、`來源`、`網址`、`發布時間`、`內文取得方式`、`內文處理範圍`)起首之清單行不刪不改,須改者列「修不了」。
- **標準 SS2 升為第 2 版**:核心知識以 `* ` 列點者視為有內容;清單項全在程式碼區塊內者視為空。SS4 之存量處置:處置後核心知識讀不到任何一項者(含只剩空項、圍欄起首之項、區塊內之列,或標題寫法不是 `## 章名`),由刪行改為列「修不了」。
- **分類法重標之材料**:核心知識改取 `sectionItemsOf` 之結果。含 `* ` 列點、`* * *` 分隔線、縮排之項、空項、多餘空白、減號後為 Tab 或全形空格、CRLF、程式碼區塊,或標題寫法不是 `## 章名` 者,送出之要點會改變;新筆記之標題、摘要、要點為上述單行值;其餘逐字不變。
- **處置帳**之各列多 `seq`(同一時刻之序號),回退列多 `rollbackOfSeq`;md 未寫入而作廢之列附 `{ at, rollbackOf, rollbackOfSeq, object, id, voided }`,自行解讀處置帳者須與回退列同樣排除其所指之列。筆記列多 `split` 欄位(本文之切法),本文單位多 `tail#序`(來源章、投影章之後由一級標題起之段落)。升版前之列照常可回退。
- **入庫文字之截斷**不切開字元,長度可能比上限少 1(修前切開時整筆寫入失敗)。
- **日誌一筆一列**:批次日誌(批次 AI 失敗、批次異常)之錯誤訊息與預覽,摘要段日誌之文件標題、概念標籤與類別,筆記同步日誌之水位檔錯誤訊息、檢定說明與修正內容,皆壓成單行。
- 依賴下限改為 w-knowledge-capture 1.0.107、wsemi 1.9.127;需 Node.js 24 以上(wsemi 之要求)。
- **`notesByProvenance`**:第二參數只收一般物件,`Object.create(共用條件)`、類別實例等改為拋(修前承自原型之條件誤拼時不檢,選出整庫);`since` 晚於 `until` 改為拋(修前回空陣列)。
- **忠實性覆核回覆之項編號**(`seatFaithVotesOf`):只收整數與整數字串;布林、陣列、十六進位字串等不採(修前經 `Number` 轉成該編號,與正確之票併成同編號矛盾而作廢為缺票)。評分之無裁決原因(`runSummarizeBench`)同此。
- **時刻參數須帶時差**(`YYYY-MM-DDTHH:mm:ss[.sss]` 加 `Z` 或 `±hh:mm`;依賴下限改為 w-knowledge-capture 1.0.72、wsemi 1.9.99,取代下述較低之版本要求)。給了而不合即拋:`applyNoteStockFix` 之 `opt.at` 與未給時之 `deps.clock.iso8()`(`invalid opt.at: …`／`invalid deps.clock.iso8(): …`;任何讀寫之前;非字串之 `opt.at` 修前靜默改取時鐘);`readNoteStockLedger` 之 `since`(修前非字串視為未給而回全部列);`notesByProvenance` 之 `since`／`until`(修前凡 `Date.parse` 可解讀者皆收,省略偏移者依主機時區解讀);`syncNotes`(含 `stageSync`)之 `deps.clock.iso8()`(任何寫入之前;未開 `holds` 亦驗);`noteHoldDeadlineOf`、`putDocHold`、`escalateDocHolds`、`syncNoteHolds`、`putRetagHold` 與還原閘之 `hold` 需登錄時之時刻(`RangeError`;修前省略偏移者依主機時區算期限;`putDocHold`／`syncNoteHolds` 於任何寫入之前拋);自訂 `cfg.clock` 之 `iso8()`(建構期拋)。待判期限超出年份 9999 者,存量處置套用與同步亦於任何寫入之前拋。`genClockTZ` 之產物即合格。
- **已存資料中不帶時差之舊值不再依主機時區解讀**:`notesByProvenance` 有時刻條件時,`produced.at`／`producedHistory[].at` 不帶時差者不符(本套件所寫者恆帶偏移)。待判期限、重試要求、處置帳之列等之舊值處置同抓取套件之 README〈Breaking changes〉。
- **須搭配 w-knowledge-capture 1.0.18 以上**(其又須 w-dispatch-ai 1.0.86 以上;共用同一持久 store 之套件同一次升版,見抓取套件之 README〈Breaking changes〉)。
- **刪除 `summarizeCallMsOf`、`reserveGateOf`**(`src/core/stages/stageReserve.mjs`;主入口與預設物件亦不再含,不留相容層):一次呼叫之估計改用抓取套件之 `captureCallMsOf`(單席之取值順序與結果相同,另收席位陣列取最大)、守門閘改用抓取套件之 `stageReserveGateOf`(`keep`／`remainingMs`／`expired`／`shouldStop` 之語意相同;無 `canStart`,以 `!shouldStop(ms)` 代之;另有 `cut(ms)`＝保留 > 0、整輪未逾期而扣保留後剩餘不足)。保留時間取值器 `reserveFnOf` 照舊。
- **遞補鏈內之判停門檻**(預篩、預篩確認、摘要、修補、忠實性覆核、重標):以往與進門門檻相同(該席位一次呼叫之估計;重標 5 分),主席等滿逾時後之剩餘即小於它,遞補一律被中止;今為 min(進門門檻, 席位 `minAttemptMs` ?? 60 秒)——扣保留後剩餘不足一次呼叫而仍 ≥ 續派門檻時,主席失敗後照派遞補(預算仍以「剩餘−保留」封頂)。覆寫之 `callAI` 收到之 `shouldStop` 依此判。
- **逐次進門**:同一輪並行之各批、判定小組之各席於送出前各判一次(以往只在每輪開工前判);前批送出後扣保留後剩餘已不足一次呼叫者,後批不送出(同調度層之略過:不記 tries、文件留池;重標該篇未判、不記失敗)。保留未給(0)時進門門檻為 0,唯整輪已逾期者每次送出前即不送出——以往仍交覆寫之 `callAI`(內建調度層則因預算已盡而略過,結果相同)。判定小組之呼叫次數(`confirmCalls`、`faithCalls`,預篩之 `stats.aiCalls` 含前者)只計確實送出者。
- **重標**:本輪 AI 名額(`summarize.retag.perRun`)用盡併入呼叫內之判停。

### 入口不再有 default 匯出

- **以原始碼路徑取用者改 `import * as`**:`w-knowledge-summarize/src/WKnowledgeSummarize.mjs` 只有具名匯出。以原始碼路徑取用整組者改 `import * as W from '…'`;具名匯入之寫法不變。以套件名 `import W from 'w-knowledge-summarize'`(UMD)取得整組之寫法不變,惟該物件不再含 `default` 鍵。

---

## 16. 已知限制

- **同一行程只能有一組概念折疊**:概念鍵之折疊(`conceptFold`、`vocab.conceptRenames`／`conceptAliases`)為行程共用,同一行程建立多個 `createKnowledgeSummarize` 實例時,以最後建立者為準,先建立者之概念分群、既有概念之比對與 SS6 之拆分隨之改變。各實例之折疊設定不同者須分行程執行;只建構未執行者亦同。
- **不做 AI 狀態落檔**:游標、冷卻、用量皆在行程內(排程每輪新行程;冷卻短於排程週期)。
- **長文逾上限只截斷、明示**:單篇逾每批字數上限者截至上限(筆記記 `sourceChars`／`processedChars`、md 來源章多一行處理範圍、report 計 `truncated`),不做分段摘要再合併。
- **網頁原文回溯物不作數字紮根(SS4)之材料**:抓取套件事後回溯另存之原文不回頭改判既有筆記。
- **逐項鏈異常與 AI 失敗共用 tries**:動作鏈之環拋錯(程式或寫入問題)亦記 `summarizeTries`(排隊尾、不擋隊頭)但永不標終態,每次 WARN。
- **內建提示詞與版型為繁體中文**:`lang` 只換輸出語言句、字形政策與 slug 政策,不翻譯提示詞本體與 md 章名(整份提示詞可經 `cfg.prompts` 覆寫;章名為跨套件契約 `NOTE_SECTION_TITLES`,本版不在地化)。字形標準只有臺灣正體一種;其他語言之 SS3 列不適用,無對應之字形檢查。證據規則之比對前折疊固定折向正體(規則以正體書寫即可命中簡體與全形寫法)。
- **最高證據等級之要件(SS11)預設不啟用**:安裝方給 `vocab.evidenceRule` 才判;另一種合格證據(`alt`)以逐句樣式比對,不做語意理解——否定、假設或展望句(「可望用於…」)須由樣式排除,安裝方宜以既有筆記實測其命中再上線。
- **重標失敗兩次即略過、不換家**:同一筆記於同一重標工作 AI 重判 2 次未成即略過之(退役類別者登錄待判 SS9)。
- **內建之預篩排名為後續版本**:預篩只判放行／攔下,「取前 N」由宿主以 `stageOpts.triage.rank` 自排(§9)。
- **讀不到來源章或下游投影章之筆記**:筆記含沒有關閉之程式碼區塊,而其後另有圍欄(含使用者自加之程式碼區塊)時,兩者配成一對,其間之章(含來源章與下游之投影章)讀不到;下游重算其投影章時,可能多寫出一個同名之章。由使用者修正該圍欄並刪去多出之章。存量處置、筆記同步與還原閘遇此情形不動本文;惟以下兩種辨認不出:①讀不到之章另有讀得到之同名章者(如使用者自寫第二個「## 來源」),視為讀得到,讀不到之該章各行仍可能被改寫;②本來沒有該章,而程式碼區塊內恰有該章之標題與版型者(「## 來源」後接「- 原文標題：」,或下游投影章之標題後接含 `[[` 之清單行),視為讀不到,本文不處置。
- **非筆記契約之記錄不入重標、同步與符合度掃描**:速報等不落 md 之產物,重標與同步會記 md 讀不到、掃描列未能判定——該類用法請關閉 `retag`／`sync` 子階段並不開 `scanEachRun`。

---

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-knowledge-summarize/global.html).
