// faultScenes.mjs — 中斷後重跑之掃描:存量套用、存量回退、筆記同步、重標四個作業,逐一於第 k 個磁碟或集合動作失敗,再以正常環境重跑(不帶 .test. 中綴:共用層)
//
// 【判準】兩次執行後之結果與「一次做完」相同:各篇 md 之全文、筆記記錄、處置帳之有效列(readNoteStockLedger 所見)、待判、狀態檔,以及交給呼叫端之通知
//   (各次有回傳者之聯集;中止之該次沒有回傳)。時刻與輪次 stamp 以固定字樣取代後再比。
// 【使用者改檔】另跑一次於兩次執行之間在每篇 md 之末加一章者:該章須仍在每一篇(改動不得被覆寫),且第二次執行不列錯。
// 【等待期間改檔】edit:第 k 個動作為集合動作時,於該動作之前在每篇 md 之末加一章;本次與重跑之後該章須仍在每一篇。
// 執行:unit-summarize-interrupt.test.mjs 逐格斷言;亦可 node test/tools/faultScenes.mjs [暫存根] [作業名…] [--actions] [--again] 列出各作業之動作數與不符之格。

import fs from 'node:fs'
import path from 'node:path'
import { deepStore, withFault } from './captureForTest.mjs'
import { isDirectRun } from '../../src/core/capturePackage.mjs'
import { readMd, writeMd } from '../../src/core/md/md.mjs'
import { resolveSummarizeSettings } from '../../src/core/summarizeSettings.mjs'
import { resolveSummarizeVocab } from '../../src/core/vocab/summarizeVocab.mjs'
import { createRetagDomain } from '../../src/domain/retagDomain.mjs'
import { syncNotes, NOTE_SYNC_STATE } from '../../src/ops/syncNotes.mjs'
import { stageRetag } from '../../src/stages/retagStage.mjs'
import { syncFieldsOf, syncHashOf } from '../../src/stores/noteSync.mjs'
import { TAXONOMY_STATE_FILE } from '../../src/stores/taxonomy.mjs'
import { planNoteStockFix, applyNoteStockFix, readNoteStockLedger, rollbackNoteStockFix } from '../../src/standards/stockFix.mjs'

const LEDGER = 'stock-fix.jsonl'
const NOTE_MARK = '使用者於兩次執行之間所加之內容'
const T0 = '2026-10-01T00:00:00+08:00'
const OLD_MTIME = new Date(T0)
const TURNS = ['2026-10-05T04:00:00+08:00', '2026-10-06T05:00:00+08:00', '2026-10-07T06:00:00+08:00', '2026-10-08T07:00:00+08:00', '2026-10-09T08:00:00+08:00']
const VOCAB = resolveSummarizeVocab({ categories: ['方法', '風險', '其他'], claimTypes: ['實證研究', '觀點評論'], evidenceLevels: ['高', '中', '低'] })
const SETTINGS = resolveSummarizeSettings({ ai: { parallel: 1 } })
const silent = { info() {}, warn() {}, error() {} }

/** 情境之目錄、時刻、stamp、同步水位之毫秒數以固定字樣取代 */
const plainOf = (dir) => (text) => String(text)
    .replaceAll(dir, '<夾>')
    .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)/g, '<時刻>')
    .replace(/2026100\d{7}/g, '<stamp>')
    .replace(/"scannedAtMs":\d+/g, '"scannedAtMs":0')

const bodyOf = (o = {}) => [
    `# ${o.title || '標題'}`, '',
    '## 一句話重點', '', o.summary ?? '重點一句', '',
    '## 品質與證據標注', '', `- 內容類型：${o.claim || '實證研究'}`, '- 證據等級：中（獨立觀測檢驗）', '- 數據樣本期間：未載明', '- ⚠ 樣本有限', '',
    '## 核心知識', '', ...(o.points || ['- 要點甲']), '',
    '## 來源', '', '- 原文標題：原題', '- 網址：https://example.com/a',
].join('\n')

