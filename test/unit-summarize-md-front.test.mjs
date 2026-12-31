// unit-summarize-md-front.test.mjs — 筆記 md 之檔首 BOM,與讀不到屬性區塊(frontmatter)時不得以空值覆寫既有標題與概念
// 規則(出自 core/md/md 之 parseFrontmatter、mdFrontProblemOf 與各寫回路徑之 JSDoc):
//   F1 檔首之 BOM(U+FEFF)於解析時去除(連續者一併去除),其他位置者不動;寫出之檔不帶 BOM
//   F2 帶 BOM 之檔於各路徑之結果(寫出之檔、記錄、回傳、紀錄)與不帶者相同;不須改寫者不動原檔
//   F3 讀不到屬性區塊(無區塊、未關閉、區塊無任何鍵、空檔)、屬性區塊沒有 title、或本文起首另有一段屬性區塊者:各寫回路徑一律略過該篇——
//     md 逐位元不變,記錄之標題、概念、一句話重點與同步雜湊不變,並於結果列明:
//     同步 frontMissing(有才附)與樣本、不計 read、不回填、待判不動,子階段 WARN;存量處置之預演列 unfixable、套用列 errors、連鎖斷言列 problems、
//     回退列 conflicts;重標記 mdFailed 與 mdStale(記錄之分類照改,修好後下輪修補);還原閘列 SS2 違反而不給修正
//     終止列須為整列之 ---(其後只許空白);概念、限制有列而讀不成陣列者(分行之清單、元素未以雙引號包住、空值)同此處置,寫成 [] 者為清空
//   F4 本文起首為分隔線(非屬性區塊)之檔照常處理
//   F5 使用者修好檔案後,下一次照常同步、修補;曾被清空標題與概念之記錄,全量同步即由 md 還原
//   F6 改寫 md 者(同步、存量處置與其回退、重標)只改所處置之欄:屬性區塊中不認得之列(中文或含連字號之鍵、分行之清單、註解、空行、__proto__)與值未變之鍵
//     逐字保留;未以雙引號包住之陣列仍為原寫法
// 執行:自套件根 node <mocha> test/unit-summarize-md-front.test.mjs(暫存 test/_tmp/summarize-md-front-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { memStore, genClockTZ, nullLogger } from './tools/captureForTest.mjs'
import { recLog, bagCtx } from './tools/stageKit.mjs'
import { parseFrontmatter, readMd, writeMd, mdText, mdFrontProblemOf, rewriteMdText } from '../src/core/md/md.mjs'
import { resolveSummarizeSettings } from '../src/core/summarizeSettings.mjs'
import { resolveSummarizeVocab } from '../src/core/vocab/summarizeVocab.mjs'
import { syncFieldsOf, syncHashOf } from '../src/stores/noteSync.mjs'
import { syncNotes } from '../src/ops/syncNotes.mjs'
import { createNoteRestoreGate } from '../src/ops/noteRestoreGate.mjs'
import { planNoteStockFix, applyNoteStockFix, verifyNoteStockChain, rollbackNoteStockFix } from '../src/standards/stockFix.mjs'
import { stageRetag } from '../src/stages/retagStage.mjs'
import { stageSync } from '../src/stages/syncStage.mjs'

const TMP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), `_tmp/summarize-md-front-${process.pid}`).replace(/\\/g, '/')
const clock = genClockTZ('Asia/Taipei')
const BOM = String.fromCharCode(0xFEFF)
const AT = '2026-10-05T04:00:00+08:00'
const VOCAB = resolveSummarizeVocab({ categories: ['甲類', '乙類', '其他'], evidenceLevels: ['高', '中', '低'], claimTypes: ['實證研究', '觀點評論'] })
/** 類別改名後之詞彙表(甲類 → 丙類;重標之機械改寫) */
const VOCAB2 = resolveSummarizeVocab({ categories: ['丙類', '乙類', '其他'], categoryRenames: { 甲類: '丙類' }, evidenceLevels: ['高', '中', '低'], claimTypes: ['實證研究', '觀點評論'] })
/** 標題含簡體(SS3 可修):存量處置與同步皆會改寫 md */
const TITLE = '动量要素'
const FRONT = { slug: 'n1', title: TITLE, concepts: ['動量', '實測'], category: '甲類', claim_type: '實證研究', evidence_level: '中' }
const BODY = `# ${TITLE}\n\n## 一句話重點\n\n重點\n\n## 核心知識\n\n- 要點`
const GOOD = mdText(FRONT, BODY)
const HASH = syncHashOf(syncFieldsOf(parseFrontmatter(GOOD)))
const NO_FRONT = `${BODY}\n`

