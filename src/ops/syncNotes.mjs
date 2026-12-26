// syncNotes.mjs — 筆記內容變更之掃描(同步子階段 stages/syncStage 與維運共用)
//
// 【做什麼】逐篇筆記:無同步雜湊(syncHash)者以 md 現況回填(不視為變更——首見無基準);有者只讀 mtime 晚於上次掃描水位之 md,
//   雜湊不同即把標題、概念、一句話重點同步回記錄並寫 knowledgeChangedAt(＝偵測時刻)。下游(讀筆記記錄之 title／concepts／summary 者)
//   可依 knowledgeChangedAt 重判該篇。
// 【同步入口同受筆記標準】(檢定標準 SS2／SS3／SS4／SS6／SS11;所有寫入入口同受標準)雜湊不同時,同步回記錄之前:
//   ①確定性修正——與存量處置同一函數 ops/noteStockFix.noteFixOf(SS2 無內容之壞行、SS3 正體、SS6 概念標籤〔擠標籤須各段皆為既有概念,
//     stores/knownConcepts〕、SS11 明確自承無最高證據等級之要件者降級〔詞彙表之證據規則〕);只動內容章、`[[連結]]` 與網址不轉;
//     有改則寫回 md,記錄之 stdFixes 追加「同步 SSx：…」並 INFO;
//   ②以 checkNote 判定修正後之筆記(有原文〔抓取套件之原文另存〕時含 SS4;無原文者不檢 SS4——同人工匯入,數字之出處由編修者負責);
//   ③仍不合格或未能判定之標準 → 登錄待判(物件 note、該標準、負責者 user、期限見 stores/noteHolds),經判定合格者結案;
//   ④不擋同步本身:使用者之編修為真理,記錄照寫,只修確定性之形式並把剩餘問題交使用者。
//   已有未結之筆記待判者,md 再被讀到(使用者改了任一章)而雜湊不變 → 只重驗(不修、不改記錄),合格即結案;筆記已不在 → 結案。
//   未開 holds 集合 → 每次掃描 WARN 一次、略過登錄。
// 【屬性區塊讀不到者略過】(core/md/md 之 mdFrontProblemOf)md 讀得到而屬性區塊讀不到、沒有標題,或本文起首另有一段屬性區塊者:該篇略過——
//   不回填、不修正、不判定、不動待判與記錄(照同步即以空值覆寫記錄之標題與概念),計 frontMissing(有才附)與樣本;使用者修好 md 後照常同步。
//   有雜湊者只在該檔被讀到之該次(修改後第一次掃描,或全量讀)列出;其中讀不到屬性區塊者,符合度掃描(standards/audit)每次皆列為 SS2 不合格(缺內容類型與證據等級)。
// 【詞彙】deps.vocab(或 deps.domains.summarize.vocab)給了須為本套件解析後之詞彙表(未經解析即拋——證據規則不得在本入口無聲失效);
//   未給 → 掃描照做,首次判定時 WARN 一次,依賴詞彙之判定略過(內容類型／證據等級之清單檢查與 SS11)。
// 【水位】＝本次掃描開始時刻(減 2 秒容差;mtime 解析度):掃描途中被改之檔下次必再讀。stat 失敗或 md 讀不到者計 mdMissing
//   (記錄在而 md 不在:不自動視為刪除——刪除只走明示之刪除)。本掃描寫回之 md 下次會被讀到,其雜湊與記錄相同即略過。
//   檔案存在而暫時讀不到者(被占用、權限)、讀後被改動而未寫回者,其 id 記入水位檔之 retryIds(有才附),下次不看 mtime 必讀——只推進水位即永遠讀不到其編修。
// 【比對後才寫】確定性修正寫回 md 前重讀全文(stores/noteFile),與本次讀到者不同即不寫,該篇略過、計 mdChanged(有才附)與樣本,留待下次。
// 【寫入順序與中斷後重跑】待續檔(NOTE_SYNC_OPEN;逐篇一列)→ md(有修正時,寫後回讀)→ 待判 → 記錄 patch 後回讀驗證;整次完成 → 水位 → 刪待續檔。
//   該篇完成之依據為記錄之 knowledgeChangedAt。中斷後重跑先讀待續檔:記錄已寫者只重報內容變更;md 已寫而記錄未寫者(md 有單位為修正後之值——stores/noteUnits)
//   把前次之留痕、產出鏈與記錄欄位併入本次之寫入;前次已登錄之待判不再登錄(次數不加)。待續檔刪不掉者下次多報一次,不會少報。

