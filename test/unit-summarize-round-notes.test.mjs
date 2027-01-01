// unit-summarize-round-notes.test.mjs — 摘要段每輪讀一次筆記集合(stores/roundNotes):讀取次數、提示詞之概念詞彙表、既有筆記判定、同輪他處寫入之基準時點
//   應然取自 stores/roundNotes 檔頭與規則帳本 SUM-24:
//   ①一輪之中整個筆記集合只列出一次(既有概念、每批提示詞、每篇新筆記共用),其後依本段之寫入增補;筆記數不足以分辨列出次序時至多再讀一次
//   ②每批提示詞之概念詞彙表(含同數者之次序)與當下重讀整個集合所得者逐字相同——附加序(記憶體集合)與主鍵序(LMDB)皆然
//   ③本段之寫入含動作鏈經 ctx.deps.stores.notes 所作之新增、改寫、整筆取代、刪除;寫入結果無從得知或失敗者,下次需要時重讀
//   ④同一輪內他處之寫入(人工同步、匯入等)於下一輪才見於詞彙表與既有概念;既有筆記之判定仍讀現值(同 id 者、文件之 noteSlug 所指者)
//   ⑤宿主以自持之集合落地者,隨即重讀;⑥交給動作鏈之 deps、stores、notes 只有「讀到本輪之筆記」不同,其餘讀、寫、列舉、展開皆同原物件
// 執行:自套件根 node <mocha> test/unit-summarize-round-notes.test.mjs(暫存 test/_tmp/summarize-round-notes-<pid>,測完即刪;不連網、不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import W from 'w-data-pipeline/src/WDataPipeline.mjs'
import WOrm from 'w-orm-lmdb/src/WOrmLmdb.mjs'
import { memStore, genClockTZ } from './tools/captureForTest.mjs'
import { bagCtx } from './tools/stageKit.mjs'
import { tmpRoot, rawDoc, itemOf } from './tools/summarizeTestKit.mjs'
import { counted, keyStore } from './tools/roundNotesKit.mjs'
import { defineMw } from '../src/core/capturePackage.mjs'
import { resolveSummarizeSettings } from '../src/core/summarizeSettings.mjs'
import { conceptVocabulary } from '../src/core/vocab/conceptGroups.mjs'
import { createSummarizeDomain } from '../src/domain/noteDomain.mjs'
import { stageSummarize, mwSaveClues, mwSkipGate, mwRenderNote, mwGateNote, mwPersistNote, mwMarkDoc } from '../src/stages/noteStage.mjs'

const clock = genClockTZ('Asia/Taipei')
const SETTINGS = resolveSummarizeSettings({ summarize: { triage: { enabled: false } } })

// 標題與概念之用字:含擴充區之字(其 UTF-16 碼元序與 UTF-8 位元組序不同)、全形英數、英文
const CHARS = [...'丙甲乙戊丁庚己壬辛癸𠮷𡈽子丑寅卯辰巳午未申酉戌亥天地玄黃宇宙洪荒日月盈昃ＺＡ鿋豈']

/**
 * 依序號取互異之概念標籤(兩字一組;全部只出現一次者即同數,其次序由筆記之列出次序決定)
 *
 * @param {Integer} i 輸入序號(0 起)
 * @returns {String} 回傳標籤
 */
const labelOf = (i) => `${CHARS[i % CHARS.length]}${CHARS[Math.floor(i / CHARS.length) % CHARS.length]}法`

/**
 * 既有筆記之記錄(每篇兩個概念;id 之次序與序號無關)
 *
 * @param {Integer} n 輸入篇數
 * @returns {Array} 回傳記錄陣列
 */
const libraryOf = (n) => Array.from({ length: n }, (_, i) => ({ id: `${CHARS[(i * 7) % CHARS.length]}${(i * 37) % 101}-note`, docId: `old${i}`, title: `舊筆記${i}`, concepts: [labelOf(500 + 2 * i), labelOf(501 + 2 * i)] }))

