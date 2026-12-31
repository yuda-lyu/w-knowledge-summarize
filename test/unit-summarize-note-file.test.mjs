// unit-summarize-note-file.test.mjs — 筆記 md 之改寫與新建:寫入前核對全文、同名而無主之檔先改名保留(stores/noteFile;mwPersistNote、摘要子階段)
// 規則(出自 stores/noteFile 檔頭與 mwPersistNote 之 JSDoc):
//   F1 改寫既有 md:寫入當下重讀全文,與本次讀到者逐字相同才寫;不同(含檔案已不存在)不寫、回 false。比對與寫入之間沒有等待
//     同步、存量套用於讀取後之等待期間 md 被改動者:該篇略過並列明(同步 mdChanged 與 WARN、套用 errors),記錄、處置帳不動;下一次以改動後之內容完成
//   F2 摘要落地時同名之檔已存在而沒有記錄指向它 → 改名為 <原檔名>.orphan-<時刻>(同夾、不以 .md 結尾)後寫新檔;內容逐位元保留;WARN 與報告之 mdOrphaned 列明
//   F3 該檔有他篇筆記之記錄指向(同一檔以檔案系統判:不分大小寫之磁碟上大小寫不同者亦是)→ 拋錯,不改名、不寫、不入庫
//   F4 改名失敗(目標已存在、被占用)→ 拋錯,原檔不動、不寫、不入庫
//   F5 改名後之檔不被同步、稽核當成筆記
// 執行:自套件根 node <mocha> test/unit-summarize-note-file.test.mjs(暫存 test/_tmp/summarize-note-file-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { memStore, genClockTZ, scanSource, archiveDocText } from './tools/captureForTest.mjs'
import { recLog, bagCtx } from './tools/stageKit.mjs'
import { makeMsg } from '../src/core/capturePackage.mjs'
import { resolveSummarizeSettings } from '../src/core/summarizeSettings.mjs'
import { resolveSummarizeVocab } from '../src/core/vocab/summarizeVocab.mjs'
import { createSummarizeDomain } from '../src/domain/noteDomain.mjs'
import { mwPersistNote, stageSummarize } from '../src/stages/noteStage.mjs'
import { auditSummarizeStandards } from '../src/standards/audit.mjs'
import { syncNotes } from '../src/ops/syncNotes.mjs'
import { stageSync } from '../src/stages/syncStage.mjs'
import { planNoteStockFix, applyNoteStockFix } from '../src/standards/stockFix.mjs'
import { mdText, readMd } from '../src/core/md/md.mjs'
import { syncFieldsOf, syncHashOf } from '../src/stores/noteSync.mjs'
import { NOTE_FILE_CHANGED, readNoteFile, replaceNoteFile } from '../src/stores/noteFile.mjs'

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TMP = path.join(PKG, `test/_tmp/summarize-note-file-${process.pid}`).replace(/\\/g, '/')
const clock = genClockTZ('Asia/Taipei')
const NOW = '2026-12-26T08:00:05+08:00'
const USER = '---\ntitle: 使用者自寫\n---\r\n\n段落一\r\n段落二(CRLF 與尾端空白)  \n'
let seq = 0

const dirOf = () => {
    const d = `${TMP}/d${++seq}`
    fs.mkdirSync(d, { recursive: true })
    return d
}

/** 本磁碟是否不分大小寫 */
const foldCase = () => {
    const d = dirOf()
    fs.writeFileSync(`${d}/a.md`, 'x')
    return fs.existsSync(`${d}/A.md`)
}

/** 以 mwPersistNote 落地一篇;回 { error, stats, lines } */
async function persist(o) {
    const log = recLog()
    const msg = makeMsg('doc', { doc: { id: 'd1', title: 'T' }, _note: { slug: o.id || 'n1', nowIso: NOW, record: { id: o.id || 'n1', docId: 'd1', file: o.file }, md: { file: o.file, front: { title: '甲' }, body: '新摘要' } } })
    let error = null
    await mwPersistNote().handle(msg, { deps: { stores: { notes: o.notes } }, log }, async () => {}).catch((e) => {
        error = e
    })
    return { error, stats: msg.stats, lines: log.lines.filter((l) => /^WARN/.test(l)) }
}