const CONCEPTS_LOST = '屬性區塊之 concepts 讀不成陣列（須為 ["甲", "乙"] 之形式）'

/** 讀不到屬性區塊或區塊不可信之形式 → 說明 */
const LOST = {
    '無屬性區塊': [NO_FRONT, '讀不到屬性區塊'],
    'BOM＋無屬性區塊': [BOM + NO_FRONT, '讀不到屬性區塊'],
    '屬性區塊未關閉': [GOOD.replace(/\n---\n/, '\n'), '讀不到屬性區塊'],
    '屬性區塊無鍵': [`---\n---\n\n${NO_FRONT}`, '讀不到屬性區塊'],
    '空檔': ['', '讀不到屬性區塊'],
    '只有BOM': [BOM, '讀不到屬性區塊'],
    '空區塊＋原區塊': [`---\n---\n\n${GOOD}`, '讀不到屬性區塊'],
    '空行區塊＋原區塊': [`---\n\n---\n\n${GOOD}`, '讀不到屬性區塊'],
    '只有類別之區塊＋原區塊': [`---\ncategory: "丙類"\n---\n\n${GOOD}`, '本文起首另有一段屬性區塊'],
    '只有類別之區塊＋BOM＋原區塊': [`---\ncategory: "丙類"\n---\n\n${BOM}${GOOD}`, '本文起首另有一段屬性區塊'],
    '兩段完整之區塊': [`${GOOD.slice(0, GOOD.indexOf('\n---\n') + 5)}\n${GOOD}`, '本文起首另有一段屬性區塊'],
    '終止列後另有文字': [GOOD.replace('\n---\n', '\n---附註\n'), '讀不到屬性區塊'],
    '概念為分行之清單': [GOOD.replace(/^concepts: .*$/m, 'concepts:\n  - 動量\n  - 實測'), CONCEPTS_LOST],
    '概念未以雙引號包住': [GOOD.replace(/^concepts: .*$/m, 'concepts: [動量, 實測]'), CONCEPTS_LOST],
    '概念有一項未包住': [GOOD.replace(/^concepts: .*$/m, 'concepts: ["動量", 實測]'), CONCEPTS_LOST],
    '概念為單一文字': [GOOD.replace(/^concepts: .*$/m, 'concepts: 動量'), CONCEPTS_LOST],
    '限制為分行之清單': [GOOD.replace(/^concepts: .*$/m, (x) => `${x}\ncaveats:\n  - 樣本有限`), CONCEPTS_LOST.replace('concepts', 'caveats')],
    '只有類別之區塊': [`---\ncategory: "丙類"\n---\n\n${NO_FRONT}`, '屬性區塊沒有標題（title）'],
}
let seq = 0

/**
 * 一篇筆記之環境(記錄為正常檔所得之值;檔案內容另給)
 * @param {String} text 輸入 md 檔案內容
 * @param {Object} [patch] 輸入記錄之覆寫
 * @returns {Object} 回傳 { dir, file, notes, holds, deps, text, log }
 */
function envOf(text, patch = {}) {
    const dir = `${TMP}/d${++seq}`
    const file = `${dir}/notes/n1.md`
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text, 'utf8')
    const notes = memStore([{ id: 'n1', title: TITLE, concepts: ['動量', '實測'], summary: '重點', category: '甲類', claimType: '實證研究', evidenceLevel: '中', caveats: [], file, syncHash: HASH, ...patch }])
    const holds = memStore([])
    const log = recLog()
    return { dir, file, notes, holds, log, text, deps: { stores: { notes, holds }, dirs: { state: `${dir}/state` }, clock: { ...clock, iso8: () => AT }, vocab: VOCAB, log } }
}
const textOf = (e) => fs.readFileSync(e.file, 'utf8')
/** 記錄(去檔案路徑:各環境不同) */
const recOf = async (e) => {
    const { file, ...r } = await e.notes.get('n1')
    return r
}
/** 斷言 md 與記錄皆未變 */
async function assertUntouched(e, before, label) {
    assert.equal(textOf(e), e.text, `${label}:md 逐位元不變`)
    assert.deepEqual(await recOf(e), before, `${label}:記錄不變`)
}
/** 屬性區塊之段數(行首之 title 鍵數) */
const blocksOf = (text) => (text.match(/^title: /gm) || []).length
/** 改寫檔案並把 mtime 推後(晚於水位) */
const put = (e, text) => {
    fs.writeFileSync(e.file, text, 'utf8')
    const t = new Date(Date.now() + 5000)
    fs.utimesSync(e.file, t, t)
}
/** 重標:先以舊詞彙建立分類法狀態,再以改名後之詞彙執行 */
const retag = (e, vocab, log = nullLogger()) => stageRetag().run(bagCtx({ stores: { notes: e.notes }, settings: resolveSummarizeSettings({}), dirs: e.deps.dirs, clock: e.deps.clock, ai: {}, vocab }, log, { remainingMs: () => Infinity, expired: () => false }))
/** 把各環境專屬之路徑換成固定字樣(比較兩環境之產物用) */
const norm = (e, v) => JSON.parse(JSON.stringify(v).replaceAll('\\\\', '/').replaceAll(e.dir, '<dir>'))

