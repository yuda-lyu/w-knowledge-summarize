// retagStage.mjs — 摘要物件之子階段 retag:分類法變更 → 既有筆記重標(分類得要能擴充;分類器之調整與擴充要觸發既有知識之調整)
//
// 【做什麼】每輪先以現行詞彙表同步分類法狀態(stores/taxonomy:首次只記錄、版本變動轉工作、未宣告之移除守門),再於時間允許時處理工作:
//   改名(類別／內容類型／證據等級)機械改寫;新增類別之 categoryRaw 恰為該類別者機械改;新增／退役類別與維運排入之重判經 AI
//   (席位 summarize.retag.ai,未給沿用摘要席位 summarize.ai;批次調度沿用 core/stages/aiBatchStage);新增類別之工作,非落點筆記只在
//   原類別／新類別間判(回覆平移至另一既有類別者不採、維持原類別;taxonomy.retagTargetOf)。
// 【落地】先 record(含 tagChangedAt)後 md(frontmatter 與品質章),record 回驗後才算完成;md 失敗記 mdStale、每輪先修補(md 改寫依 record
//   現值整行改寫,不依舊值比對;讀後被改動者不寫,同記 mdStale——stores/noteFile)。重標不是知識內容變更(內容變更由同步子階段偵測,欄位 knowledgeChangedAt):下游以記錄欄 tagChangedAt
//   判分類已改(跨套件之契約);同一管線內另有 ctx 旗標 SUMMARIZE_CTX_FLAGS.tagChanged(logContract;本輪重標篇數之累計)。
// 【中斷後重跑】寫記錄之前先把改寫之意向(id、欄位、新值、時刻、工作)記入狀態檔之 mdStale,成功後移除;狀態檔之 run(ats、changed)在有寫入之執行進行中才存在,
//   正常結束即刪。中斷後之下一輪:意向之時刻與值合於記錄者＝記錄已改,補寫 md 並計入本輪篇數;記錄未改者工作照常重做;前次已計而未交付之篇數(run.changed)
//   併入本輪之旗標;前次已登錄之待判不再登錄(次數不加)。
// 【時間】扣掉保留給後段之時間(opt.reserveMs,未給取每輪依賴之 deps.reserveMs;由組裝者注入,本段不讀他工作之設定)後剩不到 5 分即不開工
//   (同步與守門照做),每次 AI 呼叫以
//   「剩餘−保留」封頂;AI 每輪至多 summarize.retag.perRun 篇、每批 summarize.retag.notesPerCall 篇;機械每輪至多 summarize.retag.mechanicalPerRun 篇
//   (分頁,下輪續)。每次 AI 呼叫經抓取套件之 reservedAiCallOf(扣保留之 AI 呼叫之唯一包裝):進門門檻＝開工門檻 5 分;遞補鏈內(主席失敗後之嘗試之間)
//   以續派門檻 min(5 分, 重標席 minAttemptMs ?? 60 秒)判停——主席等滿逾時後遞補仍可派出;本輪 AI 名額用盡(perRun)併入呼叫端之中止。
// 【陣列輸出之呼叫逐次截斷放行】重標之輸出為逐篇之 JSON 陣列:每次呼叫給 acceptTruncated:true(調度層於輸出截斷時收前段完整項目,未涵蓋者
//   記失敗、下批再判);逐次給、不在建構期開。
// 【守門】類別／內容類型／證據等級自清單移除而未宣告去向 → 每輪 WARN「分類法守門：…」,資料不動。
// 【待判(SS9)】AI 重判 RETAG_MAX_FAILS(2)次未成者本工作略過;退役類別之工作略過即留在清單外 → 登錄待判(使用者;stores/noteHolds 之 putRetagHold)。
//   每輪開頭:已不在或已回清單者結案、使用者要求重試者重排該退役類別之重判(taxonomy.queueRejudge)。
// 【退路之 domain 與詞彙】未給 opt.domain 且 deps.domains.retag 缺者,以已解析之 deps.vocab(無則取 deps.data.vocab 中本套件所讀之鍵)現建;
//   分類法取 domain 之詞彙表,其次 deps.vocab。