/**
 * 待摘要之文件(標題之首字打散,使新筆記之 id 不依處理順序遞增)
 *
 * @param {Integer} n 輸入篇數
 * @returns {Array} 回傳文件陣列
 */
const docsOf = (n) => Array.from({ length: n }, (_, i) => rawDoc(`d${String(i).padStart(2, '0')}`, { title: `${CHARS[(i * 11 + 3) % CHARS.length]}測試文件`, collectedAt: `2026-09-01T00:00:${String(i).padStart(2, '0')}+08:00` }))

describe('unit-summarize-round-notes', function() {

    const TMP = tmpRoot('summarize-round-notes')
    const opened = []
    let seq = 0
    after(async () => {
        for (const c of opened) await c.close()
        fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    })

    /** 真 LMDB 之筆記集合(已寫入 rows) */
    const lmdbStore = async (rows = []) => {
        const col = W.openCollection({ WOrm, path: `${TMP}/db${++seq}/db`, db: 'knowledge', cl: 'notes' })
        opened.push(col)
        if (rows.length) await col.insertNew(rows)
        return col
    }

    /**
     * 跑一輪摘要段:AI 替身逐篇回兩個互異概念之合格項目;每次組提示詞時,另以原集合當下重讀之詞彙表組一份作對照
     *
     * @param {Object} o 輸入 { notes:原集合, docs:文件陣列, view?:交給階段之集合(未給＝notes), opt?:stageSummarize 之 opt, stores?:其他集合, conceptsOf?:(文件序號) => 概念, onPrompt?:每次組提示詞前之回呼, ctx?:ctx 之其餘成員, freeze?:deps 與 stores 凍結 }
     * @returns {Promise} 回傳 Promise,resolve 回傳 { report, docs:文件集合, got:實際提示詞陣列, want:對照提示詞陣列, vocabs:實際詞彙表陣列, deps:交給階段之依賴 }
     */
    const runStage = async (o) => {
        const inner = createSummarizeDomain({})
        const got = []
        const want = []
        const vocabs = []
        const domain = {
            ...inner,
            buildPrompt: async (batch, vocab, x) => {
                await o.onPrompt?.(got.length)
                want.push(await inner.buildPrompt(batch, o.frozen ? o.frozen : await conceptVocabulary(o.notes), x))
                const p = await inner.buildPrompt(batch, vocab, x)
                got.push(p)
                vocabs.push(vocab)
                return p
            },
        }
        const docs = memStore(o.docs)
        const order = new Map(o.docs.map((d, i) => [d.title, i]))
        const conceptsOf = o.conceptsOf || ((i) => [labelOf(2 * i), labelOf(2 * i + 1)])
        const callAI = async (p) => ({ ok: true, providerId: 'p1', data: [...p.matchAll(/^--- 第\d+篇 ---\n標題：(.*)$/gm)].map((m, i) => itemOf(i + 1, m[1], { concepts: conceptsOf(order.get(m[1])) })) })
        const dir = `${TMP}/run${++seq}`
        const deps = { stores: { docs, notes: o.view || o.notes, frontier: memStore(), holds: memStore(), ...(o.stores || {}) }, settings: SETTINGS, ai: null, clock, dirs: { notes: `${dir}/notes`, state: `${dir}/state` }, domains: { summarize: domain } }
        if (o.freeze) [deps.stores, deps].forEach(Object.freeze)
        const report = await stageSummarize({ callAI, docsPerBatch: 1, parallel: 1, rounds: o.docs.length, ...(o.opt || {}) }).run(bagCtx(deps, undefined, o.ctx))
        return { report, docs, got, want, vocabs, deps }
    }

    /** 逐份比對提示詞(不同者只報第幾份與首個相異處) */
    const samePrompts = (r, label = '') => {
        assert.equal(r.got.length, r.want.length)
        r.got.forEach((p, i) => {
            if (p === r.want[i]) return
            const at = [...p].findIndex((c, k) => c !== r.want[i][k])
            assert.fail(`${label} 第 ${i + 1} 份提示詞不同(第 ${at} 字起:${p.slice(at, at + 40)} ≠ ${r.want[i].slice(at, at + 40)})`)
        })
    }

    describe('讀取次數:一輪之中整個筆記集合只列出一次', function() {

        for (const [name, mk] of [['附加序之集合(記憶體)', async (rows) => memStore(rows)], ['主鍵序之集合(LMDB)', lmdbStore]]) {
            it(`${name}:既有 30 篇、新摘要 10 篇與 20 篇,皆只讀 30 列`, async () => {
                for (const n of [10, 20]) {
                    const notes = await mk(libraryOf(30))
                    const c = counted(notes)
                    const r = await runStage({ notes, view: c.notes, docs: docsOf(n) })
                    assert.equal(r.report.detail.notes, n)
                    assert.equal(r.got.length, n)
                    assert.deepEqual(c.reads, [{ find: undefined, rows: 30 }], `${n} 篇`)
                }
            })

            it(`${name}:筆記集合原為空,新摘要 10 篇與 20 篇——至多再讀一次以分辨列出次序`, async () => {
                for (const n of [10, 20]) {
                    const notes = await mk([])
                    const c = counted(notes)
                    const r = await runStage({ notes, view: c.notes, docs: docsOf(n) })
                    assert.equal(r.report.detail.notes, n)
                    assert.ok(c.reads.length <= 2 && c.total() <= n, `${n} 篇:${JSON.stringify(c.reads)}`)
                    assert.ok(c.reads.every((x) => x.find === undefined))
                }
            })
        }

        it('沒有待摘要之文件者不讀筆記集合', async () => {
            const c = counted(memStore(libraryOf(30)))
            await runStage({ notes: c.notes, docs: [], opt: { rounds: 2 } })
            assert.deepEqual(c.reads, [])
        })

        it('有待摘要之文件而本輪不開工者(扣保留時間後剩餘不足一次呼叫)不讀筆記集合', async () => {
            const c = counted(memStore(libraryOf(30)))
            const docs = docsOf(3)
            const r = await runStage({ notes: c.notes, docs, opt: { reserveMs: 60_000 }, ctx: { remainingMs: () => 60_001, expired: () => false } })
            assert.deepEqual([r.report.detail.deferred, r.got.length, (await r.docs.select({ status: 'raw' })).length], [true, 0, 3])
            assert.deepEqual(c.reads, [])
        })

        it('只有一篇待摘要者亦讀既有概念;核心集合之概念亦算既有(擠標籤各段皆既有而拆開)', async () => {
            const notes = memStore([{ id: 'old', docId: 'old', title: '舊筆記', concepts: [labelOf(0)] }])
            const c = counted(notes)
            const cores = memStore([{ id: 'c1', concept: labelOf(1) }])
            const r = await runStage({ notes, view: c.notes, docs: docsOf(1), stores: { cores }, conceptsOf: () => [`${labelOf(0)}、${labelOf(1)}`, labelOf(2)] })
            assert.equal(r.report.detail.notes, 1)
            assert.deepEqual((await notes.select()).find((n) => n.docId === 'd00').concepts, [labelOf(0), labelOf(1), labelOf(2)])
            assert.ok(c.reads.every((x) => x.find === undefined) && c.reads.length <= 2, JSON.stringify(c.reads))
        })

        it('明給既有概念判定(opt.knownConcept)者從其給,不取筆記集合之概念', async () => {
            for (const known of [true, false]) {
                // 判定與集合所有者相反:集合有該二概念而判為無,或集合沒有而判為有
                const notes = memStore(known ? [] : [{ id: 'old', docId: 'old', title: '舊筆記', concepts: [labelOf(0), labelOf(1)] }])
                await runStage({ notes, docs: docsOf(1), opt: { knownConcept: () => known }, conceptsOf: () => [`${labelOf(0)}、${labelOf(1)}`, labelOf(2)] })
                // 未拆之擠標籤不合標籤之格式,該篇不落地
                assert.equal((await notes.select()).find((n) => n.docId === 'd00')?.concepts.length, known ? 3 : undefined)
            }
        })

        it('開工前沒有待摘要者而於本輪中才到之文件:未讀既有概念,擠標籤不拆(不合標籤之格式而不落地)', async () => {
            const notes = memStore([{ id: 'old', docId: 'old', title: '舊筆記', concepts: [labelOf(0), labelOf(1)] }])
            const base = memStore(docsOf(1))
            let first = true
            const select = async (find) => {
                if (!first) return base.select(find)
                first = false
                return []
            }
            const r = await runStage({ notes, docs: docsOf(1), stores: { docs: { ...base, select } }, conceptsOf: () => [`${labelOf(0)}、${labelOf(1)}`, labelOf(2)] })
            assert.deepEqual([r.got.length, (await notes.select({ docId: 'd00' })).length, (await base.get('d00')).summarizeTries], [1, 0, 1])
        })

        it('同一批次輪內並行之各批共用同一次讀取', async () => {
            const notes = memStore(libraryOf(30))
            const c = counted(notes)
            const r = await runStage({ notes, view: c.notes, docs: docsOf(12), opt: { parallel: 4, rounds: 3 } })
            assert.equal(r.report.detail.notes, 12)
            assert.deepEqual(c.reads, [{ find: undefined, rows: 30 }])
            // 明給既有概念判定者,首次讀取落在並行組提示詞之時
            const c2 = counted(memStore(libraryOf(30)))
            await runStage({ notes: c2.notes, view: c2.notes, docs: docsOf(4), opt: { parallel: 4, rounds: 1, knownConcept: () => false }, frozen: [] })
            assert.deepEqual(c2.reads, [{ find: undefined, rows: 30 }])
        })
    })

    describe('提示詞:每批之概念詞彙表與當下重讀整個集合所得者逐字相同', function() {

        for (const [name, mk] of [['附加序(記憶體)', async (rows) => memStore(rows)], ['主鍵序(記憶體)', async (rows) => keyStore(rows)], ['主鍵序(LMDB)', lmdbStore]]) {
            for (const n0 of [0, 1, 3, 9, 10, 40]) {
                it(`${name},既有 ${n0} 篇:20 批之提示詞逐字相同`, async () => {
                    const r = await runStage({ notes: await mk(libraryOf(n0)), docs: docsOf(20) })
                    assert.equal(r.report.detail.notes, 20)
                    assert.equal(r.got.length, 20)
                    samePrompts(r, `${name}／${n0}`)
                    assert.ok(r.vocabs.at(-1).length >= 38)
                })
            }
        }

        it('附加序之集合,既有筆記之 id 恰為遞增(少於 10 篇):首次出現不在末位之新筆記時重讀一次而定其次序', async () => {
            const rows = libraryOf(5).map((x, i) => ({ ...x, id: `a${i}-note` }))
            for (const mk of [memStore, keyStore]) {
                const r = await runStage({ notes: mk(rows), docs: docsOf(12).map((d, i) => ({ ...d, title: `${i % 2 ? 'Zeta' : 'Aeta'} ${CHARS[i]}測試文件` })) })
                assert.equal(r.report.detail.notes, 12)
                samePrompts(r)
            }
        })

        it('同一概念有多種寫法而次數相同者,顯示之寫法同當下重讀所得', async () => {
            const conceptsOf = (i) => [['Alpha 分析', 'ALPHA 分析', 'alpha 分析'][i % 3], labelOf(i % 4)]
            for (const mk of [memStore, keyStore]) {
                const r = await runStage({ notes: mk(libraryOf(11)), docs: docsOf(12), conceptsOf })
                assert.equal(r.report.detail.notes, 12)
                samePrompts(r)
                assert.match(r.vocabs.at(-1).join(), /alpha 分析/i)
            }
        })

        it('並行之批次(每輪 3 批、每批 2 篇):各批提示詞逐字相同', async () => {
            for (const mk of [memStore, keyStore]) {
                const r = await runStage({ notes: mk(libraryOf(15)), docs: docsOf(18), opt: { parallel: 3, docsPerBatch: 2, rounds: 3 } })
                assert.equal(r.report.detail.notes, 18)
                assert.equal(r.got.length, 9)
                samePrompts(r)
            }
        })

        it('動作鏈經 ctx.deps.stores.notes 之寫入(新增、改寫、整筆取代、刪除)→ 其後各批之詞彙表反映之;其他方法(count、get)照原集合', async () => {
            for (const mk of [memStore, keyStore]) {
                const rows = libraryOf(20)
                const notes = mk(rows)
                let i = 0
                const seen = []
                const tap = defineMw({
                    name: 'hostWrites',
                    handle: async (msg, ctx, next) => {
                        const s = ctx.deps.stores.notes
                        const k = i++
                        if (k === 0) await s.patch(rows[3].id, { concepts: ['改寫之概念甲', '改寫之概念乙'] })
                        if (k === 1) await s.replace({ ...rows[4], concepts: ['取代之概念'] })
                        if (k === 2) await s.del(rows[5].id)
                        if (k === 3) await s.insertNew([{ id: '乙宿主筆記', concepts: ['宿主之概念'] }, { id: 'A 宿主筆記', concepts: ['宿主之概念', '宿主另一概念'] }])
                        if (k === 4) await s.replace({ id: '丑新筆記', concepts: ['整筆寫入之概念'] })
                        if (k === 5) await s.patch('沒有這筆', { concepts: ['不存在者'] })
                        seen.push([await s.count(), (await s.get(rows[3].id)).concepts.length])
                        return next(msg)
                    },
                })
                const c = counted(notes)
                const r = await runStage({ notes, view: c.notes, docs: docsOf(8), opt: { tap: { persistNote: { before: [tap] } } } })
                samePrompts(r)
                assert.ok(r.vocabs.at(-1).length > 0)
                assert.equal(c.reads.length, 3, '以 replace 新建、改寫不存在之 id 者無從得知其位置與集合之處置,各重讀一次;其餘寫入皆不重讀')
                assert.deepEqual(seen[0], [20, 2])
                assert.equal(seen[3][0], 20 - 1 + 3 + 2, '刪 1、本段新增 3、宿主新增 2')
            }
        })

        it('寫入結果無從得知(insertNew 之回傳沒有 added)或寫入失敗 → 下次需要時重讀,提示詞仍逐字相同', async () => {
            const notes = memStore(libraryOf(12))
            const bare = { ...notes, insertNew: async (xs) => ({ addCount: (await notes.insertNew(xs)).addCount }) }
            const c = counted(bare)
            const r = await runStage({ notes, view: c.notes, docs: docsOf(4) })
            assert.equal(r.report.detail.notes, 4)
            samePrompts(r)
            assert.ok(c.reads.length > 1)

            // 寫入已落地而回報失敗:逐項鏈異常、文件留待重做;其後各批之詞彙表仍含該筆
            const half = memStore(libraryOf(12))
            let k = 0
            const flaky = {
                ...half,
                insertNew: async (xs) => {
                    const x = await half.insertNew(xs)
                    if (k++ === 1) throw new Error('寫入中斷')
                    return x
                },
            }
            const r2 = await runStage({ notes: half, view: flaky, docs: docsOf(4), opt: { parallel: 2, rounds: 2 } })
            samePrompts(r2)
            assert.deepEqual([r2.got.length, r2.report.detail.notes, (await half.select()).length], [4, 3, 16])
        })

        it('筆記集合之方法依賴其 this(類別實例、私有欄位)者照常可用', async () => {
            class Notes {
                #s = memStore(libraryOf(12))
                select(f) {
                    return this.#s.select(f)
                }

                get(id) {
                    return this.#s.get(id)
                }

                insertNew(xs) {
                    return this.#s.insertNew(xs)
                }
            }
            const r = await runStage({ notes: new Notes(), docs: docsOf(3) })
            assert.equal(r.report.detail.notes, 3)
            samePrompts(r)
        })
    })

    describe('既有筆記之判定與同輪他處之寫入', function() {

        it('文件已有筆記(標題不同,以 docId 對上)→ 不另建,只回鏈;取現值', async () => {
            const notes = memStore([...libraryOf(12), { id: '既有筆記', docId: 'd01', concepts: ['原概念'] }])
            const c = counted(notes)
            const r = await runStage({ notes, view: c.notes, docs: docsOf(3) })
            assert.deepEqual([r.report.detail.notes, r.report.detail.notesExisting], [2, 1])
            assert.equal((await r.docs.get('d01')).noteSlug, '既有筆記')
            assert.equal(c.reads.length, 1)
        })

        it('本輪列表之後他處為該文件建立筆記(文件之 noteSlug 已指向它)→ 不另建;noteSlug 所指不存在或屬他文件者照建', async () => {
            const notes = memStore(libraryOf(12))
            const docs = docsOf(4)
            const docsStore = memStore(docs)
            const c = counted(notes)
            const r = await runStage({
                notes,
                view: c.notes,
                docs,
                onPrompt: async (k) => {
                    if (k !== 1) return
                    await notes.insertNew([{ id: '他處之筆記', docId: 'd01', concepts: ['他處之概念'] }])
                    await docsStore.patch('d01', { noteSlug: '他處之筆記' })
                    await docsStore.patch('d02', { noteSlug: '沒有這篇' })
                    await docsStore.patch('d03', { noteSlug: '他處之筆記' })
                },
                stores: { docs: docsStore },
            })
            assert.deepEqual([r.report.detail.notes, r.report.detail.notesExisting], [3, 1])
            assert.deepEqual(await Promise.all(['d01', 'd02', 'd03'].map(async (id) => (await notes.select({ docId: id })).length)), [1, 1, 1])
            assert.equal((await docsStore.get('d01')).noteSlug, '他處之筆記')
            assert.equal(c.reads.length, 1, '既有者沒有落地,不重讀')
        })

        it('列表所載之筆記已於其後被他處刪除、或改屬他文件 → 視為沒有既有筆記而照建', async () => {
            const notes = memStore([...libraryOf(12), { id: '舊甲', docId: 'd01', concepts: [] }, { id: '舊乙', docId: 'd02', concepts: [] }])
            const r = await runStage({
                notes,
                docs: docsOf(3),
                onPrompt: async (k) => {
                    if (k !== 0) return
                    await notes.del('舊甲')
                    await notes.patch('舊乙', { docId: '別篇' })
                },
                frozen: [],
            })
            assert.deepEqual([r.report.detail.notes, r.report.detail.notesExisting], [3, 0])
        })

        it('同一輪內他處新增之筆記:本輪其後各批之詞彙表不含其概念,下一輪才含', async () => {
            const notes = memStore(libraryOf(12))
            const other = { id: '他處之筆記', docId: 'zz', concepts: ['他處之概念'] }
            const r = await runStage({
                notes,
                docs: docsOf(3),
                onPrompt: async (k) => {
                    if (k === 1) await notes.insertNew([other])
                },
            })
            assert.ok(r.vocabs.every((v) => !v.includes('他處之概念')))
            const r2 = await runStage({ notes, docs: docsOf(6).slice(3) })
            assert.ok(r2.vocabs.every((v) => v.includes('他處之概念')))
        })
    })

    describe('宿主之動作鏈:自行落地、跨篇狀態、展開與就地包裝', function() {

        /** sink 以 own 所定之集合寫入;回 [輪次報告, 提示詞比對, 讀取紀錄] */
        const sinkInto = (pick) => async ({ record, ctx }) => {
            await pick(ctx).insertNew([record])
            return { id: record.id }
        }

        it('sink 以自持之集合寫入 → 其後各批之詞彙表含之;經 ctx.deps.stores.notes 寫入者不重讀', async () => {
            for (const own of [true, false]) {
                const notes = memStore(libraryOf(12))
                const c = counted(notes)
                const r = await runStage({ notes, view: c.notes, docs: docsOf(4), opt: { sink: sinkInto((ctx) => (own ? notes : ctx.deps.stores.notes)) } })
                assert.equal(r.report.detail.notes, 4)
                samePrompts(r)
                assert.equal(c.reads.length, own ? 4 : 1, '自持者每次落地後於下次需要時重讀(末次落地後不再需要)')
            }
        })

        it('落地前被標準擋下之篇沒有落地,不重讀', async () => {
            const notes = memStore(libraryOf(12))
            const c = counted(notes)
            const gate = defineMw({
                name: 'gateNote',
                handle: async (msg, ctx, next) => {
                    if (msg.data.doc.id !== 'd00') return next(msg)
                    msg.data._stdReject = ['SS1 替身之不納入']
                    return msg
                },
            })
            const r = await runStage({ notes, view: c.notes, docs: docsOf(3), opt: { tap: { gateNote: { replace: gate } } } })
            assert.deepEqual([r.report.detail.notes, (await r.docs.get('d00')).stdFeedback], [2, 'SS1 替身之不納入'])
            assert.equal(c.reads.length, 1)
        })

        it('自持集合之 sink 已寫入而文件終態寫入失敗、同輪重取而標題已異 → 認得該筆記,不重複建立;自組鏈者亦同', async () => {
            for (const viaChain of [false, true]) {
                const notes = memStore(libraryOf(12))
                const base = memStore(docsOf(3))
                let failed = false
                const patch = async (id, o) => {
                    if (id === 'd00' && o.status === 'noted' && !failed) {
                        failed = true
                        throw new Error('終態寫入中斷')
                    }
                    return base.patch(id, o)
                }
                let n = 0
                const callAI = async (p) => ({ ok: true, providerId: 'p1', data: [...p.matchAll(/^--- 第\d+篇 ---\n標題：(.*)$/gm)].map((m, i) => itemOf(i + 1, `${m[1]}之標題${++n}`, { concepts: [labelOf(2 * n), labelOf(2 * n + 1)] })) })
                const sink = sinkInto(() => notes)
                const chain = [mwSaveClues(), mwSkipGate(), mwRenderNote(), mwGateNote(), mwPersistNote({ sink }), mwMarkDoc()]
                const r = await runStage({ notes, docs: docsOf(3), stores: { docs: { ...base, patch } }, opt: { callAI, parallel: 3, rounds: 3, ...(viaChain ? { chain } : { sink }) }, frozen: [] })
                assert.ok(failed)
                assert.deepEqual([r.report.detail.notes, r.report.detail.notesExisting, (await notes.select({ docId: 'd00' })).length], [2, 1, 1], viaChain ? '自組鏈' : 'sink')
            }
        })

        it('宿主寫在 ctx.deps、ctx.deps.stores 之狀態跨篇並於段後保留;各篇取得同一物件', async () => {
            const notes = memStore(libraryOf(12))
            const seen = []
            const tap = defineMw({
                name: 'hostState',
                handle: async (msg, ctx, next) => {
                    ctx.deps.次數 = (ctx.deps.次數 || 0) + 1
                    ctx.deps.stores.索引 ??= new Map()
                    ctx.deps.stores.索引.set(msg.data.doc.id, ctx.deps.次數)
                    seen.push([ctx.deps, ctx.deps.stores, ctx.deps.stores.notes])
                    return next(msg)
                },
            })
            const r = await runStage({ notes, docs: docsOf(3), opt: { tap: { persistNote: { before: [tap] } } } })
            assert.deepEqual([r.deps.次數, [...r.deps.stores.索引]], [3, [['d00', 1], ['d01', 2], ['d02', 3]]])
            for (const i of [0, 1, 2]) assert.ok(seen.every((x) => x[i] === seen[0][i]), `第 ${i} 項為同一物件`)
            assert.ok(r.deps.stores.notes === notes, '原物件之成員未被換掉')
            samePrompts(r)
        })

        it('動作鏈以展開包裝筆記集合、就地換掉其方法、或換掉 stores.notes → 照常生效;段後沿用而不含本輪之列表', async () => {
            // 展開
            const log = []
            const spread = defineMw({
                name: 'spread',
                handle: async (msg, ctx, next) => {
                    const s = ctx.deps.stores.notes
                    const mine = { ...s, insertNew: async (xs) => log.push(xs.length) && s.insertNew(xs) }
                    assert.deepEqual(Object.keys(mine).sort(), Object.keys(notes).sort())
                    await mine.insertNew([{ id: `附-${msg.data.doc.id}`, concepts: ['附筆之概念'] }])
                    assert.equal((await mine.get(`附-${msg.data.doc.id}`)).concepts[0], '附筆之概念')
                    return next(msg)
                },
            })
            const notes = memStore(libraryOf(12))
            const c = counted(notes)
            const r = await runStage({ notes, view: c.notes, docs: docsOf(3), opt: { tap: { persistNote: { before: [spread] } } } })
            samePrompts(r)
            assert.deepEqual([log, c.reads.length, r.vocabs.at(-1).includes('附筆之概念')], [[1, 1, 1], 1, true])

            // 就地換方法:換後者用於其後各篇,段後留在原集合
            const store = { ...memStore(libraryOf(12)) }
            let wrapped = 0
            const inPlace = defineMw({
                name: 'inPlace',
                handle: async (msg, ctx, next) => {
                    const s = ctx.deps.stores.notes
                    if (!wrapped) {
                        const was = s.insertNew
                        s.insertNew = async (xs) => {
                            wrapped++
                            return was(xs)
                        }
                    }
                    return next(msg)
                },
            })
            const c2 = counted(store)
            const r2 = await runStage({ notes: store, view: c2.notes, docs: docsOf(3), opt: { tap: { persistNote: { before: [inPlace] } } } })
            samePrompts(r2)
            assert.deepEqual([wrapped, r2.report.detail.notes, c2.reads.length], [3, 3, 1])
            const r3 = await runStage({ notes: store, view: c2.notes, docs: docsOf(6).slice(3) })
            samePrompts(r3)
            assert.deepEqual([wrapped, r3.report.detail.notes, c2.reads.length], [6, 3, 2])

            // 換掉 stores.notes:其後各篇寫入換後之集合,列表沒有該筆者重讀原集合
            const other = memStore()
            const swap = defineMw({
                name: 'swap',
                handle: async (msg, ctx, next) => {
                    ctx.deps.stores.notes = other
                    return next(msg)
                },
            })
            const notes4 = memStore(libraryOf(12))
            const r4 = await runStage({ notes: notes4, docs: docsOf(3), opt: { tap: { persistNote: { before: [swap] } } } })
            samePrompts(r4)
            assert.deepEqual([(await other.select()).length, (await notes4.select()).length, r4.deps.stores.notes === other], [3, 12, true])
        })

        it('段結束後動作鏈所留之集合:以 docId 查者同原集合(不經本輪之列表與文件之 noteSlug)', async () => {
            const notes = memStore(libraryOf(12))
            const c = counted(notes)
            let kept
            const keep = defineMw({
                name: 'keep',
                handle: async (msg, ctx, next) => {
                    kept = ctx.deps.stores.notes
                    return next(msg)
                },
            })
            await runStage({ notes, view: c.notes, docs: docsOf(2), opt: { tap: { persistNote: { before: [keep] } } } })
            await notes.insertNew([{ id: '段後', docId: '段後之文件' }])
            c.reads.length = 0
            assert.deepEqual((await kept.select({ docId: '段後之文件' })).map((x) => x.id), ['段後'])
            assert.deepEqual(c.reads.map((x) => x.find), [{ docId: '段後之文件' }])
        })

        it('已凍結之 deps、stores、notes 照常可用', async () => {
            const notes = Object.freeze(memStore(libraryOf(12)))
            const r = await runStage({ notes, docs: docsOf(3), freeze: true })
            assert.equal(r.report.detail.notes, 3)
            samePrompts(r)
        })
    })
})
