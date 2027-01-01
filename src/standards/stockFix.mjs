// stockFix.mjs — 筆記之檢定標準存量處置:預演(plan)→ 套用(apply;處置帳可回退)→ 連鎖斷言(verify)→ 回退(rollback)
//
// 【目標取自符合度掃描】與每輪掃描同一判定(standards/audit 之 SS2、SS3、SS4、SS6、SS11):只處置現行違反者(已豁免者不在其列)。
//   修法為 ops/noteStockFix 之 noteFixOf(與筆記同步、還原筆記同一函數):只動內容章、標題、概念、樣本期間與限制、證據等級,
//   [[連結]] 與網址不轉;SS4 須原文(抓取套件之原文取得;不可得者不修)。套用時逐篇以現值重算(已不須修者列 stale)。
// 【修不了者入待判】可確定修正之外者(缺欄位、擠標籤有段非既有概念、SS4 之標題或一句話重點含原文沒有之數字、讀不到來源章或投影章而不動之本文…)逐筆登錄待判:物件 note、
//   該標準、負責者 user、期限同 stores/noteHolds(noteHoldDeadlineOf);下一步同筆記同步入口之筆記待判(NOTE_HOLD_NEXT:使用者修正 md 後由
//   筆記同步重驗,合格即結案;或豁免)——修不了者不得留在庫中而無負責者。已有未結或已豁免之同鍵登錄者不重登。
//   套用時以現行之 md 與記錄重判該標準:預演之後已合格或筆記已不在者不登錄,列 stale;md 讀不到或屬性區塊不可信者照登錄(計畫已列為修不了,須由使用者處理)。
// 【只動筆記,連鎖交呼叫端】記錄同步 title／concepts／summary 與 syncHash(原有才寫)、stdFixes 留痕「存量 SSx：…」;不寫 knowledgeChangedAt
//   (形式修正不是內容變更,不觸發下游重判)。讀筆記之下游所需之連鎖由呼叫端依套用之回傳處置:titleChanged(標題有變——顯示本篇標題之
//   下游投影須更新)、contentChanged(內容章有變)、consumed(記錄已有下游處理時刻 extractedAt——內容或標題有變者下游須重設基準)、
//   conceptKeys(SS6／SS2 改概念之分群鍵 removed／added——以概念分群之下游據以列出受影響之產物)、renameKeysObsolete(詞彙表 conceptRenames
//   中之多概念鍵:拆開後已無標籤用之,改詞彙表屬安裝方)。
// 【處置帳】抓取套件之帳協定(opt.ledgerFile;未給為 deps.dirs.state 下之 STOCK_LEDGER_FILE——四工作與宿主同一本帳,本模組只讀寫自己之列):
//   筆記列 { at, object:'note', id, stds, changes, titleChanged, contentChanged(同套用之回傳;他工作驗連鎖、回退時讀之,不必解讀 changes 之字樣),
//   body:'parts'|'whole'(本文逐段或整份為單位), split:'sections'(逐段之切法), syncPending?:true(檔頭【尚未同步之編修】), before:{ kca(處置前之 knowledgeChangedAt), consumed, units, record }, after:{ units, record }, file }——
//   只記該次處置實際修改之單位:md 之 front 各鍵(`front:<鍵>`)與本文之段(首段 `head`、各章 `section:<章名>#<同名序>`、來源章或投影章之後由一級標題起之
//   段落 `tail#<序>`——鍵不含其標題文字,標題轉正體不致使段序不同;修法不增刪段,處置前後之段序不同時本文為單一單位 `body`),記錄之非同步欄位(證據等級、限制、樣本期間、stdFixes…;同步欄位 title／concepts／summary／syncHash 由 md 重算)。
//   處置前不存在之單位不列於 before(回退時刪除)。待判列 { at, object:'hold', id:登錄鍵, stds, before:{ hold }, hold:登錄鍵 };回退列 { at, rollbackOf, object, id }。
//   各列另有 seq(同一時刻之列之序號,自 0 起;同一時刻再次套用者接續編號):回退列帶 rollbackOfSeq 與之對應,同一時刻之兩次處置不互相排除。
//   作廢列為 { at, rollbackOf, rollbackOfSeq, object, id, voided:'write-failed'|'interrupted' }:該筆記帳而 md(待判則為登錄)沒有寫入,讀帳時與已回退者同樣排除。
//   無 split 之列為本欄位之前所寫:單位以當時之切法(`\n(?=## )`,各段以換行接回)取得,回退時照舊法切——以現行切法取之,程式碼區塊內含 `## ` 或標題寫法不是
//   「## 章名」者之鍵對不上而停在半還原。
//   先記帳、再寫 md、回讀驗、寫記錄:記帳失敗者 md 與記錄皆未動;其後之步驟失敗亦可依帳回退。讀帳(readNoteStockLedger)遇無法解析之列即拋(allowBad 才略過)。
// 【寫入前核對】(stores/noteFile)寫回 md 之前重讀全文,與本次讀到者不同即不寫(套用、回退皆列 errors),留待下次;比對、記帳與寫入為一段同步程式,其間沒有等待。
// 【中斷後重跑】任一步失敗或行程中止後,以同一計畫(回退則以同一批帳列)再執行一次即完成。線索為標記檔 <處置帳>.note-apply.json、<處置帳>.note-rollback.json
//   (抓取套件之 openRunOf:第一次寫入前建立、正常結束而沒有未完之列即刪除)與帳列本身:
//   套用 —— 前次執行未完之帳列先續作:md 未寫者附作廢列後照計畫重做;md 已寫者補寫記錄(非同步欄位仍為處置前之值者才寫;使用者已改標題、概念或重點者不寫同步
//     欄位,留給筆記同步偵測),並列入 applied(呼叫端之連鎖沒有收過)。續作失敗者列 errors,本次不再處置該篇,帳列留待下次。
//   回退 —— 逐單位比現值,已還原之單位略過;記錄只寫一次,沒有「先清空」之中間狀態。前次已還原而通知未交付者,其 notes 於完成之那一次列出。
// 【回退＝撤銷該次處置之效果】(抓取套件之回退防護 rollbackPlanOf)md 之單位與記錄之非同步欄位逐單位比現值:＝after 者寫回 before(處置前不存在者刪除)、
//   已＝before 者已完成、皆不是者(其後被改動——使用者手改、下游之章)不動並報衝突;單位彼此獨立(未衝突者照回)。未修改之單位(下游投影之章、
//   使用者新增之章與鍵)一律不動。組回之 md 原子寫並回驗;同步欄位以組回之 md 同一讀法重算(原有 syncHash 者重算之)。有衝突之列不記回退列
//   (仍列於帳),opt.acceptCurrent 記取代列。記錄或 md 已不在、或屬性區塊讀不到者為衝突,該列不寫任何東西;md 暫時讀不到者列 errors。記錄之還原與刪鍵為一次寫入
//   (集合之 replace;集合之 patch 刪不了鍵)。先讀帳:帳上已回退、已作廢、已接受現值之列與重複給者不再處置,列於回傳之 skipped(抓取套件之 rollbackRowsOf)。
// 【尚未同步之編修】(stores/noteSync 之 syncPendingOf)改寫前之 md 與記錄之同步雜湊不符者,使用者已改標題、概念或重點而筆記同步尚未讀到:套用與回退照改 md 與記錄之
//   非同步欄位,但不寫同步欄位——照寫即以新雜湊蓋掉該次編修,下次同步不再報內容變更,下游不重判。套用之帳列記 syncPending:true,連鎖斷言不以雜湊不符為問題。
// 【屬性區塊之未改各列逐字保留】改寫一律經 core/md/md 之 rewriteMdText:使用者或他工具所加之屬性、清單與註解不因處置或回退而遺失。
// 【屬性區塊讀不到者不寫】(core/md/md 之 mdFrontProblemOf)md 讀得到而屬性區塊讀不到、沒有標題、概念或限制讀不成陣列,或本文起首另有一段屬性區塊者,照寫即以空值覆寫
//   記錄之標題與概念:預演逐篇查,一律列修不了(掃描沒有報任何違反者亦列;套用時入待判)、套用列 errors、連鎖斷言列 problems、回退列為衝突,md 與記錄皆不動。
//   套用之 errors 只收預演時正常而套用時才讀不到者;預演時即讀不到者已在計畫之 unfixable,登錄待判。
// 【記錄之寫入】集合之 patch 為深合併(陣列依索引合併):會殘留舊值者以整筆一次寫入,寫後逐欄回驗——與筆記同步同一實作(stores/notePatch)。
// 【呼叫端負責】取執行鎖、一致備份、使用者同意(正式庫)。本模組不取鎖、不呼叫 AI。