import fs from 'fs'
import path from 'path'
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import { mdText, parseFrontmatter, mdFrontProblemOf } from '../core/md/md.mjs'
import { writeFileAtomic, readJsonlRows, appendJsonlRow, docTextOf, listHolds, noteConsumedOf, msOfTimeTZParam, cutAtChar, oneline } from '../core/capturePackage.mjs'
import { strictReader, boolOf, strListOf } from '../core/strictOpts.mjs'
import { syncFieldsOf, syncHashOf, recordPatchOf, diffLabelOf } from '../stores/noteSync.mjs'
import { knownConceptOf } from '../stores/knownConcepts.mjs'
import { syncNoteHolds, resolveNoteHolds, noteHoldDeadlineOf } from '../stores/noteHolds.mjs'
import { readNoteFile, replaceNoteFile } from '../stores/noteFile.mjs'
import { patchNoteRecord } from '../stores/notePatch.mjs'
import { NOTE_WRITE_STAGE, noteProducedOf, withProducedFront } from '../stores/noteProduced.mjs'
import { BODY_SPLIT, changedUnitsOf, unitsWrittenOf } from '../stores/noteUnits.mjs'
import { noteFixOf, NOTE_FIX_STDS } from './noteStockFix.mjs'
import { checkNote, noteMaterialOf, standardsVocabOf, NOTE_STANDARDS } from '../standards/noteStandards.mjs'

/** 水位檔名(dirs.state 下) */
export const NOTE_SYNC_STATE = 'note-sync.json'
const SLACK_MS = 2000

/** 待續檔名(dirs.state 下;只在一次掃描進行中或中斷後存在——檔頭【寫入順序與中斷後重跑】) */
const NOTE_SYNC_OPEN = 'note-sync-open.jsonl'

/** 掃描之 opt 之可用鍵 */
const SYNC_OPT_KEYS = Object.freeze(['all', 'ids', 'nowMs', 'stamp'])
const NOTE_STD_IDS = NOTE_STANDARDS.map((s) => s.id)

/**
 * 讀水位檔(缺檔或壞檔回 0＝全量讀;壞檔經 onCorrupt 告警)
 *
 * @param {String} file 輸入水位檔路徑
 * @param {Function} [onCorrupt] 輸入壞檔告警
 * @returns {Object} 回傳 { since:Number(上次掃描開始之毫秒時刻), retryIds:Array(上次讀不到或未寫回之筆記 id) }
 */
function readWatermark(file, onCorrupt) {
    const none = { since: 0, retryIds: [] }
    let text
    try {
        text = fs.readFileSync(file, 'utf8')
    }
    catch {
        return none
    }
    try {
        const o = JSON.parse(text)
        const v = Number(o?.scannedAtMs)
        return Number.isFinite(v) && v > 0 ? { since: v, retryIds: isarr(o.retryIds) ? o.retryIds : [] } : none
    }
    catch (e) {
        if (typeof onCorrupt === 'function') onCorrupt(e.message)
        return none
    }
}

/**
 * 同步所用之詞彙表(檔頭【詞彙】):deps.vocab 優先,其次 deps.domains.summarize.vocab;皆未給回 null
 *
 * @param {Object} deps 輸入依賴物件
 * @returns {Object|null} 回傳本套件解析後之詞彙表或 null
 * @throws {Error} 給了而非本套件解析後之詞彙表時拋出
 */