/** 產出鏈之舊值(帶 promptFp:新值沒有該鍵,深合併會殘留) */
const OLD_PRODUCED = { stamp: '20261001000000', stage: 'summarize', seat: 'summarize.ai', provider: 'a:b', promptFp: '5118f8f40bf0dc40', at: T0 }

/**
 * 建立一組筆記(md 與記錄)
 *
 * @param {String} dir 輸入目錄
 * @param {Array} specs 輸入 [{ id, front, body, rec }](rec.syncHash 給 '' 者不寫同步雜湊)
 * @returns {Array} 回傳記錄陣列
 */
const notesOf = (dir, specs) => specs.map((s) => {
    const file = `${dir}/notes/${s.id}.md`
    writeMd(file, { slug: s.id, category: '其他', claim_type: '實證研究', evidence_level: '中', ...s.front }, s.body)
    // 檔案皆早已寫成:剛寫成者於水位之容差內,重跑時不論前次是否讀到皆會再讀,掩蓋漏讀
    fs.utimesSync(file, OLD_MTIME, OLD_MTIME)
    const md = readMd(file)
    const f = syncFieldsOf(md)
    const { syncHash = syncHashOf(f), ...rec } = s.rec || {}
    return { id: s.id, title: f.title, concepts: f.concepts, summary: f.summary, category: md.front.category, claimType: md.front.claim_type, evidenceLevel: '中', caveats: ['樣本有限'], file, createdAt: T0, extractedAt: '', ...(syncHash ? { syncHash } : {}), ...rec }
})

const clockOf = (turn) => ({ iso8: () => TURNS[turn] })
const stockDeps = (w, stores, turn) => ({ stores, dirs: { state: `${w.dir}/state` }, clock: clockOf(turn), vocab: VOCAB })

/** 存量處置之一組筆記:標題與本文為簡體(已有下游處理時刻、有留痕與產出鏈)、無內容之壞行、原文沒有之數字、只有修不了者(其待判曾結案) */
const stockWorld = async (dir) => {
    const rows = notesOf(dir, [
        { id: 'a1', front: { title: '动量之风险', concepts: ['動量', '風險'], claim_type: '' }, body: bodyOf({ title: '动量之风险', points: ['- 风险随市况变化'] }), rec: { extractedAt: T0, stdFixes: ['舊一', '舊二'], produced: OLD_PRODUCED, producedHistory: [OLD_PRODUCED] } },
        { id: 'a2', front: { title: '乙', concepts: ['甲一', '乙一', '丙一', '丁一', '戊一', '己一', '庚一'] }, body: bodyOf({ title: '乙', points: ['- 要點', '- [object Object]'] }), rec: { syncHash: '' } },
        { id: 'a3', front: { title: '丙', concepts: ['丙概念', '丁概念'] }, body: bodyOf({ title: '丙', points: ['- 要點', '- 約 77 倍'] }), rec: { docId: 'd3' } },
        { id: 'a4', front: { title: '丁', concepts: ['丙概念', '丁概念'], claim_type: '' }, body: bodyOf({ title: '丁' }) },
    ])
    const closed = { id: 'note:a4:SS2', object: 'note', oid: 'a4', std: 'SS2', status: 'resolved', reason: '前次', next: '前次', owner: 'user', deadline: '', since: T0, at: T0, tries: 0, ctx: {}, resolvedAt: T0, how: '前次結案' }
    return { dir, base: { notes: deepStore(rows), holds: deepStore([closed]), docs: deepStore([{ id: 'd3', title: '原題', text: '本文沒有數字。' }]) } }
}

const stockNoticeOf = (r) => [
    ...(r?.applied || []).map((x) => `套用 ${JSON.stringify([x.id, x.stds, x.titleChanged, x.contentChanged, x.consumed, x.conceptKeys])}`),
    ...(r?.held || []).map((x) => `待判 ${x.key}`),
]