import isobj from 'wsemi/src/isobj.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import {
    STATUS, strOf, docTextOf, cutAtChar, holdKey, noteConsumedOf, readJsonlRows, stockLedgerFileOf, stockAtOf, stockLedgerRowsOf, stockLedgerWriter, appendRollbackRow, rollbackPlanOf, rollbackRowsOf, rollbackWriteOf,
    rowKeyOf, openRunOf, sameValue, stockErrorOf, holdStockUnfixable, rollbackStockHold, stockHoldProblems
} from '../core/capturePackage.mjs'
import { strictReader, countOf, boolOf, strListOf } from '../core/strictOpts.mjs'
import { readMd, rewriteMdText, parseFrontmatter, mdFrontProblemOf } from '../core/md/md.mjs'
import { checkNote, conceptLabelProblem, noteMaterialOf, standardsVocabOf } from './noteStandards.mjs'
import { auditSummarizeStandards } from './audit.mjs'
import { noteFixOf, NOTE_FIX_STDS } from '../ops/noteStockFix.mjs'
import { syncPendingOf, syncPatchOf } from '../stores/noteSync.mjs'
import { knownConceptOf } from '../stores/knownConcepts.mjs'
import { noteHoldDeadlineOf, NOTE_HOLD_NEXT } from '../stores/noteHolds.mjs'
import { NOTE_FILE_CHANGED, readNoteFile, replaceNoteFile } from '../stores/noteFile.mjs'
import { patchNoteRecord } from '../stores/notePatch.mjs'
import { NOTE_WRITE_STAGE, noteProducedOf, withProducedFront } from '../stores/noteProduced.mjs'
import { BODY_SPLIT, noteUnitsOf, changedUnitsOf, composeNoteMd, unitsWrittenOf, conceptKeysOf } from '../stores/noteUnits.mjs'

/** 修不了者之待判物件(與筆記同步入口之筆記待判同一物件:同步重驗合格即結案) */
const HOLD_OBJECT = 'note'

/** 記錄之同步欄位(由 md 重算;不入帳列之單位——檔頭【處置帳】) */
const SYNC_KEYS = Object.freeze(['title', 'concepts', 'summary', 'syncHash'])

/** 預演之 opt 之可用鍵 */
const PLAN_OPT_KEYS = Object.freeze(['stds', 'ids', 'limit', 'material', 'at'])

/** 套用之 opt 之可用鍵 */
const APPLY_OPT_KEYS = Object.freeze(['at', 'ledgerFile', 'stamp'])

/** 回退之 opt 之可用鍵 */
const ROLLBACK_OPT_KEYS = Object.freeze(['at', 'ledgerFile', 'acceptCurrent'])

/** 讀帳之 opt 之可用鍵 */
const LEDGER_OPT_KEYS = Object.freeze(['since', 'at', 'allowBad'])

/**
 * 詞彙表 conceptRenames 中之多概念鍵(SS6 之修正把擠一標籤之多概念拆開——拆開後已無標籤用此鍵;改詞彙表屬安裝方,列出供其一併處理)
 *
 * @param {Object} [vocab] 輸入詞彙表(取 conceptRenames;未給回空陣列)
 * @returns {Array} 回傳多概念鍵陣列
 * @example
 * console.log(renameKeysObsoleteOf({ conceptRenames: { '甲、乙': '甲', '丙': '丁' } }))
 * // => [ '甲、乙' ]
 */
export function renameKeysObsoleteOf(vocab) {
    const renames = isobj(vocab?.conceptRenames) ? vocab.conceptRenames : {}
    return Object.keys(renames).filter((k) => /^多概念/.test(conceptLabelProblem(k)))
}

/**
 * 筆記之 SS4 材料(與 checkNote／符合度掃描同一定義:原文標題＋摘要當時送出之內文;原文不可得回 undefined——不修 SS4)
 *
 * @param {Object} stores 輸入集合(docs、docTexts)
 * @param {Object} rec 輸入筆記記錄
 * @param {Object} md 輸入 md { front, body }
 * @returns {Promise} 回傳 Promise,resolve 回傳材料字串或 undefined
 */
async function noteMaterialFor(stores, rec, md) {
    const src = rec?.docId ? await docTextOf(stores, rec.docId) : null
    const m = noteMaterialOf(src, rec, md?.body)
    return typeof m === 'string' ? m : undefined
}

/**
 * 現行之筆記 md(處置用):讀不到或屬性區塊不可信即拋
 *
 * @param {String} file 輸入 md 路徑
 * @param {String} none 輸入檔案不存在時之訊息
 * @returns {Object} 回傳 { raw, md }
 * @throws {Error} 讀不到、或屬性區塊讀不到或不完整(mdFrontProblemOf)時拋出
 */
function trustedNoteOf(file, none) {
    const { raw, md, error } = readNoteFile(file)
    if (error) throw error
    if (!md) throw new Error(none)
    const problem = mdFrontProblemOf(md)
    if (problem) throw new Error(problem)
    return { raw, md }
}

/**
 * 處置帳之路徑(寫入目標):opt.ledgerFile 給了而非非空字串(含只有空白者)即拋,不退回預設之處置帳;未給取 deps.dirs.state 下之 STOCK_LEDGER_FILE
 *
 * @param {Object} deps 輸入依賴物件
 * @param {*} opt 輸入設定物件(未給可)
 * @param {String} where 輸入函數名(錯誤訊息用)
 * @param {Array<String>} keys 輸入該入口之 opt 可用鍵
 * @returns {String} 回傳路徑
 * @throws {Error} opt 給了而非一般物件或含不認得之鍵、opt.ledgerFile 無效、或兩處皆未給時拋出
 */