import path from 'path'
import isobj from 'wsemi/src/isobj.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'
import { stdReport, stageFields, rejectChainOpts, reserveOf, reserveMsOf, oneline, createPromptFpCache, reservedAiCallOf } from '../core/capturePackage.mjs'
import { runAiBatchStage } from '../core/stages/aiBatchStage.mjs'
import { NOTE_FILE_CHANGED, readNoteFile, replaceNoteFile } from '../stores/noteFile.mjs'
import { NOTE_WRITE_STAGE, noteProducedOf, withProducedFront } from '../stores/noteProduced.mjs'
import { patchNoteRecord } from '../stores/notePatch.mjs'
import { retagBenchRole } from '../bench/summarizeBench.mjs'
import { SUMMARIZE_CTX_FLAGS } from '../logContract.mjs'
import { mdText, readMd, mdFrontProblemOf } from '../core/md/md.mjs'
import { NOTE_SECTION_TITLES, sectionItemsOf } from '../core/md/noteContent.mjs'
import { resolveSummarizeVocab, pickSummarizeVocab } from '../core/vocab/summarizeVocab.mjs'
import { createRetagDomain } from '../domain/retagDomain.mjs'
import {
    TAXONOMY_STATE_FILE, RENAME_FIELDS, retagJobLabelOf, taxonomyOf, createTaxonomyStore, syncTaxonomy, queueRejudge, jobScope, rewriteFieldOf, retagTargetOf
} from '../stores/taxonomy.mjs'
import { putRetagHold, settleRetagHolds, RETAG_MAX_FAILS } from '../stores/noteHolds.mjs'
import { strictReader, settingsSection, settingsReader, countOf, boolOf } from '../core/strictOpts.mjs'
import { SUMMARIZE_DEFAULT, summarizeSeatOf } from '../core/summarizeSettings.mjs'

/** 開工門檻:扣保留後之剩餘須達此毫秒數 */
const MIN_START_MS = 300_000

/**
 * 工作之一句描述(日誌用):工作名稱(retagJobLabelOf)＋處理方式
 * @param {Object} j 輸入工作
 * @returns {String} 回傳描述
 */
const describe = (j) => `${retagJobLabelOf(j)}${j.kind === 'rename' ? '（機械）' : '（AI 重判）'}`

/**
 * 依 record 現值改寫 md 之單一欄位(frontmatter;有品質章行者整行改寫)並回驗
 *
 * @param {String} file 輸入 md 路徑
 * @param {Object} f 輸入 RENAME_FIELDS 之一項
 * @param {String} value 輸入新值
 * @param {Object} [produced] 輸入記錄現值之 produced(給了即同時以其純量鍵更新 front matter 之 produced_*;md 為記錄之投影,修補時依記錄現值)
 * @param {Boolean} [skipSame=false] 輸入改寫後與現行之屬性與本文皆同者是否不寫
 * @returns {Boolean} 回傳是否寫入
 * @throws {Error} 檔案不存在、讀寫失敗、屬性區塊讀不到或不完整(mdFrontProblemOf)、讀取後被改動、或回驗不符時拋出
 */
function rewriteMdField(file, f, value, produced, skipSame = false) {
    const { raw, md } = readNoteFile(file)
    if (!md) throw new Error('md 不存在或無法讀取')
    // 屬性區塊讀不到或不完整者不改寫:照寫即在原內容前再加一段只有該欄之區塊
    const problem = mdFrontProblemOf(md)
    if (problem) throw new Error(problem)
    // 品質章之行:「- 內容類型：X」「- 證據等級：X（說明）」——整行之值改寫至「（」或行尾(taxonomy.rewriteFieldOf;存量修正同一實作)
    const { front, body } = rewriteFieldOf(md, f, value)
    const text = mdText(produced ? withProducedFront(front, produced) : front, body)
    if (skipSame && text === mdText(md.front, md.body)) return false
    if (!replaceNoteFile(file, raw, text)) throw new Error(NOTE_FILE_CHANGED)
    if (readMd(file)?.front?.[f.front] !== value) throw new Error('md 回驗不符')
    return true
}