describe('unit-summarize-md-front', function() {

    after(() => {
        fs.rmSync(TMP, { recursive: true, force: true })
    })

    // ══════════════════════════ 解析與判定 ══════════════════════════
    describe('解析', function() {

        it('F1 檔首之 BOM 去除(一個、連續兩個、CRLF 檔),front 與 body 同不帶者;無屬性區塊者 body 亦不帶;其他位置之 U+FEFF 不動', () => {
            const want = parseFrontmatter(GOOD)
            assert.equal(want.front.title, TITLE, '前提:不帶 BOM 者讀得到')
            assert.deepEqual(parseFrontmatter(BOM + GOOD), want)
            assert.deepEqual(parseFrontmatter(BOM + BOM + GOOD), want)
            const crlf = GOOD.replaceAll('\n', '\r\n')
            assert.deepEqual(parseFrontmatter(BOM + crlf), parseFrontmatter(crlf))
            assert.deepEqual(parseFrontmatter(`${BOM}純文字`), { front: {}, body: '純文字' })
            assert.deepEqual(parseFrontmatter(`---\ntitle: "甲${BOM}乙"\n---\n\n丙${BOM}丁`), { front: { title: `甲${BOM}乙` }, body: `\n丙${BOM}丁` })
        })

        it('F1 readMd 同一判讀;以其產物寫回者不帶 BOM、逐位元同不帶者', () => {
            const e = envOf(BOM + GOOD)
            const md = readMd(e.file)
            assert.deepEqual(md, parseFrontmatter(GOOD))
            writeMd(e.file, md.front, md.body)
            assert.equal(textOf(e), GOOD)
        })

        it('F3 終止列:其後只許空白(空格、定位字元);「---文字」不是終止列,其後之鍵仍屬屬性區塊、本文自真正之終止列之後起', () => {
            const want = parseFrontmatter(GOOD)
            for (const end of ['--- ', '---\t \t']) assert.deepEqual(parseFrontmatter(GOOD.replace('\n---\n', `\n${end}\n`)), want, JSON.stringify(end))
            const [head, ...rest] = GOOD.split('\nconcepts: ')
            const mid = `${head}\n---附註\nconcepts: ${rest.join('\nconcepts: ')}`
            assert.deepEqual(parseFrontmatter(mid), want)
            assert.equal(mdFrontProblemOf(parseFrontmatter(mid)), '')
            assert.deepEqual(parseFrontmatter('---\ntitle: "甲"\n---'), { front: { title: '甲' }, body: '' }, '檔案止於終止列')
        })

        it('F3 mdFrontProblemOf:正常者與本文起首為分隔線者回空字串;讀不到區塊、另有一段區塊、沒有標題者回說明;非 md 物件亦回說明', () => {
            assert.equal(mdFrontProblemOf(parseFrontmatter(GOOD)), '')
            assert.equal(mdFrontProblemOf(parseFrontmatter(BOM + GOOD)), '')
            assert.equal(mdFrontProblemOf(parseFrontmatter(GOOD.replaceAll('\n', '\r\n'))), '')
            for (const lead of ['---\n\n', '---\n\n前言\n\n---\n\n', '---\n甲: 乙\n---\n\n', '***\n\n']) assert.equal(mdFrontProblemOf(parseFrontmatter(mdText(FRONT, lead + BODY))), '', JSON.stringify(lead))
            assert.equal(mdFrontProblemOf({ front: { title: '' }, body: '' }), '', '標題之值為空者屬使用者之編修,不屬讀不到')
            for (const [name, [text, why]] of Object.entries(LOST)) assert.equal(mdFrontProblemOf(parseFrontmatter(text)), why, name)
            for (const v of [null, undefined, 'x', 5, []]) assert.equal(mdFrontProblemOf(v), '讀不到 md', String(v))
            assert.equal(mdFrontProblemOf({ body: 'x' }), '讀不到屬性區塊')
        })
    })

    // ══════════════════════════ 帶 BOM 之檔 ══════════════════════════
    describe('帶 BOM 之檔', function() {

        /** 各路徑:以同一流程執行於帶 BOM 與不帶之檔,回傳可比較之產物 */
        const PATHS = {
            '同步': async (e) => {
                const r = await syncNotes(e.deps, { all: true })
                return { r, log: e.log.lines }
            },
            '同步(標題改過)': async (e) => {
                e.notes.patch('n1', { syncHash: 'old' })
                const r = await syncNotes(e.deps, { all: true })
                return { r, log: e.log.lines, holds: await e.holds.select() }
            },
            '同步(回填)': async (e) => {
                await e.notes.patch('n1', { syncHash: '' })
                return { r: await syncNotes(e.deps) }
            },
            '存量處置與回退': async (e) => {
                const plan = await planNoteStockFix(e.deps)
                const a = await applyNoteStockFix(e.deps, plan, { at: AT })
                const mid = textOf(e)
                const v = await verifyNoteStockChain(e.deps, a.ledger)
                const rb = await rollbackNoteStockFix(e.deps, a.ledger, { at: AT })
                return { plan, a, mid, v, rb }
            },
            '重標': async (e) => {
                await retag(e, VOCAB)
                const r = await retag(e, VOCAB2, e.log)
                return { r: r.detail, log: e.log.lines }
            },
            '還原閘': async (e) => {
                const g = await createNoteRestoreGate({ stores: { notes: memStore([]) }, vocab: VOCAB, clock: e.deps.clock }).check({ record: await e.notes.get('n1'), md: readMd(e.file) })
                return { g }
            },
        }
        /** 會改寫 md 之路徑(寫出者不帶 BOM);其餘不動原檔 */
        const WRITES = ['同步(標題改過)', '存量處置與回退', '重標']

        for (const [name, run] of Object.entries(PATHS)) {
            it(`F2 ${name}:記錄、回傳與紀錄同不帶 BOM 者;${WRITES.includes(name) ? '寫出之檔逐位元相同、不帶 BOM、只有一段屬性區塊' : '不動原檔'}`, async () => {
                const plain = envOf(GOOD)
                const want = norm(plain, await run(plain))
                for (const pre of [BOM, BOM + BOM]) {
                    const e = envOf(pre + GOOD)
                    assert.deepEqual(norm(e, await run(e)), want)
                    assert.deepEqual(await recOf(e), await recOf(plain))
                    if (WRITES.includes(name)) {
                        assert.equal(textOf(e), textOf(plain))
                        assert.equal(textOf(e).includes(BOM), false)
                        assert.equal(blocksOf(textOf(e)), 1)
                    }
                    else assert.equal(textOf(e), pre + GOOD)
                }
            })
        }

        it('F2 前提:上列各路徑於不帶 BOM 之檔確有處置(同步改寫標題、存量處置套用並回退一篇、重標改名一篇)', async () => {
            const a = envOf(GOOD)
            const s = await PATHS['同步(標題改過)'](a)
            assert.deepEqual([s.r.changed, s.r.stdFixed, (await a.notes.get('n1')).title], [1, 1, '動量要素'])
            const b = envOf(GOOD)
            const x = await PATHS.存量處置與回退(b)
            assert.deepEqual([x.a.applied.length, x.v.problems, x.rb.restored, x.rb.conflicts, textOf(b) === GOOD], [1, [], 1, [], true])
            assert.match(x.mid, /^title: "動量要素"$/m)
            const c = envOf(GOOD)
            assert.equal((await PATHS.重標(c)).r.mechChanged, 1)
            assert.match(textOf(c), /^category: "丙類"$/m)
        })
    })

    // ══════════════════════════ 改寫只動所處置之欄 ══════════════════════════
    describe('改寫只動所處置之欄,其餘逐字保留', function() {

        /** 本套件不讀不寫之列(各種合法寫法) */
        const EXTRA = [
            '中文鍵: 自訂之值', 'my-key: "含 \\"引號\\" 與 # 井號"', 'related: [a, b]', 'aliases:', '  - 別名甲', '  - "別名乙"', '# 使用者之註解', '',
            '__proto__: 使用者之值', 'rating: 007', 'done: yes', 'when: 2026-10-05', 'single: \'it\'\'s\'', 'multi: |', '  第一行', '  第二行', 'nested:', '    k: v', 'empty:', 'spaced:    前有四個空格', '"quoted key": 1',
        ]
        /** 插在各鍵之間之前言:extra 分三段置於首、中、尾 */
        const withExtra = (text) => {
            const [head, rest] = [text.slice(0, 4), text.slice(4)]
            const end = rest.indexOf('\n---\n')
            const own = rest.slice(0, end).split('\n')
            // 切點皆不在鍵與其續行之間
            const parts = [EXTRA.slice(0, 3), EXTRA.slice(3, 13), EXTRA.slice(13)]
            return `${head}${[...parts[0], ...own.slice(0, 2), ...parts[1], ...own.slice(2), ...parts[2]].join('\n')}${rest.slice(end)}`
        }
        /** 前言之各列(不含界線列) */
        const frontLines = (text) => text.slice(4, text.indexOf('\n---\n', 3)).split('\n')
        const OWN = /^(slug|title|concepts|category|claim_type|evidence_level|caveats|produced_\w+): /
        const others = (text) => frontLines(text).filter((l) => !OWN.test(l))
        const own = (text) => frontLines(text).filter((l) => OWN.test(l))
        const SRC = withExtra(GOOD)
        const REC = { syncHash: syncHashOf(syncFieldsOf(parseFrontmatter(SRC))) }

        it('F6 前提:夾具之前言可讀(標題、概念同原檔)、不認得之列俱在', () => {
            assert.deepEqual(['title', 'concepts', 'category'].map((k) => parseFrontmatter(SRC).front[k]), [FRONT.title, FRONT.concepts, FRONT.category])
            assert.equal(mdFrontProblemOf(parseFrontmatter(SRC)), '')
            assert.deepEqual(others(SRC), EXTRA)
        })

        it('F6 存量處置:套用只改標題等所處置之欄並加產出鏈之鍵,其餘逐字相同;回退後整檔逐位元回到原狀;重跑亦然', async () => {
            const e = envOf(SRC, REC)
            const a = await applyNoteStockFix(e.deps, await planNoteStockFix(e.deps), { at: AT })
            const mid = textOf(e)
            assert.deepEqual([a.applied.length, a.errors], [1, []])
            assert.deepEqual(others(mid), EXTRA)
            assert.deepEqual(own(mid).filter((l) => !l.startsWith('produced_')), own(SRC).map((l) => (l.startsWith('title: ') ? 'title: "動量要素"' : l)))
            assert.equal(readMd(e.file).front.title, '動量要素')
            const rb = await rollbackNoteStockFix(e.deps, a.ledger, { at: AT })
            assert.deepEqual([rb.restored, rb.conflicts, rb.errors], [1, [], []])
            assert.equal(textOf(e), SRC)
        })

        it('F6 同步:使用者改檔後之確定性修正只改標題,其餘逐字相同', async () => {
            const e = envOf(SRC, { syncHash: 'old' })
            await syncNotes(e.deps, { all: true })
            assert.deepEqual(others(textOf(e)), EXTRA)
            assert.deepEqual(own(textOf(e)).filter((l) => !l.startsWith('produced_')), own(SRC).map((l) => (l.startsWith('title: ') ? 'title: "動量要素"' : l)))
        })

        it('F6 重標:只改類別,其餘逐字相同(含未以雙引號包住之 related)', async () => {
            const e = envOf(SRC, REC)
            await retag(e, VOCAB)
            await retag(e, VOCAB2, e.log)
            assert.deepEqual(others(textOf(e)), EXTRA)
            assert.deepEqual(own(textOf(e)).filter((l) => !l.startsWith('produced_')), own(SRC).map((l) => (l.startsWith('category: ') ? 'category: "丙類"' : l)))
            assert.equal(parseFrontmatter(textOf(e)).front.category, '丙類')
        })

        it('F6 rewriteMdText:值未變之鍵維持原寫法;改值者只換該列(連同其續行);刪鍵者移除;新鍵附於末列;沒有前言者新建', () => {
            const src = '---\ntitle: 甲\nrelated: [a, b]\ntags:\n  - x\n---\n\n本文\n'
            const { front, body } = parseFrontmatter(src)
            assert.equal(rewriteMdText(src, front, body), src, '一字未改')
            assert.equal(rewriteMdText(src, { ...front, title: '乙' }, body), src.replace('title: 甲', 'title: "乙"'))
            assert.equal(rewriteMdText(src, { ...front, added: '新' }, body), src.replace('\n---\n\n', '\nadded: "新"\n---\n\n'))
            const { related, ...rest } = front
            assert.equal(rewriteMdText(src, rest, body), src.replace('related: [a, b]\n', ''), String(related))
            assert.equal(rewriteMdText('只有本文', { title: '甲' }, '只有本文'), mdText({ title: '甲' }, '只有本文'))
            for (const none of [undefined, null, '']) assert.equal(rewriteMdText(none, { title: '甲' }, '文'), mdText({ title: '甲' }, '文'))
            for (const none of [undefined, null, 5]) assert.equal(rewriteMdText(src, none, '文'), mdText({}, '文'))
            for (const none of [undefined, null, 5]) assert.equal(rewriteMdText(src, front, none), src.replace('本文\n', '\n'))
        })

        it('F6 rewriteMdText:原承接之列屬舊值,改值或刪鍵時一併去除;行首之清單項亦為承接之列,行首之「-文字」不是', () => {
            const src = '---\ntitle: 甲\ntags:\n  - x\n- y\n-z\nend: 1\n---\n\n本文\n'
            const { front, body } = parseFrontmatter(src)
            assert.equal(rewriteMdText(src, front, body), src)
            assert.equal(rewriteMdText(src, { ...front, tags: ['新'] }, body), src.replace('tags:\n  - x\n- y\n', 'tags: ["新"]\n'))
            const { tags, ...rest } = front
            assert.equal(tags, '')
            for (const gone of [rest, { ...rest, tags: undefined }, { ...rest, tags: null }]) assert.equal(rewriteMdText(src, gone, body), src.replace('tags:\n  - x\n- y\n', ''))
        })

        it('F6 rewriteMdText:首列即為縮排者照留;同名之鍵重複者,值未變時照留、改值時只留末列;與內建成員同名之鍵刪去即移除', () => {
            const head = '---\n  縮排之首列\ntitle: 甲\n---\n\n文\n'
            const h = parseFrontmatter(head)
            assert.equal(rewriteMdText(head, { ...h.front, title: '乙' }, h.body), head.replace('title: 甲', 'title: "乙"'))
            const dup = '---\nn: 1\ntitle: 甲\nn: 2\n---\n\n文\n'
            const d = parseFrontmatter(dup)
            assert.equal(d.front.n, 2)
            assert.equal(rewriteMdText(dup, d.front, d.body), dup)
            assert.equal(rewriteMdText(dup, { ...d.front, n: 3 }, d.body), '---\ntitle: 甲\nn: 3\n---\n\n文\n')
            const own = '---\ntitle: 甲\ntoString: 1\n---\n\n文\n'
            const { toString: gone, ...rest } = parseFrontmatter(own).front
            assert.equal(gone, 1)
            assert.equal(rewriteMdText(own, rest, '文'), '---\ntitle: 甲\n---\n\n文\n')
        })

        it('F6 rewriteMdText:帶 BOM 或 CRLF 之檔同樣保留未改之列(寫出不帶 BOM、換行為 LF);值內有單獨之 CR、U+2028 者仍壓成空格', () => {
            const src = '---\ntitle: 甲\n中文鍵: 值\nrelated: [a, b]\n---\n\n本文\n'
            const { front, body } = parseFrontmatter(src)
            assert.equal(rewriteMdText(`${String.fromCharCode(0xFEFF)}${src}`, front, body), src)
            assert.equal(rewriteMdText(src.replace(/\n/g, '\r\n'), front, body), src)
            for (const br of ['\r', String.fromCharCode(0x2028), String.fromCharCode(0x2029)]) {
                const raw = `---\ntitle: "甲${br}乙"\n中文鍵: 值\n---\n\n文\n`
                const p = parseFrontmatter(raw)
                assert.equal(rewriteMdText(raw, p.front, p.body), '---\ntitle: "甲 乙"\n中文鍵: 值\n---\n\n文\n')
            }
        })

        it('F6 解析:鍵為 __proto__ 者不讀且不改物件之原型;值為該字樣者照讀', () => {
            const { front } = parseFrontmatter('---\n__proto__: ["甲"]\ntitle: __proto__\n---\n\n文\n')
            assert.equal(Object.getPrototypeOf(front) === Object.prototype, true)
            assert.deepEqual(Object.entries(front), [['title', '__proto__']])
        })
    })

    // ══════════════════════════ 讀不到屬性區塊 ══════════════════════════
    describe('讀不到屬性區塊:略過並列明,md 與記錄不變', function() {

        for (const [name, [text, why]] of Object.entries(LOST)) {

            it(`F3 同步:${name}——計 frontMissing 與樣本,不計 read、不回填、不登錄待判;子階段 WARN`, async () => {
                for (const patch of [{}, { syncHash: '' }]) {
                    const e = envOf(text, patch)
                    const before = await recOf(e)
                    const r = await syncNotes(e.deps, { all: true })
                    assert.deepEqual([r.scanned, r.read, r.changed, r.backfilled, r.mdMissing, r.frontMissing, r.frontMissingSample, r.stdHeld], [1, 0, 0, 0, 0, 1, [`n1：${why}`], 0])
                    await assertUntouched(e, before, name)
                    assert.deepEqual(await e.holds.select(), [])
                }
                const e = envOf(text)
                const rep = await stageSync().run(bagCtx({ ...e.deps, stores: e.deps.stores }, e.log))
                assert.equal(rep.detail.frontMissing, 1)
                assert.equal('frontMissingSample' in rep.detail, false)
                assert.deepEqual(e.log.lines.filter((l) => l.startsWith('WARN ')), [`WARN 筆記同步：1 篇筆記之 md 屬性區塊讀不到或不完整（例 n1：${why}）——該篇略過，不以空值覆寫記錄之標題與概念，請修正該 md 檔首之屬性區塊`])
            })

            it(`F3 存量處置:${name}——預演列 unfixable、不列 items;以正常檔所得之計畫套用者列 errors`, async () => {
                const e = envOf(text)
                const before = await recOf(e)
                const plan = await planNoteStockFix(e.deps)
                assert.deepEqual(plan.items, [])
                assert.ok(plan.unfixable.length > 0 && plan.unfixable.every((x) => x.id === 'n1' && x.detail === why), JSON.stringify(plan.unfixable))
                await assertUntouched(e, before, name)

                const f = envOf(GOOD)
                const p = await planNoteStockFix(f.deps)
                assert.equal(p.items.length, 1, '前提:正常檔有可修之處')
                f.text = text
                fs.writeFileSync(f.file, text, 'utf8')
                const b2 = await recOf(f)
                const a = await applyNoteStockFix(f.deps, p, { at: AT })
                assert.deepEqual([a.applied, a.stale, a.ledger, a.errors], [[], [], [], [{ id: 'n1', object: 'note', error: why }]])
                await assertUntouched(f, b2, name)
            })

            it(`F3 連鎖斷言與回退:${name}——套用後檔案改成此形,列 problems 與 conflicts,md 與記錄不變`, async () => {
                const e = envOf(GOOD)
                const a = await applyNoteStockFix(e.deps, await planNoteStockFix(e.deps), { at: AT })
                assert.equal(a.applied.length, 1, '前提:已套用一篇')
                e.text = text
                fs.writeFileSync(e.file, text, 'utf8')
                const before = await recOf(e)
                assert.deepEqual((await verifyNoteStockChain(e.deps, a.ledger)).problems, [`筆記 n1：${why}`])
                const rb = await rollbackNoteStockFix(e.deps, a.ledger, { at: AT })
                assert.deepEqual([rb.restored, rb.conflicts, rb.errors, rb.notes], [0, [{ id: 'n1', object: 'note', units: [`（${why}）`] }], [], []])
                await assertUntouched(e, before, name)
            })

            it(`F3 重標:${name}——記錄之類別照改,md 不動、計 mdFailed、WARN;檔案修好後下輪修補`, async () => {
                const e = envOf(text)
                await retag(e, VOCAB)
                const log = recLog()
                const r = await retag(e, VOCAB2, log)
                assert.deepEqual([r.detail.mechChanged, r.detail.mdFailed], [1, 1])
                assert.equal(textOf(e), text)
                const rec = await e.notes.get('n1')
                assert.deepEqual([rec.title, rec.concepts, rec.category], [TITLE, ['動量', '實測'], '丙類'])
                assert.deepEqual(log.lines.filter((l) => l.startsWith('WARN ')), [`WARN 分類法：筆記 n1 之 md 改寫失敗（${why}），記錄已改，下輪修補`])
                assert.equal((await retag(e, VOCAB2)).detail.mdRepaired, 0, '未修好前不改寫')
                assert.equal(textOf(e), text)
                put(e, GOOD)
                assert.equal((await retag(e, VOCAB2)).detail.mdRepaired, 1)
                assert.match(textOf(e), /^category: "丙類"$/m)
            })

            it(`F3 還原閘:${name}——列 SS2 違反,不給修正`, async () => {
                const e = envOf(text)
                const md = readMd(e.file)
                const g = await createNoteRestoreGate({ stores: { notes: memStore([]) }, vocab: VOCAB, clock: e.deps.clock }).check({ record: await e.notes.get('n1'), md })
                const res = { std: 'SS2', status: 'violation', detail: why, field: '' }
                assert.deepEqual(g, { md, mdChanged: false, recordPatch: {}, changes: [], results: [res], violations: [res], undetermined: [], contentChanged: false, titleChanged: false })
            })
        }

        it('F3 還原閘:md 為 null 者同列 SS2 違反,不給修正;hold 將該違反登錄待判', async () => {
            const e = envOf(GOOD)
            const gate = createNoteRestoreGate({ stores: { notes: memStore([]), holds: e.holds }, vocab: VOCAB, clock: e.deps.clock })
            const record = await e.notes.get('n1')
            const g = await gate.check({ record, md: null })
            assert.deepEqual([g.md, g.mdChanged, g.recordPatch, g.violations.map((r) => [r.std, r.detail])], [null, false, {}, [['SS2', '讀不到 md']]])
            assert.deepEqual(await gate.hold(record, g.results), { held: ['SS2'], noHolds: false })
        })

        it('F3 同步:多篇時樣本至多三篇,其餘筆記照常同步;沒有此類檔時結果無此二鍵', async () => {
            const e = envOf(GOOD)
            const mk = (id, text, o = {}) => {
                const file = `${e.dir}/notes/${id}.md`
                fs.writeFileSync(file, text, 'utf8')
                return { ...recs, id, file, ...o }
            }
            const recs = await e.notes.get('n1')
            await e.notes.insertNew(['a', 'b', 'c', 'd'].map((id) => mk(id, NO_FRONT)))
            await e.notes.insertNew([mk('z', GOOD.replace('重點\n\n## 核心', '新重點\n\n## 核心'))])
            const r = await syncNotes(e.deps, { all: true })
            assert.deepEqual([r.scanned, r.read, r.frontMissing, r.changedIds], [6, 2, 4, ['z']])
            assert.deepEqual(r.frontMissingSample, ['a', 'b', 'c'].map((id) => `${id}：讀不到屬性區塊`))
            const ok = envOf(GOOD)
            assert.deepEqual(Object.keys(await syncNotes(ok.deps, { all: true })).filter((k) => k.startsWith('front')), [])
        })

        it('F3 同步:已有未結待判者,檔案讀不到屬性區塊時不重驗、不結案', async () => {
            const e = envOf(GOOD.replace('evidence_level: "中"', 'evidence_level: "不明"'), { syncHash: 'old' })
            await syncNotes(e.deps, { all: true })
            const held = (await e.holds.select()).map((h) => [h.std, h.status, h.detail])
            assert.deepEqual(held.map((h) => h.slice(0, 2)), [['SS2', 'open']], '前提:證據等級不在清單 → 登錄待判')
            put(e, NO_FRONT)
            const r = await syncNotes(e.deps)
            assert.deepEqual([r.frontMissing, r.stdHeld, r.stdResolved], [1, 0, 0])
            assert.deepEqual((await e.holds.select()).map((h) => [h.std, h.status, h.detail]), held)
        })
    })

    // ══════════════════════════ 不屬此情形者與修復 ══════════════════════════
    describe('照常處理者與修復', function() {

        it('F4 本文起首為分隔線之檔:同步、存量處置、重標照常,分隔線保留', async () => {
            const text = mdText(FRONT, `---\n\n${BODY}`)
            const e = envOf(text, { syncHash: 'old' })
            const r = await syncNotes(e.deps, { all: true })
            assert.deepEqual([r.changed, r.read, 'frontMissing' in r], [1, 1, false])
            const f = envOf(text)
            const a = await applyNoteStockFix(f.deps, await planNoteStockFix(f.deps), { at: AT })
            assert.equal(a.applied.length, 1)
            assert.match(textOf(f), /\n---\n\n---\n\n# 動量要素\n/)
            const g = envOf(text)
            await retag(g, VOCAB)
            assert.equal((await retag(g, VOCAB2)).detail.mdFailed, 0)
            assert.match(textOf(g), /\n---\n\n---\n\n# 动量要素\n/)
        })

        it('F4 概念寫成 [] 為清空:記錄之概念隨之清空(與讀不成陣列者不同)', async () => {
            for (const v of ['[]', '[ ]']) {
                const e = envOf(GOOD.replace(/^concepts: .*$/m, `concepts: ${v}`).replaceAll(TITLE, '動量要素'), { title: '動量要素' })
                const r = await syncNotes(e.deps, { all: true })
                assert.deepEqual([r.changed, 'frontMissing' in r, (await e.notes.get('n1')).concepts], [1, false, []], v)
            }
        })

        it('F5 使用者補回屬性區塊後,下一次同步(不必全量)照常同步', async () => {
            const e = envOf(NO_FRONT)
            assert.equal((await syncNotes(e.deps)).frontMissing, 1)
            put(e, mdText({ ...FRONT, title: '動能要素' }, BODY.replace(TITLE, '動能要素')))
            const r = await syncNotes(e.deps)
            assert.deepEqual([r.changed, (await e.notes.get('n1')).title], [1, '動能要素'])
        })

        it('F5 記錄之標題與概念曾被清空、md 為帶 BOM 之正常檔者:全量同步由 md 還原', async () => {
            const e = envOf(BOM + mdText({ ...FRONT, title: '動量要素' }, BODY.replace(TITLE, '動量要素')), { title: '', concepts: [], syncHash: syncHashOf({ title: '', concepts: [], summary: '重點' }) })
            const r = await syncNotes(e.deps, { all: true })
            const rec = await e.notes.get('n1')
            assert.deepEqual([r.changed, rec.title, rec.concepts], [1, '動量要素', ['動量', '實測']])
        })
    })
})
