// unit-summarize-strict-range.test.mjs — 決定處理範圍、停止條件、批量與寫入目標之選項:給了而無效一律拋錯(core/strictOpts 與各入口)
// 規則(出自 core/strictOpts 檔頭與各入口之 JSDoc):
//   R1 給了而無效 → 拋錯,訊息「invalid <名稱>: must be <種類>」、不含傳入之值;先於任何讀寫與任何 AI 呼叫
//   R2 未給(undefined、null)→ 預設;整數收數字字串(limit:'1' 只處理 1 篇)
//   R3 opt 本身給了而非一般物件 → 拋錯(否則全部之鍵皆視為未給,範圍退回預設);未給照常
//   R4 子階段之 opt 於建構時即驗;設定(settings.summarize…、settings.ai)與 opt 同一判準,於該段開工前驗;opt 給了者不讀設定
//   R5 空陣列＝一項都不選:選取之鍵(ids、stds、only)於全部入口同一意義——未給(undefined、null)才是全部;存量預演之 ids 或 stds 為空陣列者回空計畫、不讀集合與 md
//   R6 AI 回覆之編號只收整數或其十進位數字字串(修補呼叫之 no 同忠實性覆核之 index)
//   R7 拋出之值不是 Error(字串、物件)者,紀錄照記其內容
//   R8 opt 含不認得之鍵 → 拋錯(訊息列可用鍵;值為 undefined 者亦算),先於任何讀寫:存量處置四入口、符合度掃描、筆記同步
//   R9 設定內之開關(預篩、第二席確認、忠實性覆核、修補之 enabled)與子階段 opt 之開關同一判準:給了而非布林 → 開工前拋;未給為關
//   R10 設定路徑上任一節給了而非一般物件 → 拋「invalid settings.<該節>: …」;任一節未給 → 視為無其下之鍵
//   R11 給了 chain 或 stages(自組)者,其餘選項仍於建構時驗;有效而不起作用者不拋
//   R12 以預設參數收物件之對外函數,該參數為 null 者同未給
// 執行:自套件根 node <mocha> test/unit-summarize-strict-range.test.mjs(暫存 test/_tmp/summarize-strict-range-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import cloneDeep from 'lodash-es/cloneDeep.js'
import { memStore, genClockTZ, nullLogger, STOCK_LEDGER_FILE } from './tools/captureForTest.mjs'
import { recLog, bagCtx } from './tools/stageKit.mjs'
import { strictReader, settingsReader, countOf, boolOf, funOf, strListOf, statusesOf } from '../src/core/strictOpts.mjs'
import { readMd, writeMd } from '../src/core/md/md.mjs'
import { resolveSummarizeSettings, triageEnabledOf, summarizeSeatOf, summarizePanelsOf, summarizeSeatsOf, summarizeFeatureProblems } from '../src/core/summarizeSettings.mjs'
import { decidePanel, needThird } from '../src/core/standards/panel.mjs'
import { gateNoteItem } from '../src/standards/noteGate.mjs'
import { normalizeNoteItem } from '../src/standards/noteNormalize.mjs'
import { repairProblemsOf, applyRepairs } from '../src/standards/noteRepair.mjs'
import { createNoteRestoreGate } from '../src/ops/noteRestoreGate.mjs'
import { putDocHold, escalateDocHolds, resolveDocHolds, syncNoteHolds, resolveNoteHolds, putRetagHold, settleRetagHolds } from '../src/stores/noteHolds.mjs'
import { resolveSummarizeVocab } from '../src/core/vocab/summarizeVocab.mjs'
import { conceptVocabulary, suggestConceptRenames } from '../src/core/vocab/conceptGroups.mjs'
import { runAiBatchStage } from '../src/core/stages/aiBatchStage.mjs'
import { createDigestDomain } from '../src/domain/digestDomain.mjs'
import { createRetagDomain } from '../src/domain/retagDomain.mjs'
import { createSummarizeDomain } from '../src/domain/noteDomain.mjs'
import { syncFieldsOf, syncHashOf } from '../src/stores/noteSync.mjs'
import { createMaterialPolicy } from '../src/stores/materialPolicy.mjs'
import { contractProblem, noteContractOf } from '../src/stores/noteBuild.mjs'
import { checkNote } from '../src/standards/noteStandards.mjs'
import { auditSummarizeStandards } from '../src/standards/audit.mjs'
import { planNoteStockFix, applyNoteStockFix, readNoteStockLedger, rollbackNoteStockFix } from '../src/standards/stockFix.mjs'
import { noteFixOf } from '../src/ops/noteStockFix.mjs'
import { notesByProvenance } from '../src/ops/notesByProvenance.mjs'
import { syncNotes, NOTE_SYNC_STATE } from '../src/ops/syncNotes.mjs'
import { taxonomyStatus, requeueCategory, proposalsOf, categoryProposals } from '../src/ops/taxonomyOps.mjs'
import { stageTriage } from '../src/stages/triageStage.mjs'
import { stageSummarize, mwPersistNote, mwSaveClues } from '../src/stages/noteStage.mjs'
import { stageRetag } from '../src/stages/retagStage.mjs'
import { stageSync } from '../src/stages/syncStage.mjs'
import { createSummarizeObject } from '../src/summarizeObject.mjs'

const TMP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), `_tmp/summarize-strict-range-${process.pid}`).replace(/\\/g, '/')
const clock = genClockTZ('Asia/Taipei')
const VOCAB = resolveSummarizeVocab({ evidenceLevels: ['高', '中', '低'], claimTypes: ['實證研究', '觀點評論'] })
const AT = '2026-10-05T04:00:00+08:00'
const INVALID = (name, kind) => new RegExp(`^Error: invalid ${name.replace(/[.[\]]/g, '\\$&')}: must be ${kind}$`)
let seq = 0

/** 正整數類之無效值(0 與負數、小數、非十進位寫法、非數字、逾 count 上限) */
const BAD_COUNT = [0, -1, 1.5, 'abc', '', '0', '0x10', NaN, Infinity, 4294967296, true, [1], {}]
/** 非負整數類之無效值 */
const BAD_COUNT0 = [-1, 1.5, 'abc', '', NaN, Infinity, true, [1], {}]
/** 布林之無效值 */
const BAD_BOOL = ['false', 'true', 0, 1, '', [], {}]
/** 非空字串陣列之無效值:整體不是陣列者 */
const BAD_LIST = ['n1', 5, true, { 0: 'n1' }, new Set(['n1'])]
/** opt 本身之無效值 */
const BAD_OPT = ['x', 5, true, [], [1], () => {}, new Map(), Object.create({ limit: 1 })]

/**
 * 存量環境:三篇(n1～n3)標題皆為簡體(SS3 不合格,可確定修正),記錄有同步雜湊;reads 記集合被讀寫之次數
 * @returns {Object} 回傳 { deps, notes, reads, snap, file }
 */
function env() {
    const dir = `${TMP}/e${++seq}`
    const rows = ['n1', 'n2', 'n3'].map((id, i) => {
        const file = `${dir}/notes/${id}.md`
        const title = `动量因子${i + 1}`
        writeMd(file, { slug: id, title, concepts: ['動量', '回測'], claim_type: '實證研究', evidence_level: '中' }, `# ${title}\n\n## 一句話重點\n\n重點${i + 1}\n\n## 核心知識\n\n- 要點\n`)
        return { id, title, concepts: ['動量', '回測'], summary: `重點${i + 1}`, category: '其他', claimType: '實證研究', evidenceLevel: '中', caveats: [], file, syncHash: syncHashOf(syncFieldsOf(readMd(file))) }
    })
    const store = memStore(rows)
    const reads = []
    const notes = Object.fromEntries(['select', 'get', 'patch', 'replace', 'insertNew'].filter((k) => typeof store[k] === 'function').map((k) => [k, async (...a) => {
        reads.push(k)
        return store[k](...a)
    }]))
    const holds = memStore([])
    const deps = { stores: { notes, holds }, dirs: { state: `${dir}/state` }, clock, vocab: VOCAB }
    const snap = async () => JSON.stringify([rows.map((r) => fs.readFileSync(r.file, 'utf8')), await store.select(), await holds.select(), fs.existsSync(`${dir}/state`)])
    return { deps, notes: store, reads, snap, dir, file: (id) => `${dir}/notes/${id}.md` }
}