function ledgerFileOf(deps, opt, where, keys) {
    return stockLedgerFileOf(deps, { ledgerFile: strictReader(where, opt, 'opt', keys).strictPath('ledgerFile', null, { nonBlank: true }) }, where)
}

/**
 * 是否為本模組之帳列:筆記列(stds 皆為筆記標準),或筆記之待判列(登錄鍵之物件為 note、stds 皆為筆記標準)
 *
 * @param {*} r 輸入帳列
 * @returns {Boolean} 回傳是否為本模組之列
 */
function isNoteRow(r) {
    if (!isobj(r) || !isarr(r.stds) || !r.stds.length || !r.stds.every((s) => NOTE_FIX_STDS.includes(s))) return false
    if (r.object === 'note') return true
    return r.object === 'hold' && strOf(r.hold || r.id).startsWith(`${HOLD_OBJECT}:`)
}

/**
 * 預演:列出各篇筆記之處置(不寫任何東西)
 *
 * @param {Object} deps 輸入 { stores:{ notes(select／get), docs?, docTexts?(SS4 之原文), holds?(使用者豁免), cores?(既有概念之來源;選讀) },
 *   vocab?(resolveSummarizeVocab 之產物;未給＝清單檢查略過、SS11 不判不修), clock?, locale?(語言設定;SS3 之判定與修正依之,未給＝臺灣正體) }
 * @param {Object} [opt={}] 輸入設定物件
 * @param {Array} [opt.stds] 輸入只處置這些標準(NOTE_FIX_STDS 之子集;未給＝全部,空陣列＝一項都不處置;其他 id 略過;非陣列、元素非非空字串即拋)
 * @param {Array} [opt.ids] 輸入只處置這些筆記 id(未給＝全部,空陣列＝一篇都不處置;非陣列、元素非非空字串即拋)
 * @param {Integer} [opt.limit] 輸入每種「修正之標準組合」至多幾篇(正整數或其十進位數字字串,未給＝不限;其他即拋;依掃描之序,同一組合之第 limit＋1 篇起不列;
 *   修不了者照列)
 * @param {Boolean} [opt.material=true] 輸入 SS4 是否讀原文判定與修正;false 時 SS4 不處置;非布林即拋
 * @param {String} [opt.at] 輸入預演時刻(帶時差:YYYY-MM-DDTHH:mm:ss[.sss] 加 Z 或 ±hh:mm;未給〔undefined、null、空字串〕取 deps.clock.iso8()——回空值者取現在,
 *   其餘同判準——無時鐘亦取現在)
 * @returns {Promise} 回傳 Promise,resolve 回傳 { at, stds,
 *   items:[{ object:'note', id, stds, changes:[{ std, what }], skipped:[{ std, what }], titleChanged, contentChanged, conceptKeys:{ removed, added }, consumed }],
 *   unfixable:[{ id, std, detail }](未修之標準,與有修正而仍有殘留者——擠標籤未拆之段、SS3 轉正體會改分群鍵而不改之概念;後者之 detail 為不改之理由;
 *   屬性區塊讀不到或不完整而沒有違反任何標準者亦列一筆,std 為 SS2〔不在 stds 者取 stds 之第一個〕、detail 為原因),
 *   unread:[{ id, detail }](範圍內而 md 讀不到之筆記:未能判定,不在 items 與 unfixable;detail 為「md 不存在」或「md 暫時讀不到（原因）」),
 *   renameKeysObsolete:Array, counts:{ violations:{ 標準: 掃描之違反數 }, items, unfixable, fixes:{ 標準: 篇數 } } };stds 或 ids 為空陣列者為空計畫
 *   (items、unfixable、unread 皆空,counts.violations 為 {}),不讀任何集合與 md
 * @throws {Error} deps.stores.notes 缺 select／get 方法、deps.vocab 給了而非本套件解析後之詞彙表,或 opt 非一般物件、含不認得之鍵(訊息列可用鍵)、決定處置範圍之鍵
 *   (stds、ids、limit、material)給了而無效時拋出(invalid opt.<鍵>: …;先於讀任何集合——靜默改用預設即處置全部);opt.at(或未給時 deps.clock.iso8())非帶時差之
 *   時刻字串時拋出(invalid opt.at: …／invalid deps.clock.iso8(): …;亦先於讀任何集合)
 * @example
 * need test in nodejs.
 *
 * const plan = await planNoteStockFix({ stores, vocab, clock }, { stds: ['SS3', 'SS6'] })
 * console.log(plan.items.map((x) => [x.id, x.stds]), plan.unfixable.length)
 */