function syncVocabOf(deps) {
    if (deps.vocab !== undefined && deps.vocab !== null) return standardsVocabOf(deps.vocab, 'syncNotes 之 deps.vocab')
    const dv = deps.domains?.summarize?.vocab
    if (dv !== undefined && dv !== null) return standardsVocabOf(dv, 'syncNotes 之 deps.domains.summarize.vocab')
    return null
}

/**
 * 一次掃描完成後收起待續檔:沒有留待他次之列即刪除;收不起來不算錯(下次多報一次內容變更)
 *
 * @param {String} openFile 輸入待續檔路徑
 * @param {Array} rest 輸入留待他次之列(只掃部分筆記時,其餘筆記之列)
 */
function closeOpen(openFile, rest) {
    try {
        if (rest.length) writeFileAtomic(openFile, `${rest.map((r) => JSON.stringify(r)).join('\n')}\n`)
        else fs.unlinkSync(openFile)
    }
    catch {
        // 見本函數之說明
    }
}

/**
 * 掃描筆記內容變更並同步回記錄(雜湊不同者先過筆記標準;檔頭)
 *
 * @param {Object} deps 輸入 { stores:{ notes, docs?, docTexts?, cores?, holds? }, dirs:{state}, clock(iso8() 須回帶時差之時刻字串——genClockTZ
 *   之產物即是), log, vocab?(或 domains.summarize.vocab;給了須為 resolveSummarizeVocab 之產物), locale?(語言設定;每輪依賴之
 *   deps.locale——SS3 之判定與修正依之,未給＝臺灣正體) }
 * @param {Object} [opt={}] 輸入 { all:Boolean(忽略水位全量讀), nowMs:Number(水位時刻之毫秒數,≥0;測試注入), ids:Array(只掃這些筆記,不推進水位;
 *   空陣列＝不處理任何篇,未給＝全部),
 *   stamp:String(確定性修正寫入之產出鏈所記輪次 stamp——stageSync 給 ctx.stamp;輪次外之維運呼叫不給＝null) }
 * @returns {Promise} 回傳 Promise，resolve 回傳 { scanned, read, backfilled, changed, mdMissing, touchExtracted, stdFixed, stdHeld, stdResolved,
 *   changedIds, missingSample, frontMissing?, frontMissingSample?, mdChanged?, mdChangedSample? }(touchExtracted＝變更之筆記中已有下游處理時刻 extractedAt 者;
 *   frontMissing＝md 讀得到而屬性區塊讀不到或不完整、因而略過之篇數,frontMissingSample 為其至多三篇之「id：說明」,兩鍵有此類檔才附;
 *   mdChanged＝修正寫回前發現 md 已被改動、因而未寫入而留待下次之篇數,mdChangedSample 為其至多三篇之 id,兩鍵有此類檔才附;
 *   前次掃描中斷者,其已寫入記錄而未回傳之篇一併列於 changed 與 changedIds)
 * @throws {Error} opt 非一般物件、含不認得之鍵(訊息列可用鍵)、或 all／nowMs／ids 給了而無效(invalid opt.<鍵>: …;先於讀水位與任何集合)、詞彙表給了而非本套件解析後之詞彙表、deps.clock.iso8() 非帶時差之時刻字串(invalid deps.clock.iso8(): …;未開 holds 亦驗)
 *   或開 holds 時待判期限超出年份 9999(皆於任何寫入之前)、或寫入後回驗不符時拋出
 * @example
 * import fs from 'fs'
 * import os from 'os'
 * import path from 'path'
 *
 * let dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'))
 * let file = path.join(dir, 'n1.md')
 * let bodyOf = (t) => `# ${t}\n\n## 一句話重點\n\n星系是恆星的集合\n\n## 核心知識\n\n- 要點`
 * writeMd(file, { title: '星系', concepts: ['星系', '黑洞'] }, bodyOf('星系'))
 * let rows = new Map([['n1', { id: 'n1', file, title: '星系', concepts: ['星系', '黑洞'], summary: '星系是恆星的集合' }]])
 * let notes = {
 *     select: async () => [...rows.values()],
 *     get: async (id) => rows.get(id),
 *     patch: async (id, o) => Object.assign(rows.get(id), o),
 * }
 * let deps = { stores: { notes }, dirs: { state: dir }, clock: { iso8: () => '2026-10-05T10:00:00+08:00' } }
 * let r1 = await syncNotes(deps)
 * console.log(r1.backfilled, r1.changed)
 * // => 1 0
 *
 * writeMd(file, { title: '星系與黑洞', concepts: ['星系', '黑洞'] }, bodyOf('星系與黑洞'))
 * let r2 = await syncNotes(deps, { all: true })
 * console.log(r2.changed, rows.get('n1').title, rows.get('n1').knowledgeChangedAt)
 * // => 1 星系與黑洞 2026-10-05T10:00:00+08:00
 * fs.rmSync(dir, { recursive: true, force: true })
 */