/** 作業一:存量套用 */
const applyScene = {
    name: '存量套用',
    setup: async (dir) => {
        const w = await stockWorld(dir)
        w.plan = await planNoteStockFix(stockDeps(w, w.base, 0), {})
        return w
    },
    run: async (w, stores, turn) => applyNoteStockFix(stockDeps(w, stores, turn), w.plan),
    noticeOf: stockNoticeOf,
    errorsOf: (r) => r.errors,
}

/** 作業二:存量回退(每次皆重讀處置帳) */
const rollbackScene = {
    name: '存量回退',
    setup: async (dir) => {
        const w = await stockWorld(dir)
        const deps = stockDeps(w, w.base, 0)
        const r = await applyNoteStockFix(deps, await planNoteStockFix(deps, {}))
        if (r.errors.length) throw new Error(`前提不成立：${JSON.stringify(r.errors)}`)
        return w
    },
    run: async (w, stores, turn) => rollbackNoteStockFix(stockDeps(w, stores, turn), readNoteStockLedger(`${w.dir}/state/${LEDGER}`)),
    noticeOf: (r) => (r?.notes || []).map((x) => `回退 ${JSON.stringify([x.id, x.titleChanged, x.consumed])}`),
    errorsOf: (r) => [...r.errors, ...r.conflicts],
}

/** 作業三:筆記同步(使用者改了標題與本文〔簡體,有修正〕、改了重點〔無修正〕、改後不合格、首見、待判重驗合格、待判仍不合格、未改) */
const syncScene = {
    name: '筆記同步',
    setup: async (dir) => {
        const stale = { syncHash: '改前之雜湊' }
        const rows = notesOf(dir, [
            { id: 's1', front: { title: '动量之风险', concepts: ['動量', '風險'] }, body: bodyOf({ title: '动量之风险', points: ['- 风险随市况变化'] }), rec: { ...stale, title: '舊題', stdFixes: ['舊一'], produced: OLD_PRODUCED, producedHistory: [OLD_PRODUCED], extractedAt: T0 } },
            { id: 's2', front: { title: '乙', concepts: ['甲一'] }, body: bodyOf({ title: '乙', summary: '新的重點' }), rec: { ...stale, concepts: ['甲一', '乙一'], summary: '舊的重點' } },
            { id: 's3', front: { title: '丙', concepts: ['丙概念', '丁概念'], claim_type: '' }, body: bodyOf({ title: '丙' }), rec: { ...stale, title: '舊丙' } },
            { id: 's4', front: { title: '丁', concepts: ['丙概念', '丁概念'] }, body: bodyOf({ title: '丁' }), rec: { syncHash: '' } },
            { id: 's5', front: { title: '戊', concepts: ['丙概念', '丁概念'] }, body: bodyOf({ title: '戊' }) },
            { id: 's6', front: { title: '己', concepts: ['丙概念', '丁概念'], claim_type: '' }, body: bodyOf({ title: '己' }) },
            { id: 's7', front: { title: '庚', concepts: ['丙概念', '丁概念'] }, body: bodyOf({ title: '庚' }) },
        ])
        const open = (id) => ({ id: `note:${id}:SS2`, object: 'note', oid: id, std: 'SS2', status: 'open', reason: '前次', next: '前次', owner: 'user', deadline: '', since: T0, at: T0, tries: 0, ctx: {} })
        return { dir, base: { notes: deepStore(rows), holds: deepStore([open('s5'), open('s6'), open('s9')]), cores: deepStore([]) } }
    },
    run: async (w, stores, turn) => syncNotes({ stores, dirs: { state: `${w.dir}/state` }, clock: clockOf(turn), log: silent, vocab: VOCAB }),
    noticeOf: (r) => (r?.changedIds || []).map((x) => `內容變更 ${x}`),
    errorsOf: () => [],
}