export async function planNoteStockFix(deps, opt = {}) {

    //check
    const stores = deps?.stores
    if (!isobj(stores) || !isfun(stores.notes?.select) || !isfun(stores.notes?.get)) {
        throw new Error('planNoteStockFix 需要 deps.stores.notes（具 select／get 方法）')
    }
    const vocab = standardsVocabOf(deps.vocab, 'planNoteStockFix 之 deps.vocab')
    // 決定處置範圍之鍵:給了而無效即拋,先於讀任何集合(core/strictOpts)
    const rd = strictReader('planNoteStockFix', opt, 'opt', PLAN_OPT_KEYS)
    const wantStds = strListOf(rd, 'stds') ?? NOTE_FIX_STDS
    const wantIds = strListOf(rd, 'ids')
    const limit = countOf(rd, 'limit', Infinity)
    const useMaterial = boolOf(rd, 'material', true)

    const stds = [...new Set(wantStds.filter((s) => NOTE_FIX_STDS.includes(s)))]
    const ids = wantIds ? new Set(wantIds) : null
    const at = stockAtOf(deps, opt)
    const items = []
    const unfixable = []
    const unread = []
    const violations = {}
    const fixes = {}
    const done = () => ({
        at,
        stds,
        items,
        unfixable,
        unread,
        renameKeysObsolete: stds.includes('SS6') ? renameKeysObsoleteOf(vocab) : [],
        counts: { violations, items: items.length, unfixable: unfixable.length, fixes },
    })
    if (!stds.length || ids?.size === 0) return done()

    // 掃描(與每輪掃描同一判定;SS4 須以原文判)→ 依筆記彙整各標準之違反(依標準之序、各標準內依掃描之序)
    //   稽核只列違反標準者:屬性區塊讀不到或不完整而未違反任何標準者(標題取自記錄、另一段區塊落在本文)亦須由使用者處理,於此一併收下
    const lost = new Map()
    const seen = new Set()
    const onNote = (n, md) => {
        seen.add(n.id)
        const p = !ids || ids.has(n.id) ? mdFrontProblemOf(md) : ''
        if (p) lost.set(n.id, p)
    }
    const audit = await auditSummarizeStandards({ stores, vocab, locale: deps.locale }, { only: stds, material: useMaterial, onNote })
    // md 讀不到之筆記:稽核於範圍內各標準皆記未能判定(不受豁免)而不列違反,於此列明(不列即與「沒有問題」無從分辨)
    for (const id of new Set(stds.flatMap((s) => audit.standards[s].undetermineds).map((x) => x.id))) {
        if (seen.has(id) || (ids && !ids.has(id))) continue
        const { error } = readNoteFile((await stores.notes.get(id))?.file)
        unread.push({ id, detail: error ? `md 暫時讀不到（${error.code}）` : 'md 不存在' })
    }
    const byNote = new Map()
    for (const s of stds) {
        const b = audit.standards[s]
        violations[s] = b?.violation || 0
        for (const v of b?.violations || []) {
            const id = strOf(v.id).split('#')[0]
            if (ids && !ids.has(id)) continue
            if (!byNote.has(id)) byNote.set(id, [])
            byNote.get(id).push({ std: s, detail: v.detail })
        }
    }
    // 既有概念(SS6 之擠標籤拆分條件;與新進、同步同一實作)
    const knownConcept = byNote.size ? await knownConceptOf(stores) : () => false
    const perKey = {}
    for (const [id, vs] of byNote) {
        const rec = await stores.notes.get(id)
        const md = rec ? readMd(rec.file) : null
        if (!rec || !md) {
            for (const v of vs) unfixable.push({ id, std: v.std, detail: '記錄或 md 讀不到' })
            continue
        }
        const problem = mdFrontProblemOf(md)
        if (problem) {
            for (const v of vs) unfixable.push({ id, std: v.std, detail: problem })
            continue
        }
        const material = vs.some((v) => v.std === 'SS4') && useMaterial ? await noteMaterialFor(stores, rec, md) : undefined
        const fix = noteFixOf(md, rec, { stds: vs.map((v) => v.std), vocab, knownConcept, locale: deps.locale, ...(material !== undefined ? { material } : {}) })
        const fixed = new Set(fix.changes.map((c) => c.std))
        // 未修之標準列修不了;有修正而仍有殘留者亦列為修不了(擠標籤有段非既有概念而未拆;該標準有 skipped 之項——如 SS3 之概念轉正體會改分群鍵而不改):
        //   殘留不列,套用後重掃之不合格即多於修不了者,呼叫端之回退判準(不合格多於修不了)誤判為須回退
        for (const v of vs) {
            const skipped = fix.skipped.filter((s) => s.std === v.std)
            const residual = (v.std === 'SS6' && isarr(fix.front.concepts) && fix.front.concepts.some((c) => conceptLabelProblem(c))) || skipped.length > 0
            if (!fixed.has(v.std) || residual) unfixable.push({ id, std: v.std, detail: skipped.length ? skipped.map((s) => s.what).join('；') : v.detail })
        }
        if (!fix.changes.length) continue
        const key = [...fixed].sort().join('+')
        perKey[key] = (perKey[key] || 0) + 1
        if (perKey[key] > limit) continue
        items.push({ object: 'note', id, stds: [...fixed], changes: fix.changes, skipped: fix.skipped, titleChanged: fix.titleChanged, contentChanged: fix.contentChanged, conceptKeys: fix.conceptKeys, consumed: noteConsumedOf(rec) })
        for (const s of fixed) fixes[s] = (fixes[s] || 0) + 1
    }
    for (const [id, detail] of lost) if (!byNote.has(id)) unfixable.push({ id, std: stds.includes('SS2') ? 'SS2' : stds[0], detail })
    return done()
}

/**
 * 續作一筆中斷之筆記列(檔頭【中斷後重跑】)
 *
 * @param {Object} stores 輸入集合
 * @param {Object} r 輸入筆記列
 * @returns {Promise} 回傳 Promise,resolve 回傳 'done'(md 為處置後,記錄已補齊)、'unwritten'(md 未寫)或 'gone'(記錄或 md 已不在,無可續作)
 * @throws {Error} md 讀不到、屬性區塊不可信、或記錄寫入失敗時拋出(留待下次)
 */
async function resumeNoteRow(stores, r) {
    const cur = await stores.notes.get(r.id)
    const f0 = cur ? readNoteFile(r.file) : null
    if (f0?.error) throw f0.error
    if (!f0?.md) return 'gone'
    const { md } = trustedNoteOf(r.file, '')
    const u = { body: r.body, split: r.split, before: r.before.units, after: r.after.units }
    const w = unitsWrittenOf(md, u)
    if (!w.written) return 'unwritten'
    // 非同步欄位:仍為處置前之值者寫為處置後之值;其後被改動者不動
    const todo = rollbackPlanOf(cur, { before: r.before.record, after: r.after.record }).done
    const patch = Object.fromEntries(todo.map((k) => [k, r.after.record[k]]))
    // 同步欄位:去掉本次處置後之 md 與記錄之雜湊相同(標題、概念、重點沒有其他變更)才一併寫;不同者為使用者之編修,留給筆記同步偵測
    const undone = parseFrontmatter(composeNoteMd(md, r.body, u.before, w.units, r.split))
    if (!syncPendingOf(cur, undone)) Object.assign(patch, syncPatchOf(cur, md))
    if (Object.keys(patch).length) await patchNoteRecord(stores.notes, cur, patch, { label: '存量處置' })
    return 'done'
}

/**
 * 續作一筆中斷之待判列
 *
 * @param {Object} stores 輸入集合
 * @param {Object} r 輸入待判列
 * @returns {Promise} 回傳 Promise,resolve 回傳 'done'(該次已登錄且未結)、'unwritten'(登錄未落地)或 'gone'(其後已由他處處置)
 * @throws {Error} 未開 holds 集合時拋出
 */
async function resumeHoldRow(stores, r) {
    if (!isfun(stores.holds?.get)) throw new Error('未開 holds 集合，修不了之存量未登錄待判')
    const cur = await stores.holds.get(r.id)
    if (cur?.status === 'open' && cur.since === r.at) return 'done'
    return sameValue(cur ?? null, r.before?.hold ?? null) ? 'unwritten' : 'gone'
}

/**
 * 修不了之項於套用當下是否仍須處理:以現行之 md 與記錄重判該標準
 *
 * @param {Object} stores 輸入集合
 * @param {String} id 輸入筆記 id
 * @param {String} std 輸入標準
 * @param {Object} ctx 輸入 { vocab, locale }
 * @returns {Promise} 回傳 Promise,resolve 回傳布林值:筆記已不在、或該標準已合格(或不適用)者為 false;md 讀不到或屬性區塊不可信者為 true(須由使用者處理)
 */
async function stillUnfixable(stores, id, std, ctx) {
    const rec = await stores.notes.get(id)
    if (!rec) return false
    const { md } = readNoteFile(rec.file)
    if (!md || mdFrontProblemOf(md)) return true
    const material = std === 'SS4' ? noteMaterialOf(rec.docId ? await docTextOf(stores, rec.docId) : null, rec, md.body) : undefined
    const r = checkNote({ front: md.front, body: md.body, record: rec }, { ...ctx, only: [std], material }).find((x) => x.std === std)
    return r?.status === STATUS.VIOLATION || r?.status === STATUS.UNDETERMINED
}