/**
 * 重標子階段:分類法同步(每輪)＋工作處理(時間允許時)。hook 錨點:無(機制性子階段,整段可由 opt.enabled:false 停用)
 *
 * enabled、store、perRun、batch、mechanicalPerRun 給了而無效即於建構時拋,不改用設定或預設;整數收十進位數字字串。設定(settings.summarize.retag 之
 *   notesPerCall、perRun、mechanicalPerRun 與 settings.ai.parallel)同一判準,於開工前(讀集合、讀寫狀態檔、呼叫 AI 之前)驗,opt 給了者不讀設定
 *
 * @param {Object} [opt={}] 輸入設定物件
 * @param {Boolean} [opt.enabled=true] 輸入是否啟用
 * @param {Object} [opt.domain] 輸入整組置換之重標領域物件(buildPrompt〔可回傳 Promise〕/isValidItem/vocab)，未給則用 ctx.deps.domains.retag
 * @param {Function} [opt.callAI] 輸入覆寫之 AI 呼叫函數 (prompt, check, callOpt) => Promise，未給則用 ai.callJson;callOpt 同正式呼叫
 *   { shouldStop, budgetMs, acceptTruncated:true }(席位 spec 由正式呼叫補)
 * @param {Object} [opt.store] 輸入分類法狀態讀寫器(createTaxonomyStore 之產物)，未給則用 <dirs.state>/TAXONOMY_STATE_FILE
 * @param {Integer} [opt.perRun] 輸入 AI 每輪至多重判篇數(0＝本輪不重判)，未給用 settings.summarize.retag.perRun
 * @param {Integer} [opt.batch] 輸入 AI 每批篇數，未給用 settings.summarize.retag.notesPerCall
 * @param {Integer} [opt.mechanicalPerRun] 輸入機械每輪至多改寫篇數(0＝本輪不改寫)，未給用 settings.summarize.retag.mechanicalPerRun
 * @param {Number|Function} [opt.reserveMs] 輸入保留給後段之毫秒數(非負)，或 (ctx) => 毫秒數(每輪求值):扣保留後剩餘不足 5 分即不開工、
 *   每次 AI 呼叫以「剩餘−保留」封頂;由組裝者注入(如後段工作之最低時間),本段不讀他工作之設定。未給則取每輪依賴之 ctx.deps.reserveMs
 *   (同形;組裝者於依賴給一次,自組之管線與預設管線一體適用),皆未給為 0
 * @returns {Object} 回傳 stage 物件 { name, run }
 * @throws {Error} opt 給了而非一般物件、上列之鍵給了而無效(invalid opt.<鍵>: …;設定者於執行期拋 invalid settings.…)、給了 tap／chain(本段無動作鏈)、或 opt.reserveMs 非非負毫秒數亦非函數時拋出(deps.reserveMs 不合者於執行期拋出)
 * @example
 * import fs from 'fs'
 * import os from 'os'
 * import path from 'path'
 *
 * let dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retag-'))
 * let file = path.join(dir, 'n1.md')
 * writeMd(file, { title: '星系', category: '宇宙學' }, '# 星系\n\n## 核心知識\n\n- 要點')
 * let rows = new Map([['n1', { id: 'n1', file, title: '星系', category: '宇宙學' }]])
 * let notes = {
 *     select: async () => [...rows.values()],
 *     get: async (id) => rows.get(id),
 *     patch: async (id, o) => Object.assign(rows.get(id), o),
 * }
 * let runWith = (vocab) => stageRetag().run({
 *     deps: { stores: { notes }, settings: resolveSummarizeSettings({}), dirs: { state: dir }, clock: { iso8: () => 'T0' }, ai: {}, vocab },
 *     log: { info() {}, warn() {} }, get: (k, d) => d, set() {}, remainingMs: () => Infinity, expired: () => false,
 * })
 * let r1 = await runWith(resolveSummarizeVocab({ categories: ['天體物理', '宇宙學', '其他'] }))
 * console.log(r1.detail.initialized, r1.detail.jobsAdded)
 * // => true 0
 *
 * let r2 = await runWith(resolveSummarizeVocab({ categories: ['天體物理', '宇宙論', '其他'], categoryRenames: { 宇宙學: '宇宙論' } }))
 * console.log(r2.detail.mechChanged, rows.get('n1').category, readMd(file).front.category)
 * // => 1 宇宙論 宇宙論
 *
 * try { stageRetag({ chain: [] }) } catch (e) { console.log(e.message) }
 * // => 子階段[retag] 無動作鏈(hook 錨點),不可給 chain
 * fs.rmSync(dir, { recursive: true, force: true })
 */