describe('unit-summarize-note-file', function() {

    before(() => fs.mkdirSync(TMP, { recursive: true }))
    after(() => fs.rmSync(TMP, { recursive: true, force: true }))

    describe('讀取後之等待期間 md 被改動', () => {

        const VOCAB = resolveSummarizeVocab({ evidenceLevels: ['高', '中', '低'], claimTypes: ['實證研究'] })
        const noteText = (title, point = '- 要點') => mdText({ slug: 'n1', title, concepts: ['動量'], claim_type: '實證研究', evidence_level: '中' }, `# ${title}\n\n## 一句話重點\n\n重點\n\n## 核心知識\n\n${point}`)
        /** 一篇筆記;記錄之雜湊取自 text0,檔案為 text */
        const envOf = (text0, text) => {
            const dir = dirOf()
            const file = `${dir}/notes/n1.md`
            fs.mkdirSync(`${dir}/notes`)
            fs.writeFileSync(file, text0)
            const f = syncFieldsOf(readMd(file))
            const notes = memStore([{ id: 'n1', ...f, claimType: '實證研究', evidenceLevel: '中', caveats: [], docId: 'd1', file, syncHash: syncHashOf(f) }])
            fs.writeFileSync(file, text)
            return { dir, file, notes }
        }
        /** 於被測物之等待期間執行 fn 一次之集合方法 */
        const once = (value, fn) => {
            let done = false
            return async () => {
                if (!done) fn()
                done = true
                return value
            }
        }

        it('同步:不寫回、記錄不動、計 mdChanged 與樣本、WARN;下一次不看修改時刻必讀,以改動後之內容同步', async () => {
            // F1
            const e = envOf(noteText('甲'), noteText('动量'))
            const user = noteText('动能') // 使用者於等待期間另存之內容(長度相同、修改時刻早於水位)
            const cores = {
                select: once([], () => {
                    fs.writeFileSync(e.file, user)
                    fs.utimesSync(e.file, new Date(0), new Date(0))
                })
            }
            const deps = { stores: { notes: e.notes, cores }, dirs: { state: `${e.dir}/state` }, clock, vocab: VOCAB }
            const before = await e.notes.get('n1')
            const log = recLog()
            const rep = await stageSync().run(bagCtx({ ...deps, settings: resolveSummarizeSettings({}) }, log))
            assert.deepEqual([rep.detail.mdChanged, rep.detail.changed, rep.detail.stdFixed], [1, 0, 0])
            assert.equal(log.lines.filter((l) => /^WARN .*篇筆記之 md 於讀取後被改動.*n1/.test(l)).length, 1, log.lines.join('\n'))
            assert.equal(fs.readFileSync(e.file, 'utf8'), user)
            assert.deepEqual(await e.notes.get('n1'), before)
            const r2 = await syncNotes(deps)
            assert.deepEqual([r2.changedIds, r2.stdFixed, 'mdChanged' in r2, (await e.notes.get('n1')).title, readMd(e.file).front.title], [['n1'], 1, false, '動能', '動能'])
            fs.utimesSync(e.file, new Date(0), new Date(0))
            assert.equal((await syncNotes(deps)).read, 0, '完成後回到只讀水位以後改過者')
        })

        it('存量套用:不寫回、不記帳、列 errors;以同一計畫重跑即依改動後之內容處置', async () => {
            // F1
            const old = noteText('动量', '- 年化 99.9%')
            const e = envOf(old, old)
            const docTexts = memStore()
            await archiveDocText(docTexts, { id: 'd1', title: 'T', text: '年化 8.2%', status: 'noted' }, NOW)
            const docs = memStore([])
            const deps = { stores: { notes: e.notes, docs, docTexts }, dirs: { state: `${e.dir}/state` }, clock, vocab: VOCAB }
            const plan = await planNoteStockFix(deps, { stds: ['SS3', 'SS4'] })
            assert.deepEqual(plan.items.map((x) => x.stds.slice().sort()), [['SS3']], JSON.stringify(plan.items))
            plan.items[0].stds = ['SS3', 'SS4'] // 使套用時讀原文(等待)
            const user = noteText('动量', '- 年化 8.2%')
            const real = docTexts.get
            docTexts.get = async (...a) => {
                docTexts.get = real
                fs.writeFileSync(e.file, user)
                return real(...a)
            }
            const before = await e.notes.get('n1')
            const a = await applyNoteStockFix(deps, plan, { at: NOW })
            assert.deepEqual([a.applied, a.errors, a.ledger], [[], [{ id: 'n1', object: 'note', error: NOTE_FILE_CHANGED }], []])
            assert.equal(fs.readFileSync(e.file, 'utf8'), user)
            assert.deepEqual(await e.notes.get('n1'), before)
            assert.equal(fs.existsSync(`${e.dir}/state`) && fs.readdirSync(`${e.dir}/state`).length > 0, false, '不留帳與標記檔')
            const b = await applyNoteStockFix(deps, plan, { at: NOW })
            assert.deepEqual([b.applied.map((x) => x.id), b.errors, readMd(e.file).front.title, readMd(e.file).body.includes('- 年化 8.2%')], [['n1'], [], '動量', true])
        })
    })

    describe('改寫既有之 md(replaceNoteFile)', () => {

        it('全文與本次讀到者相同才寫;長度與修改時刻皆相同而內容不同者亦不寫;檔案已不存在者不重建', () => {
            // F1
            const file = `${dirOf()}/n.md`
            fs.writeFileSync(file, '---\ntitle: 甲\n---\n\n一二三')
            const { raw, md } = readNoteFile(file)
            assert.deepEqual([md.front, md.body.trim()], [{ title: '甲' }, '一二三'])
            const st = fs.statSync(file)
            fs.writeFileSync(file, raw.replace('一二三', '一二四'))
            fs.utimesSync(file, st.atime, st.mtime)
            assert.equal(fs.statSync(file).size, st.size, '前提:長度相同')
            let booked = 0
            assert.equal(replaceNoteFile(file, raw, '新', () => booked++), false)
            assert.deepEqual([fs.readFileSync(file, 'utf8').endsWith('一二四'), booked], [true, 0], '不寫亦不記帳')
            assert.equal(replaceNoteFile(file, readNoteFile(file).raw, '新', () => booked++), true)
            assert.deepEqual([fs.readFileSync(file, 'utf8'), booked], ['新', 1])
            fs.rmSync(file)
            assert.deepEqual([replaceNoteFile(file, '新', '又新'), fs.existsSync(file)], [false, false])
        })

        it('記帳失敗者不寫 md;讀不到與不存在分開回報', () => {
            // F1;readNoteFile 之 error
            const d = dirOf()
            fs.writeFileSync(`${d}/n.md`, '舊')
            assert.throws(() => replaceNoteFile(`${d}/n.md`, '舊', '新', () => {
                throw new Error('帳寫不進')
            }), /帳寫不進/)
            assert.equal(fs.readFileSync(`${d}/n.md`, 'utf8'), '舊')
            assert.deepEqual(readNoteFile(`${d}/none.md`), { raw: null, md: null, error: null })
            const bad = readNoteFile(d) // 目錄:存在而讀不成檔案
            assert.deepEqual([bad.raw, bad.md, bad.error instanceof Error], [null, null, true])
            assert.throws(() => replaceNoteFile(d, '', '新'), bad.error.constructor)
        })

        it('比對與寫入之間沒有等待:replaceNoteFile 為同步函數;src 內改寫筆記 md 者皆經 stores/noteFile(直接寫檔之站點逐一列明)', () => {
            // F1;掃描 writeMd／writeFileAtomic／node:fs 寫入之呼叫站點
            assert.equal(replaceNoteFile.constructor.name, 'Function')
            const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.mjs') ? [`${d}/${e.name}`] : []))
            const sites = {}
            for (const f of walk(`${PKG}/src`.replace(/\\/g, '/'))) {
                const n = (scanSource(fs.readFileSync(f, 'utf8')).code.match(/(?<!function )\b(?:writeMd|writeFileAtomic|writeFileSync|appendFileSync|renameSync|unlinkSync|rmSync)\(/g) || []).map((x) => x.slice(0, -1)).sort()
                if (n.length) sites[f.split('/src/')[1]] = n
            }
            assert.deepEqual(sites, {
                'core/md/md.mjs': ['writeFileAtomic'], // writeMd 本體(建立新檔)
                'ops/syncNotes.mjs': ['unlinkSync', 'writeFileAtomic', 'writeFileAtomic'], // 待續檔、水位檔
                'stores/noteFile.mjs': ['renameSync', 'writeFileAtomic', 'writeMd'],
                'stores/taxonomy.mjs': ['writeFileAtomic'], // 分類法狀態檔
            })
        })
    })

    describe('摘要落地時同名之檔(mwPersistNote)', () => {

        it('沒有記錄指向之同名檔:改名保留(逐位元)後寫新檔;WARN 指出兩個檔名、計數 mdOrphaned;不存在同名檔者無此計數與日誌', async () => {
            // F2
            const d = dirOf()
            const file = `${d}/n1.md`
            fs.writeFileSync(file, USER)
            const notes = memStore([{ id: 'other', docId: 'dx', file: `${d}/other.md` }])
            const r = await persist({ notes, file })
            assert.equal(r.error, null)
            assert.deepEqual(fs.readdirSync(d).sort(), ['n1.md', 'n1.md.orphan-20261226T080005'])
            assert.equal(fs.readFileSync(`${d}/n1.md.orphan-20261226T080005`, 'utf8'), USER, '內容逐位元保留')
            assert.match(fs.readFileSync(file, 'utf8'), /新摘要/)
            assert.deepEqual(r.stats, { mdOrphaned: 1, notes: 1 })
            assert.equal(r.lines.length, 1)
            assert.match(r.lines[0], /n1\.md.*沒有筆記記錄指向.*n1\.md\.orphan-20261226T080005/)
            assert.equal((await notes.get('n1')).docId, 'd1')
            const d2 = dirOf()
            const r2 = await persist({ notes: memStore([]), file: `${d2}/n1.md` })
            assert.deepEqual([r2.error, r2.stats, r2.lines, fs.readdirSync(d2)], [null, { notes: 1 }, [], ['n1.md']])
        })

        it('入庫失敗後使用者改過該檔,重跑不覆寫其內容', async () => {
            // F2:前次寫了 md 而記錄沒有入庫者,該檔即為沒有記錄指向之檔
            const d = dirOf()
            const file = `${d}/n1.md`
            const store = memStore([])
            let fail = true
            const notes = {
                ...store,
                get: (id) => store.get(id),
                select: (f) => store.select(f),
                insertNew: async (xs) => {
                    if (fail) throw new Error('插入記錄失敗')
                    return store.insertNew(xs)
                }
            }
            assert.match((await persist({ notes, file })).error.message, /插入記錄失敗/)
            fs.appendFileSync(file, '\n## 使用者新增\n\n這段須保留\n')
            const kept = fs.readFileSync(file, 'utf8')
            fail = false
            assert.equal((await persist({ notes, file })).error, null)
            assert.equal(fs.readFileSync(`${file}.orphan-20261226T080005`, 'utf8'), kept)
            assert.ok(!fs.readFileSync(file, 'utf8').includes('這段須保留'))
        })

        it('該檔有他篇筆記之記錄指向(不分大小寫之磁碟上含大小寫不同者)→ 拋錯並指出該篇;不改名、不寫、不入庫', async () => {
            // F3
            const names = ['n1.md', ...(foldCase() ? ['N1.md'] : [])]
            for (const name of names) {
                const d = dirOf()
                fs.writeFileSync(`${d}/${name}`, USER)
                const notes = memStore([{ id: 'owner', docId: 'dx', file: `${d}/${name}` }])
                const r = await persist({ notes, file: `${d}/n1.md` })
                assert.match(r.error?.message ?? '', /n1\.md.*屬於筆記 owner/i, name)
                assert.deepEqual([fs.readdirSync(d), fs.readFileSync(`${d}/${name}`, 'utf8'), await notes.get('n1') ?? null, r.stats], [[name], USER, null, {}], name)
            }
            // 記錄之路徑寫法不同(反斜線、含 ..)而為同一檔者亦是
            const d = dirOf()
            fs.writeFileSync(`${d}/n1.md`, USER)
            const alt = path.join(d, 'x', '..', 'n1.md')
            assert.match((await persist({ notes: memStore([{ id: 'owner', docId: 'dx', file: alt }]), file: `${d}/n1.md` })).error?.message ?? '', /屬於筆記 owner/)
            assert.equal(fs.readFileSync(`${d}/n1.md`, 'utf8'), USER)
        })

        it('改名失敗:目標已存在、檔案被占用 → 拋錯;原檔與既有之保留檔皆不動、不寫新檔、不入庫', async () => {
            // F4
            const d = dirOf()
            fs.writeFileSync(`${d}/n1.md`, USER)
            fs.writeFileSync(`${d}/n1.md.orphan-20261226T080005`, '先前保留者')
            const notes = memStore([])
            const r = await persist({ notes, file: `${d}/n1.md` })
            assert.equal(r.error?.message, '筆記檔 n1.md 已存在而沒有筆記記錄指向它，欲改名保留為 n1.md.orphan-20261226T080005 而該檔名亦已存在，不覆寫')
            assert.deepEqual([fs.readFileSync(`${d}/n1.md`, 'utf8'), fs.readFileSync(`${d}/n1.md.orphan-20261226T080005`, 'utf8'), (await notes.select()).length], [USER, '先前保留者', 0])
            const d2 = dirOf()
            fs.writeFileSync(`${d2}/n1.md`, USER)
            const real = fs.renameSync
            let r2
            try {
                fs.renameSync = (a, b) => {
                    if (String(b).includes('.orphan-')) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })
                    return real(a, b)
                }
                r2 = await persist({ notes, file: `${d2}/n1.md` })
            }
            finally {
                fs.renameSync = real
            }
            assert.match(r2.error?.message ?? '', /EBUSY/)
            assert.deepEqual([fs.readdirSync(d2), fs.readFileSync(`${d2}/n1.md`, 'utf8'), (await notes.select()).length], [['n1.md'], USER, 0])
        })

        it('同名之檔、保留檔之有無讀不到(被占用)→ 拋錯並指出是哪一檔;不當成沒有而寫,原檔不動、不入庫', async () => {
            // F4
            for (const name of ['n1.md', 'n1.md.orphan-20261226T080005']) {
                const d = dirOf()
                fs.writeFileSync(`${d}/n1.md`, USER)
                const notes = memStore([])
                const real = { lstatSync: fs.lstatSync, statSync: fs.statSync }
                let r
                try {
                    for (const k of Object.keys(real)) {
                        fs[k] = function(p, ...rest) {
                            if (path.basename(String(p)) === name) throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' })
                            return real[k].call(fs, p, ...rest)
                        }
                    }
                    r = await persist({ notes, file: `${d}/n1.md` })
                }
                finally {
                    Object.assign(fs, real)
                }
                assert.ok(String(r.error?.message).startsWith(`筆記檔 ${name} 讀不到（`), String(r.error?.message))
                assert.deepEqual([r.error.code, fs.readdirSync(d), fs.readFileSync(`${d}/n1.md`, 'utf8'), (await notes.select()).length], ['EBUSY', ['n1.md'], USER, 0], name)
            }
        })

        it('保留檔之檔名取磁碟上之原檔名(不分大小寫之磁碟上大小寫不同者亦然)', async () => {
            // F2
            const d = dirOf()
            const name = foldCase() ? 'N1.md' : 'n1.md'
            fs.writeFileSync(`${d}/${name}`, USER)
            const r = await persist({ notes: memStore([]), file: `${d}/n1.md` })
            assert.equal(r.error, null)
            assert.deepEqual(fs.readdirSync(d).filter((x) => x.includes('.orphan-')), [`${name}.orphan-20261226T080005`])
        })

        it('同名之項為指向不存在處之連結者(取不到真實路徑):照樣改名保留,新檔不寫到連結所指之處', async () => {
            // F2
            const d = dirOf()
            const gone = `${d}/不存在之處`
            fs.symlinkSync(gone, `${d}/n1.md`, 'junction')
            const r = await persist({ notes: memStore([]), file: `${d}/n1.md` })
            assert.equal(r.error, null)
            assert.deepEqual([fs.readdirSync(d).sort(), fs.lstatSync(`${d}/n1.md.orphan-20261226T080005`).isSymbolicLink(), fs.lstatSync(`${d}/n1.md`).isFile(), fs.existsSync(gone)],
                [['n1.md', 'n1.md.orphan-20261226T080005'], true, true, false])
        })
    })

    describe('摘要子階段', () => {

        const vocab = resolveSummarizeVocab({})
        const item = { index: 1, relevant: true, title: '星系旋轉曲線', summary: '外圍恆星的轉速趨於定值', key_points: ['外圍轉速趨於定值', '可見質量不足以解釋'], concepts: ['星系', '暗物質'], category: '其他', claim_type: '實證研究', evidence_level: '中', caveats: ['樣本有限'] }
        const settings = resolveSummarizeSettings({ summarize: { triage: { enabled: false } } })
        const run = async (dir, docs, notes) => {
            const log = recLog()
            const stage = stageSummarize({ domain: createSummarizeDomain({ vocab }), docsPerBatch: 1, parallel: 1, rounds: 1, callAI: async () => ({ ok: true, data: [item] }) })
            const r = await stage.run(bagCtx({ stores: { docs, notes, frontier: memStore([]) }, dirs: { notes: dir, state: `${dir}/state` }, clock, settings }, log))
            return { detail: r.detail, lines: log.lines.filter((l) => /^WARN/.test(l)) }
        }
        const rawDoc = () => ({ id: 'a', status: 'raw', title: '星系旋轉曲線', url: 'u', sourceName: '來源', text: '外圍恆星的轉速趨於定值，可見質量不足以解釋。', collectedAt: '2026-06-01' })

        it('同名而無主之檔:報告之 mdOrphaned 與 WARN 列明;改名後之檔不被同步、稽核當成筆記', async () => {
            // F2、F5
            const dir = dirOf()
            const first = await run(dir, memStore([rawDoc()]), memStore([]))
            assert.ok(!('mdOrphaned' in first.detail), '沒有同名檔者不附此鍵')
            const [name] = fs.readdirSync(dir).filter((x) => x.endsWith('.md'))
            fs.writeFileSync(`${dir}/${name}`, USER)
            const docs = memStore([rawDoc()])
            const notes = memStore([])
            const r = await run(dir, docs, notes)
            assert.deepEqual([r.detail.notes, r.detail.mdOrphaned, r.lines.length, (await docs.get('a')).status], [1, 1, 1, 'noted'])
            const files = fs.readdirSync(dir).filter((x) => x.startsWith(name))
            assert.equal(files.length, 2)
            const orphan = files.find((x) => x !== name)
            assert.match(orphan.slice(name.length), /^\.orphan-\d{8}T\d{6}$/)
            assert.equal(fs.readFileSync(`${dir}/${orphan}`, 'utf8'), USER)
            const read = []
            const real = fs.readFileSync
            let sync
            let audit
            try {
                fs.readFileSync = (f, ...a) => {
                    read.push(String(f))
                    return real(f, ...a)
                }
                sync = await syncNotes({ stores: { notes }, dirs: { state: `${dir}/state` }, clock, vocab }, { all: true })
                audit = await auditSummarizeStandards({ stores: { notes, docs }, vocab })
            }
            finally {
                fs.readFileSync = real
            }
            assert.deepEqual([sync.scanned, sync.read, audit.counts.notes, read.some((f) => f.includes('.orphan-')), read.some((f) => f.endsWith(name))], [1, 1, 1, false, true])
        })

        it('改名失敗者:該篇逐項鏈異常(WARN)、文件留待下輪,既有之檔不動', async () => {
            // F4
            const dir = dirOf()
            await run(dir, memStore([rawDoc()]), memStore([]))
            const [name] = fs.readdirSync(dir).filter((x) => x.endsWith('.md'))
            fs.writeFileSync(`${dir}/${name}`, USER)
            const docs = memStore([rawDoc()])
            const notes = memStore([{ id: 'owner', docId: 'dx', file: `${dir}/${name}` }])
            const r = await run(dir, docs, notes)
            assert.deepEqual([r.detail.notes, r.detail.chainFailed, (await docs.get('a')).status, (await notes.select()).length], [0, 1, 'raw', 1])
            assert.ok(r.lines.some((l) => /逐項鏈異常.*屬於筆記 owner/.test(l)), r.lines.join('\n'))
            assert.equal(fs.readFileSync(`${dir}/${name}`, 'utf8'), USER)
        })
    })
})