/**
 * 套用預演之計畫:逐篇以現值重算再寫(記帳、md 原子寫、回讀驗、寫記錄與回驗);修不了者登錄待判;不碰下游(連鎖交呼叫端,檔頭)。
 *   任一步失敗或行程中止後,以同一計畫再執行一次即完成(檔頭【中斷後重跑】)
 *
 * @param {Object} deps 輸入 { stores:{ notes(select／get／patch／replace), docs?, docTexts?, holds?(修不了者之待判;未開者列入 errors), cores? },
 *   vocab?(同預演), dirs?:{ state }(處置帳之預設位置), clock? }
 * @param {Object} plan 輸入 planNoteStockFix 之產物(取 items 中 object 為 note 者〔其 stds 無筆記標準者不修、列 stale〕、unfixable 中筆記標準者、stds)
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.at] 輸入處置時刻(帶時差:YYYY-MM-DDTHH:mm:ss[.sss] 加 Z 或 ±hh:mm;帳列之 at、待判之登錄時刻與期限起點;
 *   未給〔undefined、null、空字串〕取 deps.clock.iso8()——回空值〔undefined、null、空字串〕者取現在,其餘同判準——無時鐘亦取現在)
 * @param {String} [opt.ledgerFile] 輸入處置帳(JSONL)絕對路徑(未給為 deps.dirs.state 下之 STOCK_LEDGER_FILE;非非空字串即拋——寫入目標不改用預設)
 * @param {String} [opt.stamp] 輸入產出鏈所記之輪次 stamp(14 碼;維運呼叫屬輪次外,未給＝null)
 * @returns {Promise} 回傳 Promise,resolve 回傳 { at,
 *   applied:[{ id, stds, titleChanged, contentChanged, consumed, conceptKeys:{ removed, added } }](供呼叫端連鎖下游),
 *   counts:{ 標準: 篇數, held?: 新登錄之待判數 }, held:[{ key, id, std }](新登錄之待判), alreadyHeld:Array(已有未結或已豁免之登錄鍵),
 *   stale:Array(現值已不須處理之筆記 id:已不須修者,與修不了者於預演後已合格或筆記已不在者;不重複), errors:[{ id, object, error }](object 為 'note';
 *   含寫入前發現 md 已被改動而未寫者), ledger:Array(本次寫入之帳列,含續作完成之前次帳列;作廢者不列), ledgerFile, renameKeysObsolete:Array }
 * @throws {Error} deps.stores.notes 缺 select／get／patch 方法、deps.vocab 給了而非本套件解析後之詞彙表、處置帳之路徑皆未給、opt 非一般物件或含不認得之鍵(訊息列可用鍵)、
 *   opt.ledgerFile 給了而非非空字串(invalid opt.ledgerFile: …)時拋出;
 *   opt.at(或未給時 deps.clock.iso8())非帶時差之時刻字串時拋出(invalid opt.at: …／invalid deps.clock.iso8(): …),
 *   待判期限超出年份 9999 時拋 RangeError;未完之前次執行之標記檔讀不到或無法解析時拋出;皆於任何寫入之前
 * @example
 * need test in nodejs.
 *
 * const r = await applyNoteStockFix({ stores, vocab, dirs, clock }, plan)
 * console.log(r.applied.filter((x) => x.titleChanged).map((x) => x.id), r.held.length, r.errors)
 */