export function stageRetag(opt = {}) {

    //check
    const rd = strictReader('stageRetag', opt)
    opt = opt ?? {}
    const own = {
        enabled: boolOf(rd, 'enabled', true),
        perRun: countOf(rd, 'perRun', null, 0),
        batch: countOf(rd, 'batch', null),
        mechanicalPerRun: countOf(rd, 'mechanicalPerRun', null, 0),
        store: rd.strict('store', null, (s) => isobj(s) && isfun(s.load) && isfun(s.save), 'an object with load and save functions'),
    }
    // 機制性子階段、無動作鏈:tap／chain 給了即拋(不靜默無效)
    rejectChainOpts('retag', opt)
    // 保留時間:opt 明給者優先;未給者每輪取 ctx.deps.reserveMs(組裝者之依賴);取值規則取抓取套件之 reserveMsOf(各段同一份)
    const reserveFn = opt.reserveMs === undefined || opt.reserveMs === null ? null : reserveMsOf(opt.reserveMs, 'stageRetag 之 opt.reserveMs')

    return {
        ...stageFields(opt, { name: 'retag' }),
        run: async (ctx) => {
            const { stores, settings, dirs, clock, ai } = ctx.deps
            const log = ctx.log
            if (!own.enabled) return stdReport({ detail: { disabled: true } })
            // 每輪之上限、批量與並行:opt 優先(建構時已驗),未給取設定;設定給了而無效即於讀集合、讀寫狀態檔與呼叫 AI 之前拋(core/strictOpts)
            const rs = settingsReader('stageRetag', settings, 'summarize.retag')
            const mechCap = own.mechanicalPerRun ?? countOf(rs, 'mechanicalPerRun', SUMMARIZE_DEFAULT.retag.mechanicalPerRun, 0)
            const aiCap = own.perRun ?? countOf(rs, 'perRun', SUMMARIZE_DEFAULT.retag.perRun, 0)
            const batchSize = own.batch ?? countOf(rs, 'notesPerCall', SUMMARIZE_DEFAULT.retag.notesPerCall)
            const parallel = countOf(settingsReader('stageRetag', settings, 'ai'), 'parallel', 1)
            const domain = opt.domain || ctx.deps.domains?.retag || createRetagDomain({ vocab: ctx.deps.vocab || pickSummarizeVocab(ctx.deps.data?.vocab) })
            const vocab = domain.vocab || ctx.deps.vocab || resolveSummarizeVocab(pickSummarizeVocab(ctx.deps.data?.vocab))
            const cur = taxonomyOf(vocab)
            const store = own.store || createTaxonomyStore(path.join(dirs.state, TAXONOMY_STATE_FILE))
            const nowIso = clock.iso8()
            const det = { version: '', initialized: false, jobsAdded: 0, jobsVoided: 0, jobsPending: 0, jobsDone: 0, guards: 0, mechChanged: 0, aiJudged: 0, aiChanged: 0, aiKept: 0, aiLateral: 0, mdFailed: 0, mdRepaired: 0, deferred: false, failedBatches: 0, missed: 0, aiAttempts: 0, holdsAdded: 0, holdsResolved: 0, jobsRetried: 0 }

            // ── 同步(每輪;便宜)──
            let state
            try {
                state = store.load()
            }
            catch (e) {
                log.warn(`分類法守門：${getErrorMessage(e)}；本輪不重標`)
                return stdReport({ stats: { fail: 1 }, detail: { ...det, loadFailed: true } })
            }
            const sync = syncTaxonomy(state, vocab, nowIso)
            state = sync.state
            det.version = state.version
            det.initialized = sync.initialized
            det.jobsAdded = sync.added.length
            det.jobsVoided = sync.voided.length
            // 中斷之前次執行(檔頭【中斷後重跑】)
            const doneAts = isobj(state.run) ? state.run.ats : []
            let changed = isobj(state.run) ? state.run.changed : 0
            let opened = false
            const save = () => {
                if (state.run) state.run.changed = changed
                store.save(state)
            }
            /**
             * 開本次執行之標記(第一次寫記錄或登錄待判之前;隨其後之 save 落地)
             * @returns {Boolean} 回傳本次呼叫是否才開
             */
            const openRun = () => {
                if (opened) return false
                opened = true
                state.run = { ats: [...doneAts, nowIso], changed }
                return true
            }
            /** 結束:清除標記後交付本輪篇數(同一管線之下游據旗標知本輪有重標,如重建帶類別之總覽) */
            const finish = () => {
                if (state.run) {
                    delete state.run
                    store.save(state)
                }
                if (changed <= 0) return
                ctx.set(SUMMARIZE_CTX_FLAGS.tagChanged, (ctx.get(SUMMARIZE_CTX_FLAGS.tagChanged, 0) || 0) + changed)
                log.info(`分類法：本輪重標 ${changed} 篇（機械 ${det.mechChanged}、AI 改 ${det.aiChanged}／判 ${det.aiJudged}${det.aiLateral ? `；平移不採 ${det.aiLateral}` : ''}${det.resumed ? `；前次中斷之執行所改 ${det.resumed}` : ''}），待處理工作 ${det.jobsPending}`)
            }
            if (changed) det.resumed = changed
            if (sync.initialized) log.info(`分類法：首次記錄（版本 ${state.version}；類別 ${cur.categories.length}、內容類型 ${cur.claimTypes.length}、證據等級 ${cur.evidenceLevels.length}），既有筆記不重判`)
            for (const j of sync.added) log.info(`分類法：版本 ${state.version}，排入重標工作——${describe(j)}`)
            for (const j of sync.voided) log.info(`分類法：工作「${describe(j)}」依現行分類法作廢`)
            if (sync.changed) save()

            const notesAll = async () => stores.notes.select()
            let notes = await notesAll()
            // 守門:未宣告之移除每輪 WARN 至宣告或恢復為止(資料不動)
            for (const p of sync.pending) {
                const field = RENAME_FIELDS[p.field].record
                const n = notes.filter((x) => x[field] === p.name).length
                log.warn(`分類法守門：${RENAME_FIELDS[p.field].label}「${p.name}」已自清單移除而未宣告去向（請於 ${RENAME_FIELDS[p.field].decl} 宣告），${n} 篇筆記維持原值不動`)
            }
            det.guards = sync.pending.length

            // ── 重標待判(SS9;stores/noteHolds;無 holds 集合者略過):已不在或已回清單者結案;使用者要求重試者重排該退役類別之重判工作
            //   (範圍＝仍在該類別之筆記)。在時間守門之前——不需 AI ──
            const holds = stores.holds || null
            if (holds) {
                const st = await settleRetagHolds(holds, new Map(notes.map((n) => [n.id, n])), cur.categories, { nowIso })
                det.holdsResolved = st.resolved
                for (const c of st.retry) {
                    if (cur.categories.includes(c)) continue
                    const q = queueRejudge(state, 'retire', c, nowIso, 'retry')
                    if (q.added) {
                        det.jobsRetried++
                        log.info(`分類法：使用者要求重試，重排退役類別「${c}」之重判（工作 ${q.id}）`)
                    }
                }
                if (det.jobsRetried) save()
                if (st.resolved) log.info(`分類法：重標待判結案 ${st.resolved} 項（筆記已不在或類別已回清單內）`)
            }

            /**
             * 記改寫之意向並存(寫記錄之前)
             * @param {Array} list 輸入筆記
             * @param {String} field 輸入欄位
             * @param {String} to 輸入新值
             * @param {Object} job 輸入工作
             */
            const intend = (list, field, to, job) => {
                const ids = new Set(list.map((n) => n.id))
                state.mdStale = [...state.mdStale.filter((x) => x.field !== field || !ids.has(x.id)), ...list.map((n) => ({ id: n.id, field, at: nowIso, to, job: job.id }))]
                openRun()
                save()
            }
            /**
             * 改一篇筆記之一個欄位(意向已記):先 record(含 tagChangedAt)、回驗,再 md(失敗記 mdStale、WARN,下輪修補)
             * @param {Object} note 輸入筆記記錄
             * @param {String} field 輸入欄位('category'|'claimType'|'evidenceLevel')
             * @param {String} to 輸入新值
             */
            const applyChange = async (note, field, to, ai = null) => {
                const f = RENAME_FIELDS[field]
                const patch = { [f.record]: to, tagChangedAt: nowIso }
                if (field === 'category' && note.categoryRaw === to) patch.categoryRaw = null // 提案已被採納
                // 產出鏈(stores/noteProduced):機械改寫(ai 未給;stage standards-fix)seat／provider 為 null;AI 重判(stage retag)帶席位與實際成交條目
                //   (成交條目未知者不寫產出鏈);記錄與 md front matter(純量鍵)同時更新
                const prod = noteProducedOf(note, { stage: ai ? NOTE_WRITE_STAGE.retag : NOTE_WRITE_STAGE.retagMech, stamp: ctx.stamp ?? null, ai, nowIso })
                if (prod) Object.assign(patch, prod.patch)
                await patchNoteRecord(stores.notes, note, patch, { verify: [], label: '重標' })
                const back = await stores.notes.get(note.id)
                if (back?.[f.record] !== to) throw new Error(`筆記 ${note.id} 之 ${f.record} 寫入後回驗不符`)
                changed++
                state.mdStale = state.mdStale.filter((x) => x.id !== note.id || x.field !== field)
                try {
                    rewriteMdField(note.file, f, to, prod?.produced)
                }
                catch (e) {
                    det.mdFailed++
                    state.mdStale.push({ id: note.id, field })
                    log.warn(`分類法：筆記 ${note.id} 之 md 改寫失敗（${oneline(getErrorMessage(e), 80)}），記錄已改，下輪修補`)
                }
            }

            // ── md 修補(依 record 現值;便宜,恆做)──
            if (state.mdStale.length) {
                const rest = []
                for (const s of state.mdStale) {
                    const note = await stores.notes.get(s.id)
                    if (!note) continue
                    const f = RENAME_FIELDS[s.field]
                    // 前次執行之意向(帶時刻):記錄已改者計入本輪篇數,重判之工作並記為已判
                    if (s.at && note.tagChangedAt === s.at && note[f.record] === s.to) {
                        openRun()
                        changed++
                        det.resumed = (det.resumed || 0) + 1
                        const job = state.jobs.find((j) => j.id === s.job)
                        if (job?.kind === 'rejudge' && !job.judged.includes(s.id)) job.judged.push(s.id)
                    }
                    try {
                        if (rewriteMdField(note.file, f, note[f.record], note.produced, !!s.at)) det.mdRepaired++
                    }
                    catch {
                        rest.push({ id: s.id, field: s.field })
                    }
                }
                if (det.mdRepaired) log.info(`分類法：修補 md ${det.mdRepaired} 篇${rest.length ? `（仍失敗 ${rest.length}）` : ''}`)
                state.mdStale = rest
                save()
            }

            // ── 時間守門(抓取套件之 reserveOf:扣掉保留後須剩 5 分才開工;每次呼叫以「剩餘−保留」封頂,不吃進後段之時間)──
            const sub = reserveOf(ctx, (reserveFn || reserveMsOf(ctx.deps.reserveMs, 'stageRetag 之 deps.reserveMs'))(ctx))
            const timeOk = () => sub.canStart(MIN_START_MS)
            const pendingJobs = () => state.jobs.length
            if (pendingJobs() > 0 && !timeOk()) {
                det.deferred = true
                det.jobsPending = pendingJobs()
                log.info(`分類法：本輪剩餘時間不足（< 保留時間＋5 分），重標延後（待處理工作 ${pendingJobs()}）`)
                finish()
                return stdReport({ detail: det })
            }

            let mechLeft = mechCap
            let aiLeft = aiCap
            let aiCalls = 0
            // 扣保留之 AI 呼叫(抓取套件之 reservedAiCallOf;檔頭【時間】):進門門檻＝開工門檻、鏈內續派門檻 min(開工門檻, 席位 minAttemptMs ?? 60 秒)、
            //   budgetMs＝剩餘−保留;callOpt 帶 spec 供包裝取席位之 minAttemptMs,覆寫之 callAI 收到之 callOpt 與改前同(不帶 spec;席位由正式呼叫補)
            const retagCall = reservedAiCallOf((p, c, o) => {
                if (!opt.callAI) return ai.callJson(p, c, o)
                const { spec, ...rest } = o
                return opt.callAI(p, c, rest)
            }, sub, { firstMs: MIN_START_MS })
            // 產出鏈之席位(設定路徑;未設重標席位即沿用摘要席位)與提示詞指紋(重標角色之內建題組以現行詞彙與批量組出之提示詞;每輪只算一次,首次 AI 改寫時才算;
            //   算不出者省略)
            const seatLabel = settingsSection('stageRetag', settings, 'summarize.retag')?.ai ? 'summarize.retag.ai' : 'summarize.ai'
            const fpCache = createPromptFpCache({ onFail: (id, e) => log.info(`分類法：提示詞指紋算不出（${id}：${oneline(getErrorMessage(e), 80)}），產出鏈省略 promptFp`) })
            let fpMemo = null
            const promptFpOnce = () => {
                if (!fpMemo) {
                    let v = null
                    try {
                        v = fpCache.promptFpOf(retagBenchRole, { vocab, roleOpt: { batch: batchSize } })
                    }
                    catch (e) {
                        log.info(`分類法：提示詞指紋算不出（${oneline(getErrorMessage(e), 80)}），產出鏈省略 promptFp`)
                    }
                    fpMemo = { v }
                }
                return fpMemo.v
            }
            // 陣列輸出:逐次截斷放行(檔頭);本輪 AI 名額用盡(aiLeft)為呼叫端之中止,由包裝併入鏈內判停
            const callAI = (p, c) => retagCall(p, c, { spec: summarizeSeatOf(settings.summarize, 'retag'), shouldStop: () => aiLeft <= 0, acceptTruncated: true })
            const done = []

            for (const job of [...state.jobs]) {
                if (!timeOk()) break
                notes = await notesAll()
                // 機械:改名之舊值筆記;新增類別之 categoryRaw 恰為該類別者(摘要時模型已給過此類別,零 AI)
                const mech = jobScope(job, notes, cur).mechanical.slice(0, mechLeft)
                if (mech.length) intend(mech, job.kind === 'rename' ? job.field : 'category', job.kind === 'rename' ? job.to : job.category, job)
                for (const n of mech) {
                    if (job.kind === 'rename') await applyChange(n, job.field, job.to)
                    else {
                        await applyChange(n, 'category', job.category)
                        job.judged.push(n.id)
                    }
                    det.mechChanged++
                    mechLeft--
                }
                if (mech.length) save()
                const left = jobScope(job, await notesAll(), cur)
                if (left.mechanical.length === 0 && left.ai.length === 0) {
                    done.push(job) // 機械分頁未盡者下輪續
                    continue
                }
                if (job.kind === 'rename' || left.ai.length === 0) continue
                const judged = new Set(job.judged)
                const scopeOf = (list) => jobScope(job, list, cur).ai.filter((n) => !judged.has(n.id))
                if (aiLeft <= 0) continue
                const rounds = Math.ceil(aiLeft / (batchSize * parallel))
                /**
                 * 判過即記(含失敗達 RETAG_MAX_FAILS 次者;避免永遠卡在同一篇)
                 * @param {Object} n 輸入筆記
                 */
                const markJudged = (n) => {
                    judged.add(n.id)
                    job.judged.push(n.id)
                }
                // 措辭避開批次機制之常態字樣(「未被模型完整涵蓋」等):重標只在分類法變更時發生,失敗須被看見。
                //   退役類別之工作:維持原類別＝留在清單外 → 登錄待判 SS9(使用者;stores/noteHolds)——只記日誌會使之無處可追
                //   先登錄後計次:登錄失敗者次數不變,下次再登錄。登錄或存檔失敗者,批次機制於同一輪內再落帳一次:已計過者不重複計,原因取第一次者
                const counted = new Map()
                const bumpFail = async (n, reason) => {
                    const seen = counted.get(n.id)
                    if (seen?.done) return
                    const why = seen?.why ?? reason
                    counted.set(n.id, { why, done: false })
                    const fails = (job.fails[n.id] || 0) + 1
                    if (fails >= RETAG_MAX_FAILS) {
                        const offList = job.reason === 'retire' && !cur.categories.includes(n.category)
                        if (offList && holds) {
                            if (openRun()) save()
                            await putRetagHold(holds, n, { category: n.category, why, fails, nowIso, doneAts })
                            det.holdsAdded++
                        }
                        markJudged(n)
                        log.warn(`分類法：筆記 ${n.id} 重判 ${RETAG_MAX_FAILS} 次未成（${why}），本工作略過之（${offList ? `仍在已退役之類別「${n.category}」${holds ? '，已登錄待判 SS9' : ''}` : '維持原類別'}）`)
                    }
                    counted.set(n.id, { why, done: true })
                    job.fails[n.id] = fails
                }
                const r = await runAiBatchStage({
                    log,
                    batchSize,
                    parallel,
                    rounds,
                    shouldStop: () => !timeOk() || aiLeft <= 0,
                    pickPool: async (limit) => {
                        counted.clear()
                        return scopeOf(await notesAll()).slice(0, Math.min(limit, aiLeft))
                    },
                    buildPrompt: async (batch) => domain.buildPrompt(batch.map((n) => ({
                        title: n.title,
                        category: n.category,
                        summary: n.summary,
                        points: sectionItemsOf(readMd(n.file)?.body, NOTE_SECTION_TITLES.keyPoints),
                    })), { focus: { reason: job.reason, category: job.category } }),
                    checkResult: (data, batch) => isarr(data) && data.some((it) => domain.isValidItem(it, batch.length)),
                    isValidItem: (it, batch) => domain.isValidItem(it, batch.length),
                    indexOf: (it) => it.index,
                    callAI,
                    applyItem: async (item, n, meta = {}) => {
                        aiLeft--
                        det.aiJudged++
                        // 新增類別之工作:非落點筆記之平移不採(taxonomy.retagTargetOf;維持原類別)
                        const to = retagTargetOf(job, n, item.category, cur)
                        if (to !== item.category) det.aiLateral++
                        if (to !== n.category) {
                            // 產出鏈:本批 AI 呼叫之實際成交條目(遞補時為遞補者)
                            const providerId = String(meta.providerId || '')
                            intend([n], 'category', to, job)
                            await applyChange(n, 'category', to, { seat: seatLabel, provider: providerId, ...(providerId ? { promptFp: promptFpOnce() } : {}) })
                            det.aiChanged++
                        }
                        else det.aiKept++
                        markJudged(n)
                        save()
                        return { judged: 1 }
                    },
                    onMissed: async (n) => {
                        aiLeft--
                        await bumpFail(n, '模型未涵蓋或回覆不在清單')
                        save()
                    },
                    onBatchFailed: async (batch) => {
                        for (const n of batch) {
                            aiLeft--
                            await bumpFail(n, '重標批次未成')
                        }
                        save()
                    },
                })
                aiCalls += r.aiCalls
                det.aiAttempts += r.aiAttempts
                det.failedBatches += r.failedBatches
                det.missed += r.missed
                if (r.aborted) break
                const after = jobScope(job, await notesAll(), cur)
                if (after.mechanical.length === 0 && after.ai.length === 0) done.push(job)
            }

            if (done.length) {
                const ids = new Set(done.map((j) => j.id))
                state.jobs = state.jobs.filter((j) => !ids.has(j.id))
                for (const j of done) {
                    state.history.push({ at: nowIso, version: state.version, event: 'done', job: j.id, judged: j.judged?.length || 0 })
                    log.info(`分類法：重標工作完成——${describe(j)}`)
                }
                save()
            }
            det.jobsDone = done.length
            det.jobsPending = state.jobs.length
            finish()
            return stdReport({
                stats: { in: det.mechChanged + det.aiJudged, out: changed, skip: det.aiKept, fail: det.failedBatches + det.missed + det.mdFailed, aiCalls },
                detail: { ...det, changed },
            })
        },
    }
}

export default stageRetag