const VOCAB2 = resolveSummarizeVocab({ categories: ['方法論', '觀測', '其他'], claimTypes: ['實證研究', '評論'], evidenceLevels: ['高', '中', '低'], categoryRenames: { 方法: '方法論' }, categoryRetire: ['風險'], claimTypeRenames: { 觀點評論: '評論' } })
async function runRetag(w, stores, turn, vocab) {
    const bag = new Map()
    const callAI = async (p) => ({ ok: true, providerId: 'x:y', data: [...p.matchAll(/^(\d+)\. 【(.+?)】/gm)].map((m) => ({ index: Number(m[1]), category: m[2] === '戊' ? '清單外' : '方法論' })) })
    const r = await stageRetag({ callAI }).run({
        stamp: '20261005040000',
        deps: { stores, settings: SETTINGS, dirs: { state: `${w.dir}/state` }, clock: clockOf(turn), ai: {}, domains: { retag: createRetagDomain({ vocab }) }, vocab },
        log: silent,
        get: (k, d) => (bag.has(k) ? bag.get(k) : d),
        set: (k, v) => bag.set(k, v),
        remainingMs: () => Infinity,
        expired: () => false,
    })
    if (r.detail?.loadFailed) throw new Error('分類法狀態檔讀不到，本輪不重標')
    return { flag: bag.get('notesTagChanged') || 0, detail: r.detail }
}

/** 作業四:重標(類別改名、內容類型改名〔機械〕,新增類別之提案〔機械〕,退役類別〔AI 重判:一篇改、一篇逾次未成而登錄待判〕) */
const retagScene = {
    name: '重標',
    setup: async (dir) => {
        const rows = notesOf(dir, [
            { id: 'r1', front: { title: '甲', concepts: ['甲一', '乙一'], category: '方法' }, body: bodyOf({ title: '甲' }), rec: { produced: OLD_PRODUCED, producedHistory: [OLD_PRODUCED] } },
            { id: 'r2', front: { title: '乙', concepts: ['甲一', '乙一'], category: '方法', claim_type: '觀點評論' }, body: bodyOf({ title: '乙', claim: '觀點評論' }) },
            { id: 'r3', front: { title: '丙', concepts: ['甲一', '乙一'], category: '其他' }, body: bodyOf({ title: '丙' }), rec: { categoryRaw: '觀測' } },
            { id: 'r4', front: { title: '丁', concepts: ['甲一', '乙一'], category: '風險' }, body: bodyOf({ title: '丁' }) },
            { id: 'r5', front: { title: '戊', concepts: ['甲一', '乙一'], category: '風險' }, body: bodyOf({ title: '戊' }) },
        ])
        const w = { dir, base: { notes: deepStore(rows), holds: deepStore([]) } }
        await runRetag(w, w.base, 0, VOCAB) // 首次只記錄
        return w
    },
    run: async (w, stores, turn) => runRetag(w, stores, turn, VOCAB2),
    noticeOf: (r) => (r?.flag ? [`重標 ${r.flag} 篇`] : []),
    // 通知為篇數:各次有回傳者相加
    sumNotice: true,
    // 重標為跨輪續作之工作(整批未成即停,餘者由其後各輪續行):重跑至工作清空為止
    settled: (w) => !fs.existsSync(`${w.dir}/state/${TAXONOMY_STATE_FILE}`) || !JSON.parse(fs.readFileSync(`${w.dir}/state/${TAXONOMY_STATE_FILE}`, 'utf8')).jobs.length,
    errorsOf: () => [],
}
/** 四個作業 */
export const SCENES = [applyScene, rollbackScene, syncScene, retagScene]

const mdFilesOf = (dir) => fs.readdirSync(`${dir}/notes`).filter((f) => f.endsWith('.md')).sort()

/**
 * 結果之快照(時刻、stamp 已取代)
 *
 * @param {Object} w 輸入情境(dir、base)
 * @returns {Object} 回傳 項目 → 文字
 */