export async function applyNoteStockFix(deps, plan, opt = {}) {

    //check
    const stores = deps?.stores
    if (!isobj(stores) || !isfun(stores.notes?.select) || !isfun(stores.notes?.get) || !isfun(stores.notes?.patch)) {
        throw new Error('applyNoteStockFix 需要 deps.stores.notes（具 select／get／patch 方法）')
    }
    const vocab = standardsVocabOf(deps.vocab, 'applyNoteStockFix 之 deps.vocab')
    const ledgerFile = ledgerFileOf(deps, opt, 'applyNoteStockFix', APPLY_OPT_KEYS)
    opt = opt ?? {}

    // 處置時刻(帳列之 at、待判之登錄時刻與期限起點)須帶時差:於任何讀寫之前驗,期限亦先算——到登錄待判處才拒收時,改寫與帳列已落地。
    //   opt.at 給了而不合即拋;未給取 deps.clock.iso8()(抓取套件之 stockAtOf)
    const at = stockAtOf(deps, opt)
    const deadline = noteHoldDeadlineOf(at)
    // 未完之前次執行(檔頭【中斷後重跑】):其帳列於計畫之前先續作
    const run = openRunOf(`${ledgerFile}.note-apply.json`, at)
    const openRows = run.ats.length || run.rows.length
        ? readNoteStockLedger(ledgerFile, { allowBad: true }).filter((r) => run.ats.includes(r.at) || run.rows.includes(rowKeyOf(r)))
        : []
    const { log, rows: ledger } = stockLedgerWriter(ledgerFile, at, { seq: true })
    const applied = []
    const counts = {}
    const held = []
    const alreadyHeld = []
    const stale = []
    const errors = []
    const left = [] // 本次結束時仍未完之帳列之鍵
    const bump = (stds) => {
        for (const s of stds) counts[s] = (counts[s] || 0) + 1
    }
    const setStale = (id) => {
        if (!stale.includes(id)) stale.push(id)
    }
    // 已記帳而 md 未寫之列:附作廢列,自本次之列移除;作廢列亦寫不進者回 false(留待重跑)
    const voidRow = (row) => {
        try {
            appendRollbackRow(ledgerFile, row, at, { voided: 'write-failed' })
        }
        catch {
            return false
        }
        ledger.splice(ledger.indexOf(row), 1)
        return true
    }
    const resumed = new Set() // 前次執行已寫而於本次續作完成者:筆記之 id、待判之鍵
    const blocked = new Set() // 續作失敗者:本次不再處置(帳上之原列尚未了結,另記一列即成重複)
    for (const r of openRows) {
        try {
            const x = r.object === 'hold' ? await resumeHoldRow(stores, r) : await resumeNoteRow(stores, r)
            if (x === 'unwritten') appendRollbackRow(ledgerFile, r, at, { voided: 'interrupted' })
            if (x !== 'done') continue
            resumed.add(r.id)
            ledger.push(r)
            if (r.object === 'hold') {
                counts.held = (counts.held || 0) + 1
                held.push({ key: r.id, id: strOf(r.id).split(':').slice(1, -1).join(':'), std: r.stds[0] })
                continue
            }
            bump(r.stds)
            applied.push({
                id: r.id,
                stds: r.stds,
                titleChanged: r.titleChanged === true,
                contentChanged: r.contentChanged === true,
                consumed: !!r.before.consumed,
                conceptKeys: conceptKeysOf(r.before.units['front:concepts'], r.after.units['front:concepts']),
            })
        }
        catch (e) {
            blocked.add(r.id)
            left.push(rowKeyOf(r))
            errors.push(stockErrorOf(r.id, r.object === 'hold' ? HOLD_OBJECT : 'note', e))
        }
    }

    const items = (isarr(plan?.items) ? plan.items : []).filter((x) => x?.object === 'note')
    const knownConcept = items.length ? await knownConceptOf(stores) : () => false
    for (const it of items) {
        const id = strOf(it.id)
        if (blocked.has(id)) continue
        let row = null // 本篇之帳列
        let written = false // md 已寫
        try {
            const itStds = (isarr(it.stds) ? it.stds : []).filter((s) => NOTE_FIX_STDS.includes(s))
            const rec = await stores.notes.get(id)
            if (!rec) throw new Error('記錄或 md 讀不到')
            const { raw, md } = trustedNoteOf(rec.file, '記錄或 md 讀不到')
            const material = itStds.includes('SS4') ? await noteMaterialFor(stores, rec, md) : undefined
            const fix = noteFixOf(md, rec, { stds: itStds, vocab, knownConcept, locale: deps.locale, ...(material !== undefined ? { material } : {}) })
            if (!fix.changes.length) {
                if (!resumed.has(id)) setStale(id)
                continue
            }
            // 產出鏈(stores/noteProduced):確定性修正(stage standards-fix、不呼叫 AI、輪次外 stamp 為 null——opt.stamp 給了者記之)隨處置寫入記錄與 md front matter 純量鍵;
            //   兩者皆為處置所改之單位,入帳列之 before／after,回退時一併還原(處置前不存在者刪除)
            const prod = noteProducedOf(rec, { stage: NOTE_WRITE_STAGE.stockFix, stamp: opt.stamp ?? null, nowIso: at })
            const frontNew = prod ? withProducedFront(fix.front, prod.produced) : fix.front
            // 新 md 之全文與同步欄位寫前即定(帳列須先於 md 之寫入)
            const text = rewriteMdText(raw, frontNew, fix.body)
            const md1 = parseFrontmatter(text)
            // 使用者已改而尚未同步者不寫同步欄位:照寫即使該次編修不再被視為內容變更(檔頭【尚未同步之編修】)
            const pending = syncPendingOf(rec, md)
            const patch = {
                ...fix.recordPatch,
                ...(pending ? {} : syncPatchOf(rec, md1)),
                stdFixes: [...(isarr(rec.stdFixes) ? rec.stdFixes : []), ...fix.changes.map((c) => cutAtChar(`存量 ${c.std}：${c.what}`, 120))].slice(-20),
                ...(prod ? prod.patch : {}),
            }
            // 帳列只記實際修改之單位(檔頭【處置帳】):md 之單位、記錄之非同步欄位(處置前不存在者不列於 before)
            const u = changedUnitsOf(md, md1)
            const own = Object.keys(patch).filter((k) => !SYNC_KEYS.includes(k))
            const recBefore = Object.fromEntries(own.filter((k) => rec[k] !== undefined).map((k) => [k, rec[k]]))
            const recAfter = Object.fromEntries(own.map((k) => [k, patch[k]]))
            const stds = [...new Set(fix.changes.map((c) => c.std))]
            // 比對、記帳、寫 md 為一段(stores/noteFile);kca:處置前之 knowledgeChangedAt(連鎖斷言:形式修正不得寫內容變更時刻)
            written = replaceNoteFile(rec.file, raw, text, () => {
                run.begin()
                row = log({
                    object: 'note',
                    id,
                    stds,
                    changes: fix.changes,
                    titleChanged: fix.titleChanged,
                    contentChanged: fix.contentChanged,
                    body: u.body,
                    split: BODY_SPLIT,
                    ...(pending ? { syncPending: true } : {}),
                    before: { kca: rec.knowledgeChangedAt ?? null, consumed: noteConsumedOf(rec), units: u.before, record: recBefore },
                    after: { units: u.after, record: recAfter },
                    file: rec.file,
                })
            })
            if (!written) throw new Error(NOTE_FILE_CHANGED)
            if (readNoteFile(rec.file).raw !== text) throw new Error('md 寫入後回驗不符')
            await patchNoteRecord(stores.notes, rec, patch, { label: '存量處置' })
            bump(stds)
            applied.push({ id, stds, titleChanged: fix.titleChanged, contentChanged: fix.contentChanged, consumed: noteConsumedOf(rec), conceptKeys: fix.conceptKeys })
        }
        catch (e) {
            errors.push(stockErrorOf(id, 'note', e))
            if (!row) continue
            // md 未寫者帳列作廢(附寫失敗者留待重跑);已寫者留待重跑續作
            if (written || !voidRow(row)) left.push(rowKeyOf(row))
        }
    }

    // 修不了者逐筆登錄待判(檔頭;抓取套件之存量待判件——已有未結或已豁免者不重登,登錄即記待判列,回退時結案)。未開 holds 集合 → 列入 errors(不靜默)
    for (const u of isarr(plan?.unfixable) ? plan.unfixable : []) {
        const s = strOf(u?.std)
        if (!NOTE_FIX_STDS.includes(s)) continue
        const oid = strOf(u.id).split('#')[0]
        if (blocked.has(holdKey(HOLD_OBJECT, oid, s))) continue
        const n0 = ledger.length
        try {
            // 預演之後已修好或筆記已不在者不登錄(檔頭【修不了者入待判】)
            if (!await stillUnfixable(stores, oid, s, { vocab, locale: deps.locale })) {
                setStale(oid)
                continue
            }
            const r = await holdStockUnfixable(stores.holds, { object: HOLD_OBJECT, oid, std: s, detail: strOf(u.detail), next: NOTE_HOLD_NEXT, owner: 'user', deadline }, {
                at,
                log: (row) => {
                    run.begin()
                    return log(row)
                },
            })
            if (!r.held) {
                if (!resumed.has(r.key)) alreadyHeld.push(r.key)
                continue
            }
            counts.held = (counts.held || 0) + 1
            held.push({ key: r.key, id: oid, std: s })
        }
        catch (e) {
            errors.push(stockErrorOf(u.id, HOLD_OBJECT, e))
            for (const row of ledger.slice(n0)) left.push(rowKeyOf(row))
        }
    }
    run.end(left)

    const planStds = isarr(plan?.stds) ? plan.stds : NOTE_FIX_STDS
    return { at, applied, counts, held, alreadyHeld, stale, errors, ledger, ledgerFile, renameKeysObsolete: planStds.includes('SS6') ? renameKeysObsoleteOf(vocab) : [] }
}

/**
 * 套用後之連鎖斷言(本套件可驗者):筆記之記錄 syncHash＝現行 md 之同步雜湊(下輪同步不報內容變更)、knowledgeChangedAt 未被寫
 *   (＝帳列之 kca);待判列之登錄存在。下游之連鎖(投影、重設基準等)由呼叫端驗
 *
 * @param {Object} deps 輸入 { stores:{ notes(get), holds? } }
 * @param {Array} rows 輸入帳列(applyNoteStockFix 之 ledger,或 readNoteStockLedger 之產物;他模組之列略過)
 * @returns {Promise} 回傳 Promise,resolve 回傳 { checked:Integer(驗過之本模組帳列數), problems:Array(字串) }
 * @throws {Error} deps.stores.notes 缺 get 方法時拋出
 * @example
 * need test in nodejs.
 *
 * const r = await applyNoteStockFix(deps, plan)
 * console.log((await verifyNoteStockChain(deps, r.ledger)).problems)
 * // => []
 */