describe('unit-summarize-strict-range', function() {

    before(() => fs.mkdirSync(TMP, { recursive: true }))
    after(() => fs.rmSync(TMP, { recursive: true, force: true }))

    // ══════════════════════════ 共用小件 ══════════════════════════
    describe('共用小件(core/strictOpts)', () => {

        it('countOf／boolOf／funOf:未給取預設、有效取其值(整數收數字字串)、無效拋錯且不含傳入之值', () => {
            const rd = (o) => strictReader('f', o)
            for (const v of [undefined, null]) assert.deepEqual([countOf(rd({ k: v }), 'k', Infinity), boolOf(rd({ k: v }), 'k', true), funOf(rd({ k: v }), 'k')], [Infinity, true, null])
            for (const [v, want] of [[1, 1], ['1', 1], [' 2 ', 2], [4294967295, 4294967295]]) assert.equal(countOf(rd({ k: v }), 'k', 9), want)
            assert.deepEqual([countOf(rd({ k: 0 }), 'k', 9, 0), countOf(rd({ k: '0' }), 'k', 9, 0)], [0, 0])
            for (const v of BAD_COUNT) assert.throws(() => countOf(rd({ k: v }), 'k', 9), INVALID('opt.k', 'a positive integer'), String(v))
            for (const v of BAD_COUNT0) assert.throws(() => countOf(rd({ k: v }), 'k', 9, 0), INVALID('opt.k', 'a non-negative integer'), String(v))
            for (const v of BAD_BOOL) assert.throws(() => boolOf(rd({ k: v }), 'k', true), INVALID('opt.k', 'a boolean'))
            for (const v of [1, 'x', {}, true]) assert.throws(() => funOf(rd({ k: v }), 'k'), INVALID('opt.k', 'a function'))
            // 讀取即拋錯者亦為給了而無效
            assert.throws(() => countOf(rd(Object.defineProperty({}, 'k', {
                enumerable: true,
                get() {
                    throw new Error('x')
                }
            })), 'k', 9), INVALID('opt.k', 'a positive integer'))
        })

        it('strListOf:未給 undefined、空陣列照回、回新陣列;非陣列與非字串元素拋錯(帶索引)', () => {
            const src = ['a', 'b']
            const got = strListOf(strictReader('f', { ids: src }), 'ids')
            assert.deepEqual(got, src)
            assert.notEqual(got, src)
            assert.deepEqual([strListOf(strictReader('f', {}), 'ids'), strListOf(strictReader('f', { ids: null }), 'ids'), strListOf(strictReader('f', { ids: [] }), 'ids')], [undefined, undefined, []])
            for (const v of BAD_LIST) assert.throws(() => strListOf(strictReader('f', { ids: v }), 'ids'), INVALID('opt.ids', 'an array'))
            assert.throws(() => strListOf(strictReader('f', { ids: ['a', 5] }, 'ctx'), 'ids', 'ctx'), INVALID('ctx.ids[1]', 'a non-empty string'))
            assert.throws(() => strListOf(strictReader('f', { ids: [''] }), 'ids'), INVALID('opt.ids[0]', 'a non-empty string'))
        })

        it('statusesOf:只回所給之鍵;非物件、不認得之鍵、值非非空字串拋錯', () => {
            assert.deepEqual([statusesOf(strictReader('f', {})), statusesOf(strictReader('f', { statuses: null })), statusesOf(strictReader('f', { statuses: { pending: 'todo', failed: null } }))], [{}, {}, { pending: 'todo' }])
            for (const v of ['raw', 5, true, []]) assert.throws(() => statusesOf(strictReader('f', { statuses: v })), INVALID('opt.statuses', 'an object'))
            assert.throws(() => statusesOf(strictReader('f', { statuses: { pendng: 'x' } })), /opt\.statuses 含不認得之鍵：pendng（可用：pending、failed）/)
            for (const v of ['', 5]) assert.throws(() => statusesOf(strictReader('f', { statuses: { failed: v } })), INVALID('opt.statuses.failed', 'a non-empty string'))
        })

        it('strictReader:opt 未給照常;給了而非一般物件即拋', () => {
            for (const v of [undefined, null, {}, Object.create(null)]) assert.equal(countOf(strictReader('f', v), 'k', 7), 7)
            for (const v of BAD_OPT) assert.throws(() => strictReader('f', v), INVALID('opt', 'a readable object'))
        })
    })

    // ══════════════════════════ 存量處置 ══════════════════════════
    describe('存量處置(standards/stockFix)', () => {

        it('planNoteStockFix 之 limit:未給處理全部;1 與 \'1\' 只列 1 篇;無效即拋(先於讀任何集合,資料不變)', async () => {
            const e = env()
            const count = async (limit) => (await planNoteStockFix(e.deps, { stds: ['SS3'], limit })).items.length
            assert.deepEqual([await count(undefined), await count(null), await count(1), await count('1'), await count('2')], [3, 3, 1, 1, 2])
            const before = await e.snap()
            e.reads.length = 0
            for (const limit of BAD_COUNT) await assert.rejects(() => planNoteStockFix(e.deps, { limit }), INVALID('opt.limit', 'a positive integer'), String(limit))
            assert.deepEqual([e.reads, await e.snap()], [[], before])
        })

        it('planNoteStockFix 之 ids／stds／material:有效照用;非陣列、元素非字串、非布林即拋(先於讀任何集合)', async () => {
            const e = env()
            const idsOf = async (o) => (await planNoteStockFix(e.deps, { stds: ['SS3'], ...o })).items.map((x) => x.id)
            const all = ['n1', 'n2', 'n3']
            assert.deepEqual([await idsOf({ ids: ['n2'] }), await idsOf({ ids: null }), await idsOf({ ids: undefined }), await idsOf({ stds: null }), await idsOf({ stds: undefined })], [['n2'], all, all, all, all])
            assert.deepEqual((await planNoteStockFix(e.deps, { stds: ['SS5', 'XX'] })).items, [], '不認得之標準 id 略過(不變)')
            e.reads.length = 0
            for (const v of BAD_LIST) {
                await assert.rejects(() => planNoteStockFix(e.deps, { ids: v }), INVALID('opt.ids', 'an array'))
                await assert.rejects(() => planNoteStockFix(e.deps, { stds: v }), INVALID('opt.stds', 'an array'))
            }
            await assert.rejects(() => planNoteStockFix(e.deps, { ids: ['n1', 2] }), INVALID('opt.ids[1]', 'a non-empty string'))
            await assert.rejects(() => planNoteStockFix(e.deps, { stds: ['SS3', null] }), INVALID('opt.stds[1]', 'a non-empty string'))
            for (const v of BAD_BOOL) await assert.rejects(() => planNoteStockFix(e.deps, { material: v }), INVALID('opt.material', 'a boolean'))
            for (const v of BAD_OPT) await assert.rejects(() => planNoteStockFix(e.deps, v), INVALID('opt', 'a readable object'))
            assert.deepEqual(e.reads, [])
        })

        it('planNoteStockFix 之 ids 或 stds 為空陣列 → 空計畫(一項都不選):不讀集合與 md;交套用亦不改任何資料', async () => {
            const e = env()
            const before = await e.snap()
            e.reads.length = 0
            const none = { items: [], unfixable: [], counts: { violations: {}, items: 0, unfixable: 0, fixes: {} } }
            const allStds = (await planNoteStockFix(env().deps)).stds
            assert.ok(allStds.length > 1)
            for (const [o, stds] of [[{ ids: [] }, allStds], [{ stds: [] }, []], [{ ids: [], stds: [] }, []], [{ ids: [], stds: ['SS3'], limit: 1 }, ['SS3']], [{ ids: ['n1'], stds: [] }, []]]) {
                const p = await planNoteStockFix(e.deps, { ...o, at: AT })
                assert.deepEqual([p.at, p.stds, p.items, p.unfixable, p.counts], [AT, stds, none.items, none.unfixable, none.counts], JSON.stringify(o))
                assert.deepEqual(e.reads, [], JSON.stringify(o))
                const r = await applyNoteStockFix(e.deps, p, { at: AT })
                assert.deepEqual([r.applied, r.held, r.stale, r.errors, r.ledger], [[], [], [], [], []])
            }
            assert.deepEqual([e.reads, await e.snap()], [[], before])
        })

        it('applyNoteStockFix 之計畫項之 stds 為空陣列(或皆不認得)→ 該篇不修、列 stale,不當成全部標準', async () => {
            const e = env()
            const before = await e.snap()
            const r = await applyNoteStockFix(e.deps, { items: [{ object: 'note', id: 'n1', stds: [] }, { object: 'note', id: 'n2', stds: ['XX'] }], unfixable: [] }, { at: AT })
            assert.deepEqual([r.applied, r.stale, r.errors, r.ledger, await e.snap()], [[], ['n1', 'n2'], [], [], before])
        })

        it('applyNoteStockFix／rollbackNoteStockFix 之 ledgerFile(寫入目標):無效即拋(先於任何讀寫;不退回預設之處置帳);未給照用預設', async () => {
            const e = env()
            const plan = await planNoteStockFix(e.deps, { stds: ['SS3'] })
            const before = await e.snap()
            e.reads.length = 0
            const rows = [{ at: AT, object: 'note', id: 'n1', stds: ['SS3'], before: {}, after: {} }]
            for (const ledgerFile of [5, '', '  ', {}, ['a'], true]) {
                const kind = ledgerFile === '  ' ? 'a non-blank string' : 'a non-empty string'
                await assert.rejects(() => applyNoteStockFix(e.deps, plan, { ledgerFile }), INVALID('opt.ledgerFile', kind))
                await assert.rejects(() => rollbackNoteStockFix(e.deps, rows, { ledgerFile }), INVALID('opt.ledgerFile', kind))
            }
            for (const v of BAD_OPT) {
                await assert.rejects(() => applyNoteStockFix(e.deps, plan, v), INVALID('opt', 'a readable object'))
                await assert.rejects(() => rollbackNoteStockFix(e.deps, rows, v), INVALID('opt', 'a readable object'))
            }
            assert.deepEqual([e.reads, await e.snap()], [[], before], '不讀不寫')
            const r = await applyNoteStockFix(e.deps, plan, { at: AT, ledgerFile: null })
            assert.deepEqual([r.errors, r.applied.length, r.ledgerFile.replace(/\\/g, '/')], [[], 3, `${e.dir}/state/${STOCK_LEDGER_FILE}`])
        })

        it('readNoteStockLedger 之 at(某次套用之列):給了而非非空字串即拋——靜默不篩會回全部之列,交回退即撤銷每一次處置', async () => {
            const e = env()
            for (const [id, at] of [['n1', '2026-10-05T04:00:00+08:00'], ['n2', '2026-10-06T04:00:00+08:00']]) await applyNoteStockFix(e.deps, await planNoteStockFix(e.deps, { stds: ['SS3'], ids: [id] }), { at })
            const f = `${e.dir}/state/${STOCK_LEDGER_FILE}`
            assert.deepEqual([readNoteStockLedger(f).length, readNoteStockLedger(f, null).length, readNoteStockLedger(f, { at: null }).length, readNoteStockLedger(f, { at: AT }).map((x) => x.id)], [2, 2, 2, ['n1']])
            for (const at of [5, '', {}, [AT], new Date(AT), true]) assert.throws(() => readNoteStockLedger(f, { at }), INVALID('opt.at', 'a non-empty string'), String(at))
            for (const v of BAD_OPT) assert.throws(() => readNoteStockLedger(f, v), INVALID('opt', 'a readable object'))
        })

        it('noteFixOf 之 ctx.stds、checkNote 之 ctx.only:非陣列即拋;空陣列＝一項都不修／不判,未給＝全部', () => {
            const md = { front: { title: '动量', concepts: ['動量', '回測'] }, body: '# 动量\n\n## 一句話重點\n\n重點\n\n## 核心知識\n\n- 要點' }
            assert.deepEqual([noteFixOf(md, {}, { stds: ['SS2'] }).changes, noteFixOf(md, {}, { stds: null }).front.title, noteFixOf(md, {}).front.title], [[], '動量', '動量'])
            const none = noteFixOf(md, {}, { stds: [], vocab: VOCAB, material: '重點' })
            assert.deepEqual([none.front, none.body, none.changes, none.skipped, none.titleChanged, none.contentChanged, none.recordPatch], [md.front, md.body, [], [], false, false, {}], '空陣列:原樣')
            assert.throws(() => noteFixOf(md, {}, { stds: 'SS2' }), INVALID('ctx.stds', 'an array'))
            for (const v of BAD_OPT) {
                assert.throws(() => noteFixOf(md, {}, v), INVALID('ctx', 'a readable object'))
                assert.throws(() => checkNote(md, v), INVALID('ctx', 'a readable object'))
            }
            assert.throws(() => noteFixOf(md, {}, { stds: ['SS2', 3] }), INVALID('ctx.stds[1]', 'a non-empty string'))
            assert.deepEqual([checkNote(md, { only: ['SS3'] }).map((r) => r.std), checkNote(md, { only: [] }), checkNote(md, { only: null }).length], [['SS3'], [], 4])
            assert.throws(() => checkNote(md, { only: 'SS3' }), INVALID('ctx.only', 'an array'))
        })
    })

    // ══════════════════════════ 不認得之鍵 ══════════════════════════
    describe('opt 含不認得之鍵即拋(先於任何讀寫);可用鍵＝JSDoc 所載與程式實際讀取者', () => {
        const MSG = (fn, bad, keys) => `${fn} 之 opt 含不認得之鍵：${bad}（可用：${keys.join('、')}）`
        /** 入口 → [可用鍵, 各鍵之有效值, 呼叫] */
        const ENTRIES = {
            planNoteStockFix: [['stds', 'ids', 'limit', 'material', 'at'], { stds: ['SS3'], ids: ['n1'], limit: 1, material: false, at: AT }, (e, o) => planNoteStockFix(e.deps, o)],
            applyNoteStockFix: [['at', 'ledgerFile', 'stamp'], { at: AT, ledgerFile: null, stamp: '20261005040000' }, (e, o) => applyNoteStockFix(e.deps, { stds: ['SS3'], items: [{ object: 'note', id: 'n1', stds: ['SS3'] }], unfixable: [{ id: 'n2', std: 'SS2', detail: 'x' }] }, o)],
            rollbackNoteStockFix: [['at', 'ledgerFile', 'acceptCurrent'], { at: AT, ledgerFile: null, acceptCurrent: true }, (e, o) => rollbackNoteStockFix(e.deps, [{ at: AT, object: 'note', id: 'n1', stds: ['SS3'], before: { units: {}, record: {} }, after: { units: {}, record: {} } }], o)],
            readNoteStockLedger: [['since', 'at', 'allowBad'], { since: AT, at: AT, allowBad: true }, async (e, o) => readNoteStockLedger(`${e.dir}/state/${STOCK_LEDGER_FILE}`, o)],
            auditSummarizeStandards: [['only', 'material', 'maxIds', 'onNote'], { only: ['SS3'], material: false, maxIds: 1, onNote() {} }, (e, o) => auditSummarizeStandards({ stores: e.deps.stores, vocab: VOCAB }, o)],
            syncNotes: [['all', 'ids', 'nowMs', 'stamp'], { all: true, ids: ['n1'], nowMs: 5, stamp: '20261005040000' }, (e, o) => syncNotes({ ...e.deps, log: recLog() }, o)],
        }
        /** 各入口易打錯之鍵(正名鍵維持預設即處理全部、寫到預設位置或依現在時刻記帳) */
        const TYPOS = { planNoteStockFix: ['id', 'std', 'limits', 'only'], applyNoteStockFix: ['ledger', 'dryRun', 'ids'], rollbackNoteStockFix: ['file', 'acceptcurrent', 'since'], readNoteStockLedger: ['from', 'AT', 'ids'], auditSummarizeStandards: ['stds', 'maxId', 'limit'], syncNotes: ['id', 'full', 'now'] }

        for (const [fn, [keys, good, call]] of Object.entries(ENTRIES)) {
            it(`${fn}:可用鍵 ${keys.join('、')} 逐鍵與全部同給皆收;打錯之鍵(含值為 undefined 者)即拋、不讀不寫`, async () => {
                for (const k of keys) await call(env(), { [k]: good[k] })
                await call(env(), good)
                const e = env()
                const before = await e.snap()
                e.reads.length = 0
                for (const k of TYPOS[fn]) {
                    for (const o of [{ [k]: ['n1'] }, { [k]: undefined }, { ...good, [k]: 1 }]) await assert.rejects(() => call(e, o), (x) => x.message === MSG(fn, k, keys), `${k}:${JSON.stringify(o)}`)
                }
                await assert.rejects(() => call(e, { x1: 1, x2: 2 }), (x) => x.message === MSG(fn, 'x1、x2', keys))
                assert.deepEqual([e.reads, await e.snap()], [[], before], '不讀不寫')
            })
        }

        it('可用鍵與 JSDoc、程式所讀者一致:JSDoc 之 opt.<鍵>(或物件形狀之鍵)與函數本體自 opt 讀取之鍵,聯集即訊息所列', () => {
            const SRC = { planNoteStockFix: 'standards/stockFix.mjs', applyNoteStockFix: 'standards/stockFix.mjs', rollbackNoteStockFix: 'standards/stockFix.mjs', readNoteStockLedger: 'standards/stockFix.mjs', auditSummarizeStandards: 'standards/audit.mjs', syncNotes: 'ops/syncNotes.mjs' }
            for (const [fn, f] of Object.entries(SRC)) {
                const src = fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')
                const at = src.search(new RegExp(`^export (async )?function ${fn}\\(`, 'm'))
                assert.ok(at > 0, fn)
                const doc = src.slice(src.lastIndexOf('/**', at), at)
                const body = src.slice(at, src.indexOf('\n}\n', at))
                const shape = /@param \{Object\} \[opt=\{\}\] 輸入 \{([\s\S]*?)\}\n \* @returns/.exec(doc)?.[1] ?? ''
                const inDoc = [...doc.matchAll(/@param \{\w+\} \[opt\.(\w+)/g)].map((m) => m[1]).concat([...shape.matchAll(/(?:^|[ ;*,])(\w+):(?:Boolean|Number|Array|String)/g)].map((m) => m[1]))
                const inCode = [...body.matchAll(/\bopt\??\.(\w+)/g), ...body.matchAll(/(?:Of|strictNum|strict)\((?:rd, )?'(\w+)'/g)].map((m) => m[1])
                assert.deepEqual([...new Set([...inDoc, ...inCode])].filter((k) => !ENTRIES[fn][0].includes(k)), [], `${fn}:讀取或載明而不在可用鍵者`)
                assert.deepEqual(ENTRIES[fn][0].filter((k) => !inDoc.includes(k)), [], `${fn}:JSDoc 未載者`)
            }
        })
    })

    // ══════════════════════════ 筆記同步與符合度掃描 ══════════════════════════
    describe('筆記同步(ops/syncNotes)與符合度掃描(standards/audit)', () => {

        it('syncNotes 之 ids／all／nowMs:無效即拋(先於讀水位與集合);ids 空陣列＝不處理任何篇、ids 給了不推進水位', async () => {
            const e = env()
            const deps = { ...e.deps, log: recLog() }
            for (const [o, name, kind] of [
                ...BAD_LIST.map((v) => [{ ids: v }, 'opt.ids', 'an array']), [{ ids: ['n1', 7] }, 'opt.ids[1]', 'a non-empty string'],
                ...BAD_BOOL.map((v) => [{ all: v }, 'opt.all', 'a boolean']),
                ...[-1, 'abc', NaN, Infinity, true, {}].map((v) => [{ nowMs: v }, 'opt.nowMs', 'a non-negative number']),
                ...BAD_OPT.map((v) => [v, 'opt', 'a readable object']),
            ]) await assert.rejects(() => syncNotes(deps, o), INVALID(name, kind))
            assert.deepEqual([e.reads, fs.existsSync(e.deps.dirs.state)], [[], false], '不讀集合、不建水位檔')
            assert.deepEqual([(await syncNotes(deps, { ids: [] })).scanned, (await syncNotes(deps, { ids: ['n2'] })).scanned, fs.existsSync(`${e.deps.dirs.state}/${NOTE_SYNC_STATE}`)], [0, 1, false])
            assert.equal((await syncNotes(deps, { ids: null, all: null, nowMs: null })).scanned, 3)
            assert.ok(fs.existsSync(`${e.deps.dirs.state}/${NOTE_SYNC_STATE}`))
            await syncNotes(deps, { nowMs: '12345' })
            assert.equal(JSON.parse(fs.readFileSync(`${e.deps.dirs.state}/${NOTE_SYNC_STATE}`, 'utf8')).scannedAtMs, 12345)
        })

        it('auditSummarizeStandards 之 only／maxIds／material:無效即拋(先於讀任何集合);maxIds 收 0 與數字字串', async () => {
            const e = env()
            const audit = (o) => auditSummarizeStandards({ stores: e.deps.stores, vocab: VOCAB }, o)
            assert.deepEqual([(await audit({ only: ['SS3'], maxIds: 1 })).standards.SS3.violations.length, (await audit({ only: ['SS3'], maxIds: '2' })).standards.SS3.violations.length, (await audit({ only: ['SS3'], maxIds: 0 })).standards.SS3.violations.length, (await audit({ only: ['SS3'], maxIds: null })).standards.SS3.violations.length], [1, 2, 0, 3])
            // 空陣列＝一項都不掃(未給＝全部):無逐件判定之標準、無 AI 標準、不走訪筆記
            const visited = []
            const none = await audit({ only: [], onNote: (n) => visited.push(n.id) })
            assert.deepEqual([none, visited], [{ counts: { notes: 3 }, standards: {} }, []])
            const full = await audit()
            for (const only of [undefined, null]) assert.deepEqual(await audit({ only }), full)
            assert.ok(Object.keys(full.standards).length > 1 && Object.keys(full.ai).length > 1)
            e.reads.length = 0
            for (const v of BAD_LIST) await assert.rejects(() => audit({ only: v }), INVALID('opt.only', 'an array'))
            await assert.rejects(() => audit({ only: ['SS3', 4] }), INVALID('opt.only[1]', 'a non-empty string'))
            for (const v of BAD_COUNT0) await assert.rejects(() => audit({ maxIds: v }), INVALID('opt.maxIds', 'a non-negative integer'))
            for (const v of BAD_BOOL) await assert.rejects(() => audit({ material: v }), INVALID('opt.material', 'a boolean'))
            for (const v of BAD_OPT) await assert.rejects(() => audit(v), INVALID('opt', 'a readable object'))
            assert.deepEqual(e.reads, [])
        })
    })

    // ══════════════════════════ 子階段 ══════════════════════════
    describe('子階段之 opt(建構時即驗)與設定(開工前驗)', () => {
        const P1 = ['a positive integer', BAD_COUNT]
        const P0 = ['a non-negative integer', BAD_COUNT0]
        const B = ['a boolean', BAD_BOOL]
        const F = ['a function', [1, 'x', {}, true]]
        const KEYS = {
            stageTriage: [stageTriage, { docsPerBatch: P1, parallel: P1, maxTries: P1, rounds: P0, enabled: B, confirm: B, rank: F }],
            stageSummarize: [stageSummarize, { docsPerBatch: P1, parallel: P1, maxTries: P1, rounds: P0, enabled: B, requireTriage: B, packByChars: B, repair: B, faithCheck: B, sink: F }],
            stageRetag: [stageRetag, { batch: P1, perRun: P0, mechanicalPerRun: P0, enabled: B }],
            stageSync: [stageSync, { enabled: B }],
        }
        for (const [name, [make, keys]] of Object.entries(KEYS)) {
            it(`${name}:${Object.keys(keys).join('、')} 與 opt 本身——無效於建構時即拋;未給、null 照建`, () => {
                for (const [k, [kind, bads]] of Object.entries(keys)) {
                    for (const v of bads) assert.throws(() => make({ [k]: v }), INVALID(`opt.${k}`, kind), `${k}=${String(v)}`)
                    for (const v of [undefined, null]) assert.equal(typeof make({ [k]: v }).run, 'function')
                }
                for (const v of BAD_OPT) assert.throws(() => make(v), INVALID('opt', 'a readable object'))
                for (const v of [undefined, null, {}]) assert.equal(typeof make(v).run, 'function')
            })
        }

        it('狀態名覆寫、嘗試次數之欄名、線索型別、分類法狀態讀寫器:無效於建構時即拋', () => {
            for (const make of [stageTriage, stageSummarize]) {
                for (const v of ['raw', 5, []]) assert.throws(() => make({ statuses: v }), INVALID('opt.statuses', 'an object'))
                assert.throws(() => make({ statuses: { pendng: 'todo' } }), /opt\.statuses 含不認得之鍵：pendng/)
                assert.equal(typeof make({ statuses: { pending: 'todo', failed: 'bad' } }).run, 'function', '摘要物件平鋪之 statuses 兩段共用')
            }
            for (const v of ['', 5, {}]) assert.throws(() => stageSummarize({ triesField: v }), INVALID('opt.triesField', 'a non-empty string'))
            for (const make of [stageSummarize, mwSaveClues]) {
                assert.throws(() => make({ clueTypes: 'keyword' }), INVALID('opt.clueTypes', 'an array'))
                assert.throws(() => make({ clueTypes: ['keyword', 5] }), INVALID('opt.clueTypes[1]', 'a non-empty string'))
            }
            assert.throws(() => mwPersistNote({ sink: 'x' }), INVALID('opt.sink', 'a function'))
            for (const make of [mwSaveClues, mwPersistNote]) for (const v of BAD_OPT) assert.throws(() => make(v), INVALID('opt', 'a readable object'))
            for (const v of ['', 'x', 5, {}, { load() {} }]) assert.throws(() => stageRetag({ store: v }), INVALID('opt.store', 'an object with load and save functions'))
        })

        it('createSummarizeObject:opt 與各子階段之 opt 給了而非一般物件即拋(retag:false 不再當成未給而照跑重標);未給、null 照建', () => {
            for (const v of [undefined, null, {}, { triage: null, summarize: null, retag: null, sync: null }]) assert.equal(typeof createSummarizeObject(v).run, 'function')
            for (const v of BAD_OPT) assert.throws(() => createSummarizeObject(v), INVALID('opt', 'a readable object'))
            for (const k of ['triage', 'summarize', 'retag', 'sync']) for (const v of [false, 0, '', 'x', [], true]) assert.throws(() => createSummarizeObject({ [k]: v }), INVALID(`opt.${k}`, 'an object'), `${k}=${String(v)}`)
            assert.throws(() => createSummarizeObject({ retag: { perRun: 'abc' } }), INVALID('opt.perRun', 'a non-negative integer'))
        })

        it('createSummarizeObject:opt.stages 與 cfg.stages 同一判準,給了而不合即拋(false、空字串、0 不再當成未給而照跑四個內建子階段);未給、null 為內建', () => {
            const bad = [false, 0, '', 'x', 5, {}, [], ['x'], [{ name: 'a' }], [{ name: 'a', run() {} }, { name: 'a', run() {} }]]
            for (const v of bad) assert.throws(() => createSummarizeObject({ stages: v }), /cfg\.stages/, String(JSON.stringify(v)))
            for (const v of [undefined, null, [{ name: 'a', run() {} }]]) assert.equal(typeof createSummarizeObject({ stages: v }).run, 'function')
        })

        it('resolveSummarizeSettings:設定整包給了而非一般物件即拋(否則全部之上限皆退回預設);未給、null、{} 為預設', () => {
            for (const v of BAD_OPT) assert.throws(() => resolveSummarizeSettings(v), INVALID('settings', 'a readable object'))
            const snap = JSON.stringify(resolveSummarizeSettings({}))
            for (const v of [undefined, null]) assert.equal(JSON.stringify(resolveSummarizeSettings(v)), snap)
        })

        const rawDocs = (n) => Array.from({ length: n }, (_, i) => ({ id: `d${String(i + 1).padStart(2, '0')}`, status: 'raw', title: `T${i + 1}`, text: 'x', collectedAt: `2026-06-${String(i + 1).padStart(2, '0')}` }))
        const domain = { buildPrompt: (b) => b.map((d) => d.id).join(','), isValidItem: () => true, reasonOf: () => '無關' }

        it('批量給數字字串:每批篇數與並行批數照其數值(\'5\'、\'2\' → 5 篇一批、兩批並行);第二席確認之分頁同', async () => {
            const docs = memStore(rawDocs(12))
            const sizes = []
            const settings = resolveSummarizeSettings({ summarize: { triage: { enabled: true }, standards: { triageConfirm: { enabled: true, ai: { first: { use: 'cf' } } } } } })
            const callAI = async (p, check, co) => {
                const ids = String(p).split(',')
                sizes.push(`${co?.segment === 'triageConfirm' ? 'cf' : 'tr'}:${ids.length}`)
                return { ok: true, providerId: co?.segment === 'triageConfirm' ? 'p2' : 'p1', data: ids.map((_, i) => ({ index: i + 1, relevant: false, reason: '無關' })) }
            }
            const r = await stageTriage({ domain, docsPerBatch: '5', parallel: '2', rounds: '1', maxTries: '3', callAI }).run(bagCtx({ stores: { docs }, clock, settings }, nullLogger()))
            assert.deepEqual([sizes, r.detail.processed, r.detail.confirmed], [['tr:5', 'tr:5', 'cf:5', 'cf:5'], 10, 10], JSON.stringify(sizes))
        })

        it('摘要失敗達上限之處置:maxTries 給數字字串照其數值標終態', async () => {
            const docs = memStore([{ id: 'a', status: 'raw', title: 'A', text: 'x', summarizeTries: 1, collectedAt: '2026-06-01' }])
            const settings = resolveSummarizeSettings({ summarize: { triage: { enabled: false } } })
            await stageSummarize({ domain, docsPerBatch: 1, parallel: 1, rounds: 1, maxTries: '2', callAI: async () => ({ ok: false, error: 'x' }) }).run(bagCtx({ stores: { docs, notes: memStore([]), frontier: memStore([]) }, clock, settings }, nullLogger()))
            const d = await docs.get('a')
            assert.deepEqual([d.status, d.summarizeTries], ['summarize-failed', 2])
        })

        /** 改寫已解析設定之一鍵(未經解析之裸設定同形) */
        const settingsWith = (p, v) => {
            const s = cloneDeep(resolveSummarizeSettings({ summarize: { triage: { enabled: true } } }))
            const ks = p.split('.').slice(1)
            const last = ks.pop()
            ks.reduce((o, k) => (o[k] ??= {}), s)[last] = v
            return s
        }
        const CASES = [
            ['triage', () => stageTriage({ domain }), ['settings.summarize.triage.docsPerCall', 'settings.summarize.triage.maxTries', 'settings.ai.parallel'], ['settings.summarize.triage.rounds', 'settings.summarize.refetch.max']],
            ['summarize', () => stageSummarize({ domain }), ['settings.summarize.docsPerCall', 'settings.summarize.charsPerDoc', 'settings.summarize.standards.faithCheck.maxTries', 'settings.ai.parallel'], ['settings.summarize.rounds', 'settings.summarize.refetch.max']],
            ['retag', () => stageRetag({ domain: createRetagDomain({ vocab: VOCAB }) }), ['settings.summarize.retag.notesPerCall', 'settings.ai.parallel'], ['settings.summarize.retag.perRun', 'settings.summarize.retag.mechanicalPerRun']],
        ]
        for (const [name, make, p1, p0] of CASES) {
            it(`${name} 之設定(${[...p1, ...p0].map((x) => x.replace(/^settings\./, '')).join('、')}):無效於開工前拋(不讀集合、不寫狀態檔、不呼叫 AI)`, async () => {
                for (const [paths, kind, bads] of [[p1, 'a positive integer', BAD_COUNT], [p0, 'a non-negative integer', BAD_COUNT0]]) {
                    for (const p of paths) {
                        for (const v of bads) {
                            const touched = []
                            const spy = (k) => new Proxy({}, {
                                get: (_, m) => async () => {
                                    touched.push(`${k}.${String(m)}`)
                                    return []
                                }
                            })
                            const dir = `${TMP}/s${++seq}`
                            const ctx = bagCtx({ stores: { docs: spy('docs'), notes: spy('notes'), frontier: spy('frontier') }, clock, dirs: { state: dir, notes: dir }, settings: settingsWith(p, v), vocab: VOCAB, ai: { callJson: async () => touched.push('ai') } }, nullLogger(), { remainingMs: () => Infinity, expired: () => false })
                            await assert.rejects(async () => make().run(ctx), INVALID(p, kind), `${p}=${String(v)}`)
                            assert.deepEqual([touched, fs.existsSync(dir)], [[], false], p)
                        }
                    }
                }
            })
        }

        /** 開工前拋:不讀集合、不寫狀態檔、不呼叫 AI */
        const rejectsBefore = async (stage, settings, re, hint) => {
            const touched = []
            const spy = (k) => new Proxy({}, {
                get: (_, m) => async () => {
                    touched.push(`${k}.${String(m)}`)
                    return []
                }
            })
            const dir = `${TMP}/s${++seq}`
            const ctx = bagCtx({ stores: { docs: spy('docs'), notes: spy('notes'), frontier: spy('frontier') }, clock, dirs: { state: dir, notes: dir }, settings, vocab: VOCAB, ai: { callJson: async () => touched.push('ai') } }, nullLogger(), { remainingMs: () => Infinity, expired: () => false })
            await assert.rejects(async () => stage.run(ctx), re, hint)
            assert.deepEqual([touched, fs.existsSync(dir)], [[], false], hint)
        }

        const SWITCHES = [
            ['settings.summarize.triage.enabled', [['triage', () => stageTriage({ domain })], ['summarize(只取已放行者)', () => stageSummarize({ domain })]]],
            ['settings.summarize.standards.triageConfirm.enabled', [['triage', () => stageTriage({ domain })]]],
            ['settings.summarize.standards.faithCheck.enabled', [['summarize', () => stageSummarize({ domain })]]],
            ['settings.summarize.standards.repair.enabled', [['summarize', () => stageSummarize({ domain })]]],
        ]
        it(`設定內之開關(${SWITCHES.map(([p]) => p.replace(/^settings\./, '')).join('、')}):給了而非布林即於開工前拋,不當成關閉;opt 給了該開關者不讀設定`, async () => {
            // R9:字串 'true' 若當成關閉,未經預篩、未經覆核之結果會照常落地
            for (const [p, makes] of SWITCHES) for (const [name, make] of makes) for (const v of BAD_BOOL) await rejectsBefore(make(), settingsWith(p, v), INVALID(p, 'a boolean'), `${name} ${p}=${JSON.stringify(v)}`)
            const idle = async (stage, settings) => (await stage.run(bagCtx({ stores: { docs: memStore([]), notes: memStore([]), frontier: memStore([]) }, clock, settings }, nullLogger()))).detail
            assert.equal((await idle(stageTriage({ domain, enabled: true, confirm: false }), settingsWith('settings.summarize.standards.triageConfirm.enabled', 'x'))).processed, 0)
            assert.equal((await idle(stageTriage({ domain, enabled: false }), settingsWith('settings.summarize.triage.enabled', 'x'))).disabled, true)
            assert.equal((await idle(stageSummarize({ domain, requireTriage: false, repair: false, faithCheck: false }), settingsWith('settings.summarize.standards.repair.enabled', 'x'))).processed, 0)
            for (const v of [undefined, null]) assert.equal((await idle(stageTriage({ domain }), settingsWith('settings.summarize.triage.enabled', v))).disabled, true, '未給為關')
            // 功能表與容量推導同一判準
            const bad = settingsWith('settings.summarize.standards.faithCheck.enabled', 'true')
            assert.throws(() => summarizeFeatureProblems(bad, {}), INVALID('settings.summarize.standards.faithCheck.enabled', 'a boolean'))
            assert.throws(() => triageEnabledOf({ triage: { enabled: 1 } }), INVALID('settings.summarize.triage.enabled', 'a boolean'))
            for (const s of [undefined, null, {}, { triage: null }, { triage: {} }]) assert.equal(triageEnabledOf(s), false)
        })

        it('設定路徑上任一節給了而非一般物件即拋(訊息指出該節),不當成整節未給而退回預設;任一節未給視為無其下之鍵', async () => {
            // R10
            const BAD = ['x', 5, true, [], false, 0, '']
            for (const v of BAD) {
                assert.throws(() => settingsReader('f', v, 'summarize.retag'), INVALID('settings', 'a readable object'), JSON.stringify(v))
                assert.throws(() => settingsReader('f', { summarize: v }, 'summarize.retag'), INVALID('settings.summarize', 'a readable object'), JSON.stringify(v))
                assert.throws(() => settingsReader('f', { summarize: { retag: v } }, 'summarize.retag'), INVALID('settings.summarize.retag', 'a readable object'), JSON.stringify(v))
            }
            for (const s of [undefined, null, {}, { summarize: null }, { summarize: {} }, { summarize: { retag: null } }]) assert.equal(countOf(settingsReader('f', s, 'summarize.retag'), 'perRun', 7), 7)
            const SECTS = {
                triage: [() => stageTriage({ domain, enabled: true }), ['settings.summarize', 'settings.summarize.triage', 'settings.summarize.refetch', 'settings.summarize.standards', 'settings.summarize.standards.triageConfirm', 'settings.summarize.standards.triageConfirm.ai', 'settings.ai', 'settings.capture']],
                summarize: [() => stageSummarize({ domain }), ['settings.summarize', 'settings.summarize.triage', 'settings.summarize.refetch', 'settings.summarize.standards', 'settings.summarize.standards.faithCheck', 'settings.summarize.standards.faithCheck.ai', 'settings.summarize.standards.repair', 'settings.ai', 'settings.capture']],
                retag: [() => stageRetag({ domain: createRetagDomain({ vocab: VOCAB }) }), ['settings.summarize', 'settings.summarize.retag', 'settings.ai']],
            }
            for (const [name, [make, paths]] of Object.entries(SECTS)) for (const p of paths) for (const v of ['x', 5, []]) await rejectsBefore(make(), settingsWith(p, v), INVALID(p, 'a readable object'), `${name} ${p}=${JSON.stringify(v)}`)
            // 純函數(席位、判定小組)同一判準
            assert.throws(() => summarizeSeatOf('x'), INVALID('settings.summarize', 'a readable object'))
            assert.throws(() => summarizeSeatOf({ retag: 'x' }, 'retag'), INVALID('settings.summarize.retag', 'a readable object'))
            for (const v of BAD) assert.throws(() => summarizePanelsOf({ summarize: v }), INVALID('settings.summarize', 'a readable object'), JSON.stringify(v))
            for (const v of BAD) assert.throws(() => summarizePanelsOf(v), INVALID('settings', 'a readable object'), JSON.stringify(v))
            assert.throws(() => summarizeSeatsOf({ summarize: { standards: { faithCheck: { ai: 'x' } } } }), INVALID('settings.summarize.standards.faithCheck.ai', 'a readable object'))
            assert.deepEqual([summarizeSeatOf(undefined, 'triage'), summarizePanelsOf({}), summarizeSeatsOf(undefined), summarizeSeatsOf({ summarize: { standards: null } })], [undefined, [], {}, {}])
        })

        it('給了 chain 或 stages:其餘選項仍於建構時驗(無效即拋),有效者照建(不起作用者不拋)', () => {
            // R11
            for (const chain of [[], [mwSaveClues()]]) {
                assert.throws(() => stageSummarize({ chain, clueTypes: 'keyword' }), INVALID('opt.clueTypes', 'an array'))
                assert.throws(() => stageSummarize({ chain, sink: 'x' }), INVALID('opt.sink', 'a function'))
                assert.throws(() => stageSummarize({ chain, tap: { 沒有此錨點: { before: [] } } }), /沒有此錨點/)
                assert.throws(() => stageTriage({ chain, tap: { 沒有此錨點: { before: [] } } }), /沒有此錨點/)
                assert.equal(typeof stageSummarize({ chain, clueTypes: ['keyword'], sink: async () => ({}) }).run, 'function')
                assert.equal(typeof stageTriage({ chain }).run, 'function')
            }
            for (const make of [stageSummarize, stageTriage]) {
                for (const v of ['x', 5, true, false, 0, '', {}]) assert.throws(() => make({ chain: v }), INVALID('opt.chain', 'an array'), JSON.stringify(v))
                for (const v of [undefined, null]) assert.equal(typeof make({ chain: v }).run, 'function')
            }
            const stages = [{ name: 'a', run: async () => ({}) }]
            for (const [o, re] of [
                [{ retag: { perRun: 'abc' } }, INVALID('opt.perRun', 'a non-negative integer')],
                [{ triage: { rounds: -1 } }, INVALID('opt.rounds', 'a non-negative integer')],
                [{ summarize: { sink: 'x' } }, INVALID('opt.sink', 'a function')],
                [{ sync: { enabled: 'x' } }, INVALID('opt.enabled', 'a boolean')],
                [{ clueTypes: 'x' }, INVALID('opt.clueTypes', 'an array')],
            ]) assert.throws(() => createSummarizeObject({ stages, ...o }), re, JSON.stringify(o))
            assert.equal(typeof createSummarizeObject({ stages, retag: { perRun: 5 }, clueTypes: ['keyword'] }).run, 'function')
        })

        it('opt 給了者不讀該鍵之設定(設定無效亦照跑);裸設定缺該鍵而 opt 亦未給者照舊由批次調度指出', async () => {
            const docs = memStore(rawDocs(1))
            const settings = settingsWith('settings.summarize.triage.docsPerCall', 'abc')
            settings.summarize.triage.rounds = 'abc'
            const callAI = async () => ({ ok: true, data: [{ index: 1, relevant: true }] })
            const r = await stageTriage({ domain, docsPerBatch: 1, rounds: 1, callAI }).run(bagCtx({ stores: { docs }, clock, settings }, nullLogger()))
            assert.equal(r.detail.relevant, 1)
            const bare = { ai: { parallel: 1 }, summarize: { triage: { enabled: true, rounds: 1 } } }
            await assert.rejects(() => stageTriage({ domain, callAI }).run(bagCtx({ stores: { docs: memStore(rawDocs(1)) }, clock, settings: bare }, nullLogger())), /runAiBatchStage 需要 cfg\.batchSize 正整數/)
        })

        it('runAiBatchStage 之 batchSize／parallel／rounds:只收整數或其十進位數字字串(此前收 \'Infinity\' 與 \'0x10\')', async () => {
            const cfg = (o) => ({ pickPool: async () => [], buildPrompt: async () => '', callAI: async () => ({ ok: true, data: [] }), checkResult: () => true, isValidItem: () => true, indexOf: () => 1, applyItem: async () => ({}), onMissed: async () => {}, log: { info() {}, warn() {} }, batchSize: 1, parallel: 1, rounds: 1, ...o })
            for (const v of BAD_COUNT.concat(['Infinity', null, undefined])) {
                await assert.rejects(() => runAiBatchStage(cfg({ batchSize: v })), /runAiBatchStage 需要 cfg\.batchSize 正整數/, String(v))
                await assert.rejects(() => runAiBatchStage(cfg({ parallel: v })), /runAiBatchStage 需要 cfg\.parallel 正整數/, String(v))
            }
            for (const v of BAD_COUNT0.concat(['Infinity', null, undefined])) await assert.rejects(() => runAiBatchStage(cfg({ rounds: v })), /runAiBatchStage 需要 cfg\.rounds 非負整數/, String(v))
            const limits = []
            await runAiBatchStage(cfg({
                batchSize: '3',
                parallel: '2',
                rounds: '1',
                pickPool: async (n) => {
                    limits.push(n)
                    return []
                }
            }))
            assert.deepEqual(limits, [6])
        })
    })

    // ══════════════════════════ 物件參數為 null ══════════════════════════
    describe('以預設參數收物件之對外函數:null 同未給', () => {

        it('該參數為 null 者與未給之結果相同(不於取用屬性時崩潰)', async () => {
            // R12
            const note = { front: { title: '恆星', concepts: ['主序星', '赫羅圖'] }, body: '## 一句話重點\n\n重點\n\n## 核心知識\n\n- 要點' }
            const item = { relevant: true, title: '恆星', concepts: ['主序星(12)', '赫羅圖'], summary: '重點', knowledge: ['要點 90%'] }
            const votes = [{ seat: 1, provider: 'A', verdict: 'yes' }, { seat: 2, provider: 'B', verdict: 'no' }]
            const deps = () => ({ stores: { notes: memStore([]) }, dirs: { state: `${TMP}/s${++seq}` }, vocab: VOCAB, settings: resolveSummarizeSettings({}) })
            const held = () => memStore([{ id: 'doc:d1:SS6', object: 'doc', oid: 'd1', std: 'SS6', status: 'open', owner: 'pipeline' }, { id: 'note:n1:SS2', object: 'note', oid: 'n1', std: 'SS2', status: 'open' }, { id: 'note:n1:SS9', object: 'note', oid: 'n1', std: 'SS9', status: 'open' }])
            const CALLS = {
                'noteFixOf': (...a) => noteFixOf(note, {}, ...a),
                'noteFixOf 之 record': (...a) => noteFixOf(note, ...a),
                'checkNote': (...a) => checkNote(note, ...a),
                'gateNoteItem': (...a) => gateNoteItem(item, ...a),
                'normalizeNoteItem': (...a) => normalizeNoteItem(item, ...a),
                'repairProblemsOf': (...a) => repairProblemsOf(item, ...a),
                'decidePanel': (...a) => decidePanel(votes, ...a),
                'needThird': (...a) => needThird(votes, ...a),
                'createNoteRestoreGate': async (...a) => {
                    const g = createNoteRestoreGate(...a)
                    return [(await g.check({ record: {}, md: note })).violations, await g.hold({ id: 'n1' }, [])]
                },
                'taxonomyStatus': (...a) => taxonomyStatus(deps(), ...a),
                'requeueCategory': (...a) => requeueCategory(deps(), VOCAB.categories[0], ...a),
                'putDocHold': (...a) => putDocHold(memStore([]), { id: 'd1' }, ...a),
                'escalateDocHolds': (...a) => escalateDocHolds(memStore([]), { id: 'd1' }, ...a),
                'resolveDocHolds': (...a) => resolveDocHolds(held(), 'd1', ...a),
                'syncNoteHolds': (...a) => syncNoteHolds(memStore([]), { id: 'n1' }, [{ std: 'SS2', status: 'pass' }], ...a),
                'resolveNoteHolds': (...a) => resolveNoteHolds(held(), 'n1', ...a),
                'putRetagHold': (...a) => putRetagHold(memStore([]), { id: 'n1', title: 'T' }, ...a),
                'settleRetagHolds': (...a) => settleRetagHolds(held(), new Map([['n1', { id: 'n1', category: 'x' }]]), ['x'], ...a),
            }
            const run = async (f, ...a) => {
                try {
                    return JSON.stringify({ v: await f(...a) })
                }
                catch (e) {
                    return `${e.constructor.name}: ${e.message}`
                }
            }
            for (const [name, f] of Object.entries(CALLS)) {
                const want = await run(f)
                assert.ok(!want.startsWith('TypeError'), `前提:${name} 未給者可執行(${want})`)
                assert.equal(await run(f, null), want, name)
                assert.equal(await run(f, {}), want, `${name}:空物件`)
            }
        })
    })

    // ══════════════════════════ 其餘入口 ══════════════════════════
    describe('類別提案、分類法預覽、概念詞彙、素材退回、速報 domain', () => {

        it('proposalsOf／categoryProposals 之 top、samples:無效即拋(categoryProposals 先於讀集合);數字字串照其數值', async () => {
            const notes = [{ categoryRaw: '甲', title: 'a' }, { categoryRaw: '甲', title: 'b' }, { categoryRaw: '乙', title: 'c' }]
            assert.deepEqual([proposalsOf(notes, { top: '1' }).length, proposalsOf(notes, { samples: '1' })[0].samples, proposalsOf(notes, { samples: 0 })[0].samples, proposalsOf(notes, null).length], [1, ['a'], [], 2])
            let reads = 0
            const store = {
                select: async () => {
                    reads++
                    return notes
                }
            }
            for (const v of BAD_COUNT) {
                assert.throws(() => proposalsOf(notes, { top: v }), INVALID('opt.top', 'a positive integer'))
                await assert.rejects(() => categoryProposals({ notes: store }, { top: v }), INVALID('opt.top', 'a positive integer'))
            }
            for (const v of BAD_COUNT0) assert.throws(() => proposalsOf(notes, { samples: v }), INVALID('opt.samples', 'a non-negative integer'))
            for (const v of BAD_OPT) await assert.rejects(() => categoryProposals({ notes: store }, v), INVALID('opt', 'a readable object'))
            assert.equal(reads, 0)
        })

        it('taxonomyStatus 之設定(summarize.retag.notesPerCall;與重標子階段同一判準):無效即拋,未給用預設', async () => {
            const dirs = { state: `${TMP}/t${++seq}` }
            const deps = (v) => ({ stores: { notes: memStore([{ id: 'a', category: '其他' }]) }, dirs, vocab: VOCAB, ...(v === undefined ? {} : { settings: { summarize: { retag: { notesPerCall: v } } } }) })
            for (const v of [undefined, null, 5, '5']) assert.equal((await taxonomyStatus(deps(v))).aiCallsEstimate, 0)
            for (const v of BAD_COUNT) await assert.rejects(() => taxonomyStatus(deps(v)), INVALID('settings.summarize.retag.notesPerCall', 'a positive integer'))
        })

        it('conceptVocabulary 之 limit、suggestConceptRenames 之 minSuffix:未給用預設(60、10)、數字字串照其數值、無效即拋', async () => {
            let reads = 0
            const store = {
                select: async () => {
                    reads++
                    return [{ concepts: ['甲', '乙'] }, { concepts: ['甲'] }]
                }
            }
            assert.deepEqual([await conceptVocabulary(store), await conceptVocabulary(store, null), await conceptVocabulary(store, 1), await conceptVocabulary(store, '1')], [['甲', '乙'], ['甲', '乙'], ['甲'], ['甲']])
            reads = 0
            for (const v of BAD_COUNT) await assert.rejects(() => conceptVocabulary(store, v), INVALID('limit', 'a positive integer'), String(v))
            assert.equal(reads, 0)
            const notes = [{ concepts: ['甲(3)', '甲'] }]
            assert.deepEqual([suggestConceptRenames(notes).renames, suggestConceptRenames(notes, { minSuffix: null }).renames, suggestConceptRenames(notes, { minSuffix: '3' }).renames], [{}, {}, { '甲(3)': '甲' }])
            for (const v of ['abc', 1.5, true, [], '']) assert.throws(() => suggestConceptRenames(notes, { minSuffix: v }), INVALID('opt.minSuffix', 'an integer'))
            for (const v of BAD_OPT) assert.throws(() => suggestConceptRenames(notes, v), INVALID('opt', 'a readable object'))
        })

        it('createMaterialPolicy 之 max:未給 1、0 停用、無效即拋(此前改用 1:停用者給 \'0\' 仍退回)', () => {
            const o = { nowIso: AT, capture: { browser: { perRun: 3 } } }
            const back = (opt) => createMaterialPolicy(opt).refetchPatchOf({ id: 'd1', textFrom: 'article' }, '內文為亂碼，無法判讀', o) !== null
            assert.deepEqual([back(), back({ max: null }), back({ max: 2 }), back({ max: 0 }), back({ max: '0' })], [true, true, true, false, false])
            for (const v of BAD_COUNT0) assert.throws(() => createMaterialPolicy({ max: v }), INVALID('opt.max', 'a non-negative integer'))
            for (const v of BAD_OPT) assert.throws(() => createMaterialPolicy(v), INVALID('opt', 'a readable object'))
        })

        it('createDigestDomain 之 shortMax／longMax／tolerance:只收整數或其十進位數字字串(此前收 \'Infinity\' 與 \'0x10\');null 同未給', () => {
            const maxOf = (o) => {
                const f = createDigestDomain(o).contract.fields
                return [f.short.maxChars, f.long.maxChars]
            }
            assert.deepEqual([maxOf({}), maxOf({ shortMax: null, longMax: null, tolerance: null }), maxOf({ shortMax: '10', longMax: 20, tolerance: '2' })], [[90, 300], [90, 300], [20, 40]])
            for (const v of BAD_COUNT.concat(['Infinity'])) {
                assert.throws(() => createDigestDomain({ shortMax: v }), INVALID('opt.shortMax', 'a positive integer'), String(v))
                assert.throws(() => createDigestDomain({ longMax: v }), INVALID('opt.longMax', 'a positive integer'), String(v))
            }
            for (const v of [0.9, 0, NaN, Infinity, 'abc', true, []]) assert.throws(() => createDigestDomain({ tolerance: v }), INVALID('opt.tolerance', 'a number >= 1'))
            for (const v of BAD_OPT) assert.throws(() => createDigestDomain(v), INVALID('opt', 'a readable object'))
        })
    })

    // ══════════════════════════ AI 回覆之編號、未知鍵、錯誤訊息 ══════════════════════════
    describe('修補回覆之編號、未知鍵檢查、錯誤訊息', () => {

        it('applyRepairs 之 no:收整數與十進位數字字串;true、[2]、\'0x2\'、空值不採(此前轉成 1、2、2)', () => {
            const k = { title: '甲', summary: '乙', key_points: ['子', '丑'], concepts: ['A', 'B'] }
            const ps = [{ field: 'title', kind: 'text', line: '甲' }, { field: 'summary', kind: 'text', line: '乙' }]
            const run = (no) => {
                const r = applyRepairs(k, ps, { repairs: [{ no, value: '新' }] })
                return [r.applied, r.item.title, r.item.summary]
            }
            for (const no of [2, '2', ' 2 ', 2.0]) assert.deepEqual(run(no), [1, '甲', '新'], String(no))
            for (const no of [true, [1], [2], '0x2', '', null, undefined, false, 1.5, 0, 3, {}]) assert.deepEqual(run(no), [0, '甲', '乙'], JSON.stringify(no))
        })

        it('未知鍵之訊息:notesByProvenance 之 cond 單一未知鍵之字樣不變、多個時全列(此前只列第一個);契約之 standards 不變', async () => {
            const msgOf = (cond) => notesByProvenance({ stores: { notes: { select: async () => [] } } }, cond).then(() => '', (e) => e.message)
            const known = '（可用：stamp、stage、provider、seat、since、until、history）'
            assert.deepEqual([await msgOf({ stmp: 'x' }), await msgOf({ stmp: 'x', foo: 1 })], [`notesByProvenance 之 cond 含不認得之鍵：stmp${known}`, `notesByProvenance 之 cond 含不認得之鍵：stmp、foo${known}`])
            const c = { ...noteContractOf({}), standards: ['SS2', 'XX'] }
            assert.equal(contractProblem(c), 'contract.standards 含不認得之標準：XX（可用：SS2、SS3、SS4、SS6、SS11）')
        })

        it('拋出之值不是 Error 者照記內容:批次異常之日誌與落帳、重標之狀態讀取失敗(此前為 undefined)', async () => {
            const log = recLog()
            const failed = []
            const cfg = { pickPool: async () => ['a'], batchSize: 1, parallel: 1, rounds: 1, callAI: async () => ({ ok: true, data: [] }), checkResult: () => true, isValidItem: () => true, indexOf: () => 1, applyItem: async () => ({}), onMissed: async () => {}, log }
            const boom = (v) => async () => {
                throw v
            }
            for (const v of ['壞掉', { code: 'E1' }]) {
                await runAiBatchStage({
                    ...cfg,
                    buildPrompt: boom(v),
                    onBatchFailed: async (_, e) => {
                        failed.push(e.error)
                        throw v
                    }
                })
            }
            assert.deepEqual(failed, ['壞掉', '{"code":"E1"}'])
            assert.deepEqual(log.lines, ['WARN 批次異常：壞掉', 'WARN 批次異常之落帳失敗：壞掉', 'WARN 批次異常：{"code":"E1"}', 'WARN 批次異常之落帳失敗：{"code":"E1"}'])
            const log2 = recLog()
            const store = {
                load: () => {
                    const bad = '狀態檔壞了'
                    throw bad
                },
                save() {}
            }
            const r = await stageRetag({ store }).run(bagCtx({ stores: { notes: memStore([]) }, settings: resolveSummarizeSettings({}), dirs: { state: TMP }, clock, vocab: VOCAB }, log2, { remainingMs: () => Infinity, expired: () => false }))
            assert.deepEqual([r.detail.loadFailed, log2.lines], [true, ['WARN 分類法守門：狀態檔壞了；本輪不重標']])
        })

        it('拋出之值不是 Error 者照記內容:摘要與重標之提示詞指紋算不出(算指紋之前後兩處皆是);筆記照寫、類別照改', async () => {
            /** 詞彙表之複本:arm() 之後,conceptRenames 自第 skip＋1 次讀取起拋出字串(前兩次為算快取鍵之讀取,第三次起為組題組提示詞) */
            const trapOf = (skip) => {
                const bad = '題組讀不到'
                let armed = false
                let n = 0
                const get = () => {
                    if (armed && n++ >= skip) throw bad
                    return VOCAB.conceptRenames
                }
                return {
                    arm: () => {
                        armed = true
                    },
                    vocab: Object.defineProperty({ ...VOCAB }, 'conceptRenames', { enumerable: true, configurable: true, get })
                }
            }
            const ctxOf = (stores, dir, log) => bagCtx({ stores, settings: resolveSummarizeSettings({}), dirs: { state: `${dir}/state`, notes: `${dir}/notes` }, clock, vocab: VOCAB, ai: {} }, log, { remainingMs: () => Infinity, expired: () => false })
            for (const [skip, at] of [[0, ''], [2, 'summarize：.*']]) {
                const t = trapOf(skip)
                const log = recLog()
                const notes = memStore([])
                const doc = { id: 'd1', status: 'raw', title: '原文', url: 'https://example.com/1', sourceName: '來源', text: '說明方法之步驟與限制。'.repeat(20), collectedAt: AT }
                const item = { index: 1, relevant: true, reason: '', title: '重點', summary: '說明步驟', key_points: ['步驟'], concepts: ['方法', '限制'], category: VOCAB.categories[0], claim_type: '實證研究', evidence_level: '中', evidence_note: '單一研究', caveats: ['範圍狹窄'], sample_period: '未載明', explore: [] }
                const callAI = async () => {
                    t.arm()
                    return { ok: true, providerId: 'stub', data: [item] }
                }
                const r = await stageSummarize({ domain: { ...createSummarizeDomain({ vocab: VOCAB }), vocab: t.vocab }, callAI, requireTriage: false }).run(ctxOf({ docs: memStore([doc]), notes, frontier: memStore([]) }, `${TMP}/fp${++seq}`, log))
                assert.equal(r.detail.notes, 1, JSON.stringify([r.detail, log.lines]))
                assert.equal('promptFp' in (await notes.select())[0].produced, false)
                const said = log.lines.filter((l) => l.includes('指紋'))
                assert.equal(said.length, 1)
                assert.match(said[0], new RegExp(`^INFO 摘要：提示詞指紋算不出（${at}題組讀不到），產出鏈省略 promptFp$`))
            }
            for (const [skip, at] of [[0, ''], [2, 'retag：.*']]) {
                const t = trapOf(skip)
                const log = recLog()
                const dir = `${TMP}/fp${++seq}`
                const file = `${dir}/notes/n1.md`
                writeMd(file, { title: '甲', category: VOCAB.categories[0] }, '# 甲\n\n## 核心知識\n\n- 要點')
                const notes = memStore([{ id: 'n1', file, title: '甲', category: VOCAB.categories[0] }])
                const store = { load: () => ({ version: 'old', applied: { categories: [...VOCAB.categories], claimTypes: [...VOCAB.claimTypes], evidenceLevels: [...VOCAB.evidenceLevels] }, jobs: [{ kind: 'rejudge', reason: 'requeue', category: VOCAB.categories[0], id: 'j1', createdAt: AT, judged: [], fails: {} }], pending: [], mdStale: [], history: [] }), save() {} }
                const callAI = async () => {
                    t.arm()
                    return { ok: true, providerId: 'stub', data: [{ index: 1, category: VOCAB.categories[1] }] }
                }
                const r = await stageRetag({ store, domain: { ...createRetagDomain({ vocab: VOCAB }), vocab: t.vocab }, callAI }).run(ctxOf({ notes }, dir, log))
                assert.equal(r.detail.aiChanged, 1, JSON.stringify([r.detail, log.lines]))
                const said = log.lines.filter((l) => l.includes('指紋'))
                assert.equal(said.length, 1)
                assert.match(said[0], new RegExp(`^INFO 分類法：提示詞指紋算不出（${at}題組讀不到），產出鏈省略 promptFp$`))
            }
        })
    })
})