export async function syncNotes(deps, opt = {}) {
    // 決定掃描範圍與水位之鍵:給了而無效即拋,先於讀水位與任何集合(core/strictOpts)
    const rd = strictReader('syncNotes', opt, 'opt', SYNC_OPT_KEYS)
    const all = boolOf(rd, 'all', false)
    const nowMs = rd.strictNum('nowMs', null, { min: 0 }, 'a non-negative number')
    const ids = strListOf(rd, 'ids')
    const { stores, dirs, clock, log } = deps
    const vocab = syncVocabOf(deps)
    const file = path.join(dirs.state, NOTE_SYNC_STATE)
    const mark0 = readWatermark(file, (m) => log?.warn?.(`筆記同步：水位檔損壞（${oneline(m, 80)}），本次全量讀`))
    const since = all ? 0 : mark0.since
    const mustRead = new Set(mark0.retryIds)
    const startMs = nowMs ?? Date.now()
    const nowIso = clock.iso8()
    // 此時刻亦為待判期限之起點,須帶時差:於任何寫入之前驗——到登錄待判處才拒收時,md 之確定性修正已寫回
    msOfTimeTZParam(nowIso, 'deps.clock.iso8()', { required: true })
    // 期限超出年份 9999 者亦先於任何寫入拋
    if (stores.holds) noteHoldDeadlineOf(nowIso)
    const only = ids ? new Set(ids) : null
    // 中斷之前次掃描所留之待續列(檔頭【寫入順序與中斷後重跑】;沒有即空)
    const openFile = path.join(dirs.state, NOTE_SYNC_OPEN)
    const openRows = readJsonlRows(openFile)
    const doneAts = [...new Set(openRows.map((r) => r.at))]
    let marked = openRows.length > 0
    let markedNow = false
    const mark = (row) => {
        appendJsonlRow(openFile, { at: nowIso, ...row })
        marked = true
        markedNow = true
    }
    const det = { scanned: 0, read: 0, backfilled: 0, changed: 0, mdMissing: 0, touchExtracted: 0, stdFixed: 0, stdHeld: 0, stdResolved: 0, changedIds: [], missingSample: [] }
    const holds = stores.holds || null
    const warned = new Set()
    const warnOnce = (key, msg) => {
        if (warned.has(key)) return
        warned.add(key)
        log?.warn?.(msg)
    }
    let knownConcept = null // 既有概念(擠標籤之拆分條件):第一篇須修正者才讀
    const notes = await stores.notes.select()
    // 未結之筆記待判(本模組所登錄之標準):其 md 再被讀到即重驗;筆記已不在即結案
    const heldIds = new Set()
    if (holds) {
        const alive = new Set(notes.map((n) => n.id))
        for (const h of await listHolds(holds, { object: 'note', status: 'open' })) {
            if (!NOTE_STD_IDS.includes(h.std)) continue
            if (alive.has(h.oid)) heldIds.add(h.oid)
            else if (!only || only.has(h.oid)) det.stdResolved += await resolveNoteHolds(holds, h.oid, { how: '筆記已不存在', nowIso })
        }
    }

    /**
     * 判定筆記並更新其待判(不合格／未能判定 → 登錄;合格 → 結案)
     * @param {Object} n 輸入筆記記錄(判定時之記錄值)
     * @param {Object} md 輸入 md { front, body }
     * @returns {Promise} 回傳 Promise
     */
    const judge = async (n, md) => {
        if (!vocab) warnOnce('vocab', '筆記同步：未給詞彙表（deps.vocab），內容類型／證據等級之清單檢查與 SS11 不判')
        const src = n.docId && stores.docs ? await docTextOf(stores, n.docId) : null
        const material = noteMaterialOf(src, n, md.body)
        const rs = checkNote({ front: md.front, body: md.body, record: n }, { vocab, material: material === null ? undefined : material, locale: deps.locale })
        const bad = rs.filter((r) => r.status === 'violation' || r.status === 'undetermined')
        if (!holds) {
            if (bad.length) warnOnce('holds', `筆記同步：未開 holds 集合，同步後仍未達檢定標準之筆記未登錄待判（例 ${n.id}：${bad.map((r) => r.std).join('、')}）`)
            return
        }
        if (!markedNow) mark({})
        const h = await syncNoteHolds(holds, n, rs, { nowIso, via: '筆記同步', doneAts })
        det.stdHeld += h.held.length
        det.stdResolved += h.resolved.length
        if (h.held.length) log?.info?.(`筆記同步：[${n.id}] 仍未達檢定標準（${oneline(bad.map((r) => `${r.std} ${r.detail}`).join('；'), 160)}）——已登錄待判（使用者），同步照做`)
    }

    const retryIds = []
    /** 該篇之 md 本次未能處置:列明並記下,下次不看 mtime 必讀 */
    const later = (key, n) => {
        det[key] = (det[key] || 0) + 1
        det[`${key}Sample`] = [...(det[`${key}Sample`] || []), n.id].slice(0, 3)
        retryIds.push(n.id)
    }
    const missing = (n, error) => {
        det.mdMissing++
        if (det.missingSample.length < 3) det.missingSample.push(n.id)
        if (error && error.code !== 'ENOENT') retryIds.push(n.id)
    }
    const report = (n) => {
        det.changed++
        det.changedIds.push(n.id)
        if (noteConsumedOf(n)) det.touchExtracted++
    }

    for (const n of notes) {
        if (only && !only.has(n.id)) continue
        det.scanned++
        const mine = openRows.filter((r) => r.id === n.id)
        const reported = mine.some((r) => r.at === n.knowledgeChangedAt)
        if (reported) report(n)
        const needBackfill = !n.syncHash
        let mtime = 0
        try {
            mtime = fs.statSync(n.file).mtimeMs
        }
        catch (e) {
            missing(n, e)
            continue
        }
        if (!needBackfill && since > 0 && mtime < since - SLACK_MS && !mustRead.has(n.id) && !mine.length) continue
        const cur = readNoteFile(n.file)
        if (!cur.md) {
            missing(n, cur.error)
            continue
        }
        let md = cur.md
        // 屬性區塊讀不到或不完整者略過(檔頭【屬性區塊讀不到者略過】)
        const problem = mdFrontProblemOf(md)
        if (problem) {
            det.frontMissing = (det.frontMissing || 0) + 1
            det.frontMissingSample = [...(det.frontMissingSample || []), `${n.id}：${problem}`].slice(0, 3)
            continue
        }
        det.read++
        const f0 = syncFieldsOf(md)
        const h0 = syncHashOf(f0)
        if (needBackfill) {
            await stores.notes.patch(n.id, { syncHash: h0 })
            det.backfilled++
            continue
        }
        if (h0 === n.syncHash) {
            // 雜湊不變而有未結之筆記待判:使用者可能改了其他章 → 只重驗(不修、不改記錄)
            if (heldIds.has(n.id)) await judge(n, md)
            continue
        }
        const what = diffLabelOf(n, f0)
        // 前次已寫回 md 而記錄未寫者:其留痕、產出鏈與記錄欄位視為已在記錄,本次接續其後
        const cont = mine.filter((r) => isobj(r.units) && isobj(r.patch)).reverse().find((r) => unitsWrittenOf(md, r.units).written)
        const rec = cont ? { ...n, ...cont.patch } : n
        // ①確定性修正(與存量處置同一函數;只動內容章、連結網址不轉)。既有概念取本次已讀之筆記記錄＋核心(不再全表讀一次筆記)
        if (!knownConcept) knownConcept = await knownConceptOf({ notes: { select: async () => notes }, cores: stores.cores })
        const fix = noteFixOf(md, rec, { stds: NOTE_FIX_STDS, vocab, knownConcept, locale: deps.locale })
        // 產出鏈(stores/noteProduced):只有確定性修正真的改寫了內容才記(stage standards-fix、不呼叫 AI);使用者之編修照實同步回記錄,不算本套件之產出
        const prod = fix.changes.length ? noteProducedOf(rec, { stage: NOTE_WRITE_STAGE.syncFix, stamp: opt?.stamp ?? null, nowIso }) : null
        const trace = {
            ...(cont ? cont.patch : {}),
            ...fix.recordPatch,
            ...(fix.changes.length ? { stdFixes: [...(isarr(rec.stdFixes) ? rec.stdFixes : []), ...fix.changes.map((c) => cutAtChar(`同步 ${c.std}：${c.what}`, 120))].slice(-20) } : {}),
            ...(prod ? prod.patch : {}),
        }
        if (fix.changes.length) {
            const text = mdText(prod ? withProducedFront(fix.front, prod.produced) : fix.front, fix.body)
            const units = { split: BODY_SPLIT, ...changedUnitsOf(md, parseFrontmatter(text)) }
            if (!replaceNoteFile(n.file, cur.raw, text, () => mark({ id: n.id, units, patch: trace }))) {
                later('mdChanged', n)
                continue
            }
            const back = readNoteFile(n.file)
            // 期望值取寫出後應讀回者:寫 md 時值壓成單行,標題含單獨之 CR 等空白者,讀回之值本即與原值不同
            const want = parseFrontmatter(mdText({ title: fix.front.title }, '')).front.title
            if (!back.md || back.md.front.title !== want) throw new Error(`筆記 ${n.id} 之同步修正寫入 md 後回驗不符`)
            md = back.md
            log?.info?.(`筆記同步：[${n.id}] 確定性修正 ${fix.changes.length} 處（${oneline(fix.changes.map((c) => `${c.std} ${c.what}`).join('；'), 160)}）——已寫回 md`)
        }
        else mark({ id: n.id, ...(cont ? { units: cont.units } : {}), patch: trace })
        if (fix.changes.length || cont) det.stdFixed++
        const f = syncFieldsOf(md)
        const patch = { ...fix.recordPatch, ...recordPatchOf(f), syncHash: syncHashOf(f), knowledgeChangedAt: nowIso, ...trace }
        // ②③判定與待判(不擋同步;判定以將寫入之記錄值為準)
        await judge({ ...n, ...patch }, md)
        // 一次寫入並回驗實際欄位(stores/notePatch)
        await patchNoteRecord(stores.notes, n, patch, { verify: ['syncHash', 'title', 'summary', 'concepts'], label: '同步' })
        if (!reported) report(n)
        log?.info?.(`筆記內容變更：[${n.id}] ${what}已改，已同步回記錄（下游可依 knowledgeChangedAt 重判）`)
    }
    if (!only) writeFileAtomic(file, JSON.stringify({ scannedAtMs: startMs, scannedAt: nowIso, ...(retryIds.length ? { retryIds } : {}) }))
    if (marked) {
        // 留給他次之待續列:本次未掃者,與本次讀不到而下次必讀者(已回報者只留時刻,供辨認已登錄之待判)
        const next = new Set(retryIds)
        const keep = only || next.size
            ? openRows.filter((r) => r.id === undefined || (only && !only.has(r.id)) || next.has(r.id))
                .map((r) => (next.has(r.id) && det.changedIds.includes(r.id) ? { at: r.at } : r))
            : []
        closeOpen(openFile, keep)
    }
    return det
}

export default syncNotes