export async function verifyNoteStockChain(deps, rows) {

    //check
    const stores = deps?.stores
    if (!isobj(stores) || !isfun(stores.notes?.get)) {
        throw new Error('verifyNoteStockChain 需要 deps.stores.notes（具 get 方法）')
    }

    let checked = 0
    const problems = []
    for (const r of (isarr(rows) ? rows : []).filter(isNoteRow)) {
        checked++
        if (r.object === 'note') {
            const rec = await stores.notes.get(r.id)
            const md = rec ? readMd(rec.file) : null
            if (!rec || !md) {
                problems.push(`筆記 ${r.id}：記錄或 md 讀不到`)
                continue
            }
            const problem = mdFrontProblemOf(md)
            if (problem) {
                problems.push(`筆記 ${r.id}：${problem}`)
                continue
            }
            if (r.syncPending !== true && syncPendingOf(rec, md)) problems.push(`筆記 ${r.id}：syncHash 與現行 md 不符（下輪同步會報內容變更）`)
            if ((rec.knowledgeChangedAt ?? null) !== (r.before?.kca ?? null)) problems.push(`筆記 ${r.id}：knowledgeChangedAt 被寫（${r.before?.kca ?? '無'} → ${rec.knowledgeChangedAt}）`)
        }
        else problems.push(...(await stockHoldProblems(stores.holds, r)))
    }
    return { checked, problems }
}

/**
 * 讀處置帳(JSONL;抓取套件之帳協定):本模組之列(筆記列、筆記之待判列),排除回退列與已被回退者;檔案不存在回空陣列
 *
 * @param {String} file 輸入處置帳絕對路徑
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.since] 輸入只取此時刻起之列(帶時差之時刻字串:YYYY-MM-DDTHH:mm:ss[.sss] 加 Z 或 ±hh:mm;以時刻比較,列之 at 非帶時差者
 *   無從比先後:即拋並指名該列,allowBad 者略過該列;未給〔undefined、null、空字串〕不篩)
 * @param {String} [opt.at] 輸入只取此時刻之列(某次套用之列;字面相等;連鎖斷言用;未給〔undefined、null〕不篩,非非空字串即拋——
 *   靜默不篩會回全部之列,交回退即撤銷每一次處置)
 * @param {Boolean} [opt.allowBad=false] 輸入有無法解析之列,或給了 since 而有時刻無法解析之列時是否略過(預設即拋)
 * @returns {Array} 回傳列陣列(依檔內順序)
 * @throws {Error} opt 給了而非一般物件、含不認得之鍵(訊息列可用鍵)、opt.at 給了而非非空字串(invalid opt.at: …)、opt.since 給了而非帶時差之時刻字串時拋出(invalid opt.since: …);帳有無法解析之列、或給了 since 而有時刻無法解析之列,未給 allowBad 時拋出(訊息指名該列)
 * @example
 * need test in nodejs.
 *
 * // STOCK_LEDGER_FILE 為 w-knowledge-capture 之匯出(預設之處置帳檔名)
 * const rows = readNoteStockLedger(path.join(dirs.state, STOCK_LEDGER_FILE), { at: r.at })
 */
export function readNoteStockLedger(file, opt = {}) {
    const rd = strictReader('readNoteStockLedger', opt, 'opt', LEDGER_OPT_KEYS)
    const at = rd.strict('at', undefined, isestr, 'a non-empty string')
    return stockLedgerRowsOf(file, { since: opt?.since, at, allowBad: opt?.allowBad, keep: isNoteRow })
}

/**
 * 一筆筆記列之回退(檔頭【回退＝撤銷該次處置之效果】):md 之單位與記錄之非同步欄位逐單位比現值,＝after 者寫回 before、其後被改動者不動;
 *   同步欄位以組回之 md 重算。本文之切法依帳列之 split(無者為舊切法)
 *
 * @param {Object} stores 輸入集合(notes:get／patch／replace)
 * @param {Object} r 輸入筆記列
 * @param {Function} begin 輸入第一次寫入前呼叫之函數(標記檔)
 * @param {Boolean} again 輸入是否接續未完之前次回退(已為處置前之值之單位可能為前次所還原,而記錄尚未寫)
 * @returns {Promise} 回傳 Promise，resolve 回傳 { conflict:Array(衝突之單位;記錄或 md 不在者為單一說明), restoredUnits:Array(本次寫回之單位), doneUnits:Array(寫入前已為處置前之值之單位) }
 * @throws {Error} 帳列缺 before／after 之單位、md 暫時讀不到或於讀取後被改動、或寫後回驗不符時拋出
 */
async function rollbackNoteRow(stores, r, begin, again) {
    if (!isobj(r.before?.units) || !isobj(r.after?.units) || !isobj(r.before?.record) || !isobj(r.after?.record)) {
        throw new Error('帳列缺 before／after 之單位（units、record），無從判定其後是否被改動')
    }
    const none = (why) => ({ conflict: [`（${why}）`], restoredUnits: [], doneUnits: [] })
    const cur = await stores.notes.get(r.id)
    if (!cur) return none('記錄不在')
    const file = isestr(r.file) ? r.file : strOf(cur.file)
    const { raw, md, error } = readNoteFile(file)
    if (error) throw error
    if (!md) return none('md 讀不到')
    const problem = mdFrontProblemOf(md)
    if (problem) return none(problem)
    const mode = r.body === 'whole' ? 'whole' : 'parts'
    const pm = rollbackPlanOf(noteUnitsOf(md, mode, r.split), { before: r.before.units, after: r.after.units })
    const pr = rollbackPlanOf(cur, { before: r.before.record, after: r.after.record })
    let text = raw
    begin()
    if (pm.restore.length) {
        text = composeNoteMd(md, mode, r.before.units, pm.restore, r.split, raw)
        if (!replaceNoteFile(file, raw, text)) throw new Error(NOTE_FILE_CHANGED)
        if (readNoteFile(file).raw !== text) throw new Error('md 還原後回驗不符')
    }
    // 記錄:非同步欄位逐鍵寫回(處置前不存在者刪除)、同步欄位以組回之 md 重算(原有 syncHash 者重算之),一次寫入。
    //   回退前之 md 有尚未同步之編修者不寫同步欄位(檔頭【尚未同步之編修】);接續前次者,md 可能已還原而記錄未寫,另以各單位皆為處置後之值之 md 判
    const redone = again && pm.done.length ? parseFrontmatter(composeNoteMd(md, mode, r.after.units, pm.done, r.split)) : md
    const pending = syncPendingOf(cur, md) && syncPendingOf(cur, redone)
    const w = rollbackWriteOf({ before: r.before.record }, pr.restore)
    const patch = { ...w.patch, ...(pending ? {} : syncPatchOf(cur, parseFrontmatter(text))) }
    await patchNoteRecord(stores.notes, cur, patch, { label: '存量回退', unset: w.unset })
    const units = (k) => [...pm[k], ...pr[k].map((x) => `record:${x}`)]
    return { conflict: units('conflict'), restoredUnits: units('restore'), doneUnits: units('done') }
}