function snapshotOf(w) {
    const plain = plainOf(w.dir)
    const out = {}
    for (const f of mdFilesOf(w.dir)) out[`md ${f}`] = plain(fs.readFileSync(`${w.dir}/notes/${f}`, 'utf8'))
    for (const [cl, st] of Object.entries(w.base)) for (const r of st.dump()) out[`${cl} ${r.id}`] = plain(JSON.stringify(r, Object.keys(flatKeys(r)).sort()))
    const ledger = `${w.dir}/state/${LEDGER}`
    const rows = fs.existsSync(ledger) ? readNoteStockLedger(ledger).map(({ seq, ...r }) => plain(JSON.stringify(r))).sort() : []
    out['處置帳（有效列）'] = rows.join('\n')
    const st = `${w.dir}/state`
    for (const f of (fs.existsSync(st) ? fs.readdirSync(st) : []).filter((x) => x !== LEDGER && !x.includes('.tmp'))) {
        if (f === TAXONOMY_STATE_FILE) {
            const s = JSON.parse(fs.readFileSync(`${st}/${f}`, 'utf8'))
            out[`狀態 ${f}`] = JSON.stringify([s.version, s.jobs, s.mdStale, Object.keys(s).sort()])
        }
        else out[`狀態 ${f}`] = plain(fs.readFileSync(`${st}/${f}`, 'utf8'))
    }
    return out
}
// 物件鍵序不計:深合併與整筆取代之鍵序可不同
function flatKeys(v, out = {}) {
    if (Array.isArray(v)) v.forEach((x) => flatKeys(x, out))
    else if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
            out[k] = 1
            flatKeys(x, out)
        }
    }
    return out
}

const noticesOf = (scene, results) => {
    const all = results.filter(Boolean).flatMap((r) => scene.noticeOf(r))
    if (scene.sumNotice) return [String(all.reduce((n, s) => n + Number(/\d+/.exec(s)?.[0] || 0), 0))]
    return [...new Set(all)].sort()
}

const editAll = (w) => {
    for (const f of mdFilesOf(w.dir)) fs.appendFileSync(`${w.dir}/notes/${f}`, `\n## 附註\n\n- ${NOTE_MARK}\n`)
}

/**
 * 掃描一個作業之每一格
 *
 * @param {Object} scene 輸入 SCENES 之一項
 * @param {String} root 輸入暫存根目錄(每格一個子目錄;由呼叫端清除)
 * @param {Object} [opt={}] 輸入 { modes?:Array('throw'|'kill'|'edit';未給＝全部), only?:Array(只掃這些 k), again?:(k)=>({ mode, at })(第二次執行亦失敗於何處;
 *   該次動作數不及者即正常做完,第三次才以正常環境執行) }
 * @returns {Promise} 回傳 Promise,resolve 回傳 { name, actions:Array(一次做完之動作), cells:Integer(掃過之格數), bad:[{ k, mode, edited:Boolean, fired, why }] }
 */