/**
 * 回退:依帳逆序還原(筆記列:逐單位之回退防護——rollbackNoteRow;待判列:只動同一登錄——使用者其後之裁示、他次登錄不被改寫);無衝突者附寫回退列
 *   { at, rollbackOf, rollbackOfSeq?, object, id }(readNoteStockLedger 據以排除已回退者),有衝突者仍列於帳(opt.acceptCurrent 記取代列)。
 *   回退後之下游連鎖(標題有變者之投影等)由呼叫端依回傳之 notes 處置(titleChanged 取帳列所記;有寫回單位者才列,含前次執行已寫回而未完成或結果未交付者)。
 *   任一步失敗或行程中止後,以同一批帳列再執行一次即完成(檔頭【中斷後重跑】)
 *
 * @param {Object} deps 輸入 { stores:{ notes(get／patch／replace), holds? }, dirs?:{ state }(處置帳之預設位置), clock? }
 * @param {Array} rows 輸入帳列(readNoteStockLedger 之產物,或 applyNoteStockFix 之 ledger;他模組之列略過)
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.at] 輸入回退時刻(帶時差,判準同 applyNoteStockFix 之 opt.at;回退列之 at、待判結案時刻;未給〔undefined、null、空字串〕取 deps.clock.iso8()
 *   ——回空值者取現在,其餘同判準——無時鐘亦取現在)
 * @param {String} [opt.ledgerFile] 輸入處置帳(JSONL)絕對路徑(未給為 deps.dirs.state 下之 STOCK_LEDGER_FILE;非非空字串即拋)
 * @param {Boolean} [opt.acceptCurrent=false] 輸入有衝突之列是否接受現值(記取代列 { accepted:'current', units };未衝突之單位照回)
 * @returns {Promise} 回傳 Promise,resolve 回傳 { at, restored:Integer, accepted:Integer, conflicts:[{ id, object:'note', units }], errors:[{ id, object, error }],
 *   notes:[{ id, titleChanged, consumed }], skipped:[{ id, object, at, seq?, kind:'rolledBack'|'voided'|'accepted'|'duplicate' }](帳上已回退、已作廢、已接受現值之列與重複給者;不再處置) }
 * @throws {Error} deps.stores.notes 缺 get／patch 方法、處置帳之路徑皆未給,或 opt 非一般物件、含不認得之鍵(訊息列可用鍵)、opt.ledgerFile 給了而非非空字串時拋出(先於任何讀寫);
 *   opt.at(或未給時 deps.clock.iso8())非帶時差之時刻字串(invalid opt.at: …／invalid deps.clock.iso8(): …)、處置帳讀不到(不存在者視為空帳)、未完之前次執行之標記檔讀不到或無法解析時拋出(先於任何寫入)
 * @example
 * need test in nodejs.
 *
 * // STOCK_LEDGER_FILE 為 w-knowledge-capture 之匯出(預設之處置帳檔名)
 * const rb = await rollbackNoteStockFix({ stores, dirs, clock }, readNoteStockLedger(path.join(dirs.state, STOCK_LEDGER_FILE)))
 * console.log(rb.restored, rb.skipped, rb.conflicts, rb.errors)
 */
export async function rollbackNoteStockFix(deps, rows, opt = {}) {

    //check
    const stores = deps?.stores
    if (!isobj(stores) || !isfun(stores.notes?.get) || !isfun(stores.notes?.patch)) {
        throw new Error('rollbackNoteStockFix 需要 deps.stores.notes（具 get／patch 方法）')
    }
    const ledgerFile = ledgerFileOf(deps, opt, 'rollbackNoteStockFix', ROLLBACK_OPT_KEYS)
    opt = opt ?? {}

    const at = stockAtOf(deps, opt)
    // 先讀帳:已回退、已作廢、已接受現值之列與重複給者不再處置,列於 skipped(再處置一次即以處置前之值覆寫其後之處置或編修)
    const given = (isarr(rows) ? rows : []).filter(isNoteRow).reverse()
    const { rows: list, skipped } = rollbackRowsOf(ledgerFile, given)
    // 未完之前次執行(檔頭【中斷後重跑】):已還原而未附回退列者、已附回退列而結果未交付者,其通知於本次補交
    const run = openRunOf(`${ledgerFile}.note-rollback.json`, at)
    let restored = 0
    let accepted = 0
    const conflicts = []
    const errors = []
    const notes = []
    const left = []
    const noted = new Set()
    const note = (r) => {
        const key = rowKeyOf(r)
        if (noted.has(key)) return
        noted.add(key)
        notes.push({ id: strOf(r.id), titleChanged: r.titleChanged === true, consumed: !!r.before?.consumed })
    }
    for (const r of run.ats.length ? deliveredRowsOf(ledgerFile, run.ats) : []) note(r)
    for (const r of list) {
        const key = rowKeyOf(r)
        try {
            if (r.object === 'note') {
                const again = run.ats.length > 0 || run.rows.includes(key)
                const x = await rollbackNoteRow(stores, r, run.begin, again)
                if (x.restoredUnits.length || (x.doneUnits.length && again)) note(r)
                if (x.conflict.length) {
                    if (opt.acceptCurrent === true) {
                        run.begin()
                        appendRollbackRow(ledgerFile, r, at, { accepted: 'current', units: x.conflict })
                        accepted++
                    }
                    else conflicts.push({ id: strOf(r.id), object: 'note', units: x.conflict })
                    continue
                }
            }
            else {
                run.begin()
                await rollbackStockHold(stores.holds, r, at)
            }
            appendRollbackRow(ledgerFile, r, at)
            restored++
        }
        catch (e) {
            errors.push(stockErrorOf(r.id, r.object, e))
            left.push(key)
        }
    }
    // 前次未完而本次未傳入之列:仍列於帳者留著(其後回退時補交通知),已回退者不留
    const seen = new Set(given.map(rowKeyOf))
    let rest = run.rows.filter((k) => !seen.has(k))
    if (rest.length) {
        try {
            const alive = new Set(readNoteStockLedger(ledgerFile, { allowBad: true }).map(rowKeyOf))
            rest = rest.filter((k) => alive.has(k))
        }
        catch {
            // 帳暫時讀不到:全部留著,下次再清
        }
    }
    run.end([...rest, ...left])
    return { at, restored, accepted, conflicts, errors, notes, skipped }
}

/**
 * 中止之回退執行所回退之筆記列(由帳上該等執行之回退列找回原列;依附寫之序)
 *
 * @param {String} ledgerFile 輸入處置帳路徑
 * @param {Array} ats 輸入中止之執行之時刻
 * @returns {Array} 回傳筆記列陣列
 * @throws {Error} 帳讀取失敗時拋出
 */
function deliveredRowsOf(ledgerFile, ats) {
    const all = readJsonlRows(ledgerFile)
    const same = (r, b) => r.at === b.rollbackOf && r.object === b.object && r.id === b.id && (!Number.isInteger(b.rollbackOfSeq) || r.seq === b.rollbackOfSeq)
    return all.filter((b) => b.rollbackOf && b.object === 'note' && !b.voided && ats.includes(b.at))
        .map((b) => all.find((r) => !r.rollbackOf && isNoteRow(r) && same(r, b))).filter(Boolean)
}

export default { renameKeysObsoleteOf, planNoteStockFix, applyNoteStockFix, verifyNoteStockChain, readNoteStockLedger, rollbackNoteStockFix }