export async function scanScene(scene, root, opt = {}) {
    let n = 0
    const world = async () => {
        const dir = `${root}/${n++}`.replace(/\\/g, '/')
        fs.mkdirSync(dir, { recursive: true })
        return scene.setup(dir)
    }
    const turn = (w, i, f = {}) => withFault({ root: w.dir, stores: w.base, ...f }, (stores) => scene.run(w, stores, i))
    const drop = (w) => fs.rmSync(w.dir, { recursive: true, force: true })

    const w0 = await world()
    const r0 = await turn(w0, 0)
    if (r0.error) throw r0.error
    if (scene.errorsOf(r0.value).length) throw new Error(`${scene.name}：沒有注入之執行即列錯：${JSON.stringify(scene.errorsOf(r0.value))}`)
    const want = snapshotOf(w0)
    const wantNotice = noticesOf(scene, [r0.value])
    const residue = fs.readdirSync(`${w0.dir}/state`).filter((f) => ![LEDGER, NOTE_SYNC_STATE, TAXONOMY_STATE_FILE].includes(f))
    drop(w0)

    const bad = []
    let cells = 0
    if (residue.length) bad.push({ k: 0, mode: '', edited: false, fired: '', why: `一次做完而留下他檔：${residue.join('、')}` })
    const modes = opt.modes || ['throw', 'kill', 'edit']
    for (let k = 1; k <= r0.log.length; k++) {
        if (opt.only && !opt.only.includes(k)) continue
        for (const mode of modes) {
            if (mode === 'edit' && !/^\w+\.\w+/.test(r0.log[k - 1])) continue
            for (const edited of mode === 'edit' ? [true] : [false, true]) {
                const w = await world()
                const r1 = await turn(w, 0, { mode, at: k, onEdit: () => editAll(w) })
                if (!r1.fired) throw new Error(`${scene.name}：第 ${k} 個動作未觸發`)
                if (edited && mode !== 'edit') editAll(w)
                const kept = () => mdFilesOf(w.dir).filter((f) => !fs.readFileSync(`${w.dir}/notes/${f}`, 'utf8').includes(NOTE_MARK))
                const why = []
                if (mode === 'edit' && kept().length) why.push(`改動被覆寫：${kept().join('、')}`)
                const again = opt.again?.(k)
                const mid = again ? await turn(w, 1, again) : null
                const r2 = await turn(w, again ? 2 : 1)
                const more = mid && !mid.killed && !mid.error ? [mid.value] : []
                for (let i = again ? 3 : 2; scene.settled && !r2.error && !scene.settled(w) && i < TURNS.length; i++) more.push((await turn(w, i)).value)
                if (r2.error) why.push(`重跑拋錯：${r2.error.message}`)
                else if (scene.errorsOf(r2.value).length) why.push(`重跑列錯：${JSON.stringify(scene.errorsOf(r2.value))}`)
                if (edited) {
                    if (!why.some((x) => x.startsWith('改動被覆寫')) && kept().length) why.push(`改動被覆寫：${kept().join('、')}`)
                }
                else {
                    const got = snapshotOf(w)
                    const diff = [...new Set([...Object.keys(want), ...Object.keys(got)])].filter((x) => want[x] !== got[x])
                    if (diff.length) why.push(`結果不同：${diff.join('、')}`)
                    const notice = noticesOf(scene, [r1.killed || r1.error ? null : r1.value, r2.value, ...more])
                    if (JSON.stringify(notice) !== JSON.stringify(wantNotice)) why.push(`通知不同：${wantNotice.filter((x) => !notice.includes(x)).map((x) => `少 ${x}`).concat(notice.filter((x) => !wantNotice.includes(x)).map((x) => `多 ${x}`)).join('、')}`)
                }
                cells++
                if (why.length) bad.push({ k, mode, edited, fired: r1.fired, why: why.join('；') })
                drop(w)
            }
        }
    }
    return { name: scene.name, actions: r0.log, cells, bad }
}

if (isDirectRun(import.meta.url)) {
    const root = path.resolve(process.argv[2] || `test/_tmp/fault-${process.pid}`)
    const verbose = process.argv.includes('--actions')
    const names = process.argv.slice(3).filter((x) => !x.startsWith('--'))
    for (const scene of SCENES.filter((x) => !names.length || names.includes(x.name))) {
        const t = Date.now()
        // --again:第二次執行亦失敗(兩種失敗交替,位置以乘法散布;可重現)
        const again = process.argv.includes('--again') ? (k) => ({ mode: k % 2 ? 'kill' : 'throw', at: 1 + (k * 37) % 71 }) : undefined
        const r = await scanScene(scene, `${root}/${SCENES.indexOf(scene)}`, again ? { modes: ['throw', 'kill'], again } : {})
        console.log(`${r.name}：動作 ${r.actions.length}、掃 ${r.cells} 格、不符 ${r.bad.length} 格（${Date.now() - t} ms）`)
        if (verbose) r.actions.forEach((a, i) => console.log(`    ${i + 1} ${a}`))
        for (const b of r.bad) console.log(`  k=${b.k} ${b.mode}${b.edited ? '＋改檔' : ''} [${b.fired}] ${b.why}`)
    }
    fs.rmSync(root, { recursive: true, force: true })
}

export default { SCENES, scanScene }
