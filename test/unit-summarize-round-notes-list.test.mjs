// unit-summarize-round-notes-list.test.mjs — stores/roundNotes 直接呼叫:列表、增補、列出次序、轉交與檢視
//   應然取自 stores/roundNotes 檔頭與規則帳本 SUM-24;經摘要段之接線、提示詞與讀取次數見 unit-summarize-round-notes
// 執行:自套件根 node <mocha> test/unit-summarize-round-notes-list.test.mjs(不寫檔;不連網、不呼叫 AI)

import assert from 'node:assert/strict'
import { memStore } from './tools/captureForTest.mjs'
import { counted, keyStore } from './tools/roundNotesKit.mjs'
import { knownConceptOf } from '../src/stores/knownConcepts.mjs'
import { roundNotesOf, viewOf } from '../src/stores/roundNotes.mjs'

describe('unit-summarize-round-notes-list', function() {

    const idsOf = (rows) => rows.map((r) => r?.id)
    /** id 遞增(k00、k02、…)之記錄 */
    const ascending = (n) => Array.from({ length: n }, (_, i) => ({ id: `k${String(i * 2).padStart(2, '0')}`, docId: `d${i}`, title: `題${i}`, concepts: [`概念${i}`] }))
    const noteOf = (id, docId = `doc-${id}`) => ({ id, docId, title: id, concepts: [id] })

    it('列表之各筆只留 id、docId、concepts;每次取得者為新陣列,改動它不影響列表;非物件之列照列', async () => {
        const round = roundNotesOf({ notes: { select: async () => [{ ...noteOf('a'), summary: '本文' }, null, { id: 'z' }] } })
        const got = await round.list.select()
        assert.deepEqual(got, [{ id: 'a', docId: 'doc-a', concepts: ['a'] }, null, { id: 'z', docId: undefined, concepts: undefined }])
        got.length = 0
        assert.equal((await round.list.select()).length, 3)
    })

    it('筆記集合缺 select 者:不包裝,列表亦不可讀(由使用處依其訊息拋出)', async () => {
        const notes = { get: async () => null }
        const round = roundNotesOf({ notes })
        assert.deepEqual(Object.keys(round.list), [])
        assert.ok(round.notes === notes, '原集合')
        await assert.rejects(async () => knownConceptOf({ notes: round.list }), /^Error: knownConceptOf 需要 stores\.notes/)
        for (const stores of [undefined, null, {}]) {
            const r = roundNotesOf(stores)
            assert.deepEqual([r.list, r.notes], [{}, undefined])
            await r.landed('d1')
            r.end()
        }
    })

    it('依主鍵列出之集合:新筆記插入起、中、末各處,次序皆同重讀所得;10 篇即可分辨次序而不再讀,9 篇者重讀一次', async () => {
        for (const [n, reads] of [[9, 2], [10, 1], [12, 1]]) {
            const store = counted(keyStore(ascending(n)))
            const round = roundNotesOf({ notes: store.notes })
            await round.list.select()
            for (const id of ['k03', 'a', 'k01', 'k17', 'k15', 'k05', 'zz', '鿋', '𠮷', 'k02x', 'k00x', 'k16x']) {
                await round.notes.insertNew([noteOf(id)])
                assert.deepEqual(idsOf(await round.list.select()), idsOf(await keyStore(await store.notes.select()).select()), `${n} 篇,插入 ${id}`)
                store.reads.pop()
            }
            assert.equal(store.reads.length, reads, `${n} 篇`)
        }
    })

    it('依寫入先後列出之集合:新筆記皆在末位,不再讀;id 有重複者亦屬此類', async () => {
        const rows = ascending(12)
        const shuffled = [rows[1], rows[0], ...rows.slice(2)]
        const repeated = [...rows.slice(0, 5), rows[4], ...rows.slice(5)]
        for (const first of [shuffled, repeated]) {
            let reads = 0
            const all = [...first]
            const round = roundNotesOf({
                notes: {
                    select: async () => {
                        reads++
                        return all
                    },
                    insertNew: async (xs) => {
                        all.push(...xs)
                        return { added: xs }
                    },
                },
            })
            await round.list.select()
            for (const id of ['k05', 'a', 'zz', 'k01']) await round.notes.insertNew([noteOf(id)])
            assert.deepEqual([idsOf(await round.list.select()), reads], [idsOf(all), 1])
        }
    })

    it('列出次序於分辨不出之當下即重讀而定(其後再刪除筆記亦不誤判);該次重讀失敗者不定,下次分辨不出時再讀', async () => {
        for (const failing of [false, true]) {
            const store = memStore(ascending(2))
            let reads = 0
            const select = async (find) => {
                reads++
                if (failing && reads === 2) throw new Error('暫時讀不到')
                return store.select(find)
            }
            const round = roundNotesOf({ notes: { ...store, select } })
            await round.list.select()
            await round.notes.insertNew([noteOf('k01')])
            assert.equal(reads, 2, '當下即重讀')
            await round.notes.del('k02')
            assert.deepEqual(idsOf(await round.list.select()), ['k00', 'k01'], '刪除後恰為遞增')
            await round.notes.insertNew([noteOf('a')])
            assert.deepEqual(idsOf(await round.list.select()), ['k00', 'k01', 'a'], `重讀${failing ? '失敗' : '成功'}`)
        }
    })

    it('已在列表者就地換新(首、中、末),位置不變、不增列', async () => {
        const store = counted(memStore(ascending(3)))
        const round = roundNotesOf({ notes: store.notes })
        await round.list.select()
        for (const [i, id] of ['k00', 'k02', 'k04'].entries()) {
            await round.notes.patch(id, { concepts: [`新${i}`] })
            await round.notes.insertNew([noteOf(id)]) // 已存在:集合不寫入,列表不變
        }
        assert.deepEqual(await round.list.select(), [['k00', 'd0', '新0'], ['k02', 'd1', '新1'], ['k04', 'd2', '新2']].map(([id, docId, c]) => ({ id, docId, concepts: [c] })))
        assert.equal(store.reads.length, 1)
    })

    it('刪除(首、中、末)→ 只移除該筆;刪除或改寫列表沒有之 id → 下次需要時重讀', async () => {
        for (const id of ['k00', 'k04', 'k08']) {
            const store = counted(memStore(ascending(5)))
            const round = roundNotesOf({ notes: store.notes })
            await round.list.select()
            assert.equal(await round.notes.del(id), true)
            assert.deepEqual(idsOf(await round.list.select()), ['k00', 'k02', 'k04', 'k06', 'k08'].filter((x) => x !== id))
            assert.equal(store.reads.length, 1, id)
            await round.notes.del('沒有')
            await round.list.select()
            assert.equal(store.reads.length, 2, id)
            await round.notes.patch('沒有', { concepts: [] })
            await round.list.select()
            assert.equal(store.reads.length, 3, id)
        }
    })

    it('讀取途中完成之寫入已含於所讀者 → 就地換新,不重複列出(首、中、末)', async () => {
        for (const id of ['a', 'k01', 'zz']) {
            const all = ascending(12)
            let open
            const gate = new Promise((resolve) => {
                open = resolve
            })
            const select = async () => {
                await gate
                return all.map((r) => ({ ...r }))
            }
            const insertNew = async (xs) => {
                all.push(...xs)
                all.sort((x, y) => (x.id < y.id ? -1 : 1))
                open()
                return { added: xs }
            }
            const round = roundNotesOf({ notes: { select, insertNew } })
            const first = round.list.select()
            await round.notes.insertNew([noteOf(id)])
            await first
            assert.deepEqual(idsOf(await round.list.select()), idsOf(all), id)
        }
    })

    it('尚未讀過列表時之寫入不引發任何讀取', async () => {
        const store = counted(memStore(ascending(3)))
        let gets = 0
        const get = async (id) => {
            gets++
            return store.notes.get(id)
        }
        const round = roundNotesOf({ notes: { ...store.notes, get } })
        await round.notes.insertNew([noteOf('a')])
        await round.notes.patch('a', { concepts: ['改'] })
        await round.notes.replace(noteOf('b'))
        await round.notes.del('a')
        assert.deepEqual([store.reads.length, gets], [0, 0])
        assert.deepEqual(idsOf(await round.list.select()), ['k00', 'k02', 'k04', 'b'])
    })

    it('尚未讀過列表而寫入完成之際他處恰起讀:不論早晚皆只讀一次,內容同重讀所得', async () => {
        for (const [name, act] of [['insertNew', (n) => n.insertNew([noteOf('zz')])], ['patch', (n) => n.patch('k04', { concepts: ['改'] })]]) {
            for (let k = 0; k <= 12; k++) {
                const base = keyStore(ascending(12))
                const store = counted(base)
                const round = roundNotesOf({ notes: store.notes })
                const writing = act(round.notes)
                for (let i = 0; i < k; i++) await null
                await round.list.select()
                await writing
                const want = (await base.select()).map(({ id, docId, concepts }) => ({ id, docId, concepts }))
                assert.deepEqual(await round.list.select(), want, `${name},隔 ${k} 個微任務起讀`)
                assert.equal(store.reads.length, 1, `${name},隔 ${k} 個微任務起讀`)
            }
        }
    })

    it('讀取失敗 → 原樣拋出,下次需要時重讀;較早之讀取於列表已棄置後才失敗者,不影響其後之讀取', async () => {
        const gates = []
        let broken = false
        const del = async () => {
            if (broken) throw new Error('刪不掉')
            return true
        }
        const notes = { select: () => new Promise((resolve, reject) => gates.push({ resolve, reject })), del, get: async () => null }
        const round = roundNotesOf({ notes })
        const first = round.list.select()
        gates[0].reject(new Error('讀不到'))
        await assert.rejects(first, /^Error: 讀不到$/)
        const second = round.list.select()
        assert.equal(gates.length, 2, '失敗後重讀')
        broken = true
        await assert.rejects(round.notes.del('a'), /^Error: 刪不掉$/)
        const third = round.list.select()
        assert.equal(gates.length, 3, '寫入失敗後重讀')
        gates[1].reject(new Error('較早之讀取'))
        await assert.rejects(second, /^Error: 較早之讀取$/)
        const fourth = round.list.select()
        assert.equal(gates.length, 3, '第三次讀取仍有效,共用之')
        gates[2].resolve([noteOf('a')])
        assert.deepEqual([idsOf(await third), idsOf(await fourth)], [['a'], ['a']])
    })

    it('select 之條件恰為 { docId:非空字串 } 者由列表找出,其餘原樣轉交原集合', async () => {
        const calls = []
        const all = ascending(3)
        const notes = {
            select: async (...args) => {
                calls.push(args)
                return args.length ? ['轉交'] : all
            },
            get: async (id) => all.find((r) => r.id === id) || null,
        }
        const round = roundNotesOf({ notes })
        for (const args of [[{ docId: 'd1', id: 'k02' }], [{ id: 'k02' }], [{ docId: 5 }], [{ docId: '' }], [null], ['d1'], [{ docId: 'd1' }, { limit: 1 }], [{}]]) {
            calls.length = 0
            assert.deepEqual([await round.notes.select(...args), calls], [['轉交'], [args]], JSON.stringify(args))
        }
        calls.length = 0
        assert.deepEqual(await round.notes.select({ docId: 'd1' }), [all[1]])
        assert.deepEqual(calls, [[]])
    })

    it('以 docId 找出者:同一文件有多篇者全回,皆為當下之記錄;已改屬他文件或已不在者不回', async () => {
        const all = [noteOf('a', 'd1'), noteOf('b', 'd2'), noteOf('c', 'd1'), noteOf('e', 'd1'), noteOf('f', 'd1')]
        const now = new Map(all.map((r) => [r.id, r]))
        const round = roundNotesOf({ notes: { select: async () => all, get: async (id) => now.get(id) || null } })
        await round.list.select()
        now.set('a', { ...all[0], title: '他處改名' })
        now.set('c', { ...all[2], docId: 'd9' })
        now.delete('e')
        assert.deepEqual(await round.notes.select({ docId: 'd1' }), [{ ...all[0], title: '他處改名' }, all[4]])
    })

    it('列表沒有該文件之筆記 → 看文件記錄之 noteSlug:所指筆記屬該文件者回之;沒有文件集合、文件不在、未記或所指不屬該文件者回空陣列', async () => {
        const now = new Map([['n1', noteOf('n1', 'd1')], ['n2', noteOf('n2', 'd9')]])
        const notes = { select: async () => [], get: async (id) => now.get(id) || null }
        const docsNow = { d1: { noteSlug: 'n1' }, d2: { noteSlug: 'n2' }, d3: {}, d4: { noteSlug: '沒有' }, d5: { noteSlug: 5 } }
        const round = roundNotesOf({ notes, docs: { get: async (id) => docsNow[id] || null } })
        const got = {}
        for (const d of ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']) got[d] = idsOf(await round.notes.select({ docId: d }))
        assert.deepEqual(got, { d1: ['n1'], d2: [], d3: [], d4: [], d5: [], d6: [] })
        for (const docs of [undefined, {}]) assert.deepEqual(await roundNotesOf({ notes, docs }).notes.select({ docId: 'd1' }), [])
    })

    it('依寫入先後列出之集合:並行之數筆寫入、以 replace 新建之 id,列表次序皆同重讀所得', async () => {
        const rows = [noteOf('z'), noteOf('a')]
        const cases = {
            並行兩個多筆新增: (n) => Promise.all([n.insertNew([noteOf('m'), noteOf('n')]), n.insertNew([noteOf('k'), noteOf('l')])]),
            並行新建與新增: (n) => Promise.all([n.replace(noteOf('m')), n.insertNew([noteOf('k')])]),
            並行新增與刪除: (n) => Promise.all([n.insertNew([noteOf('m'), noteOf('b')]), n.del('z')]),
        }
        for (const [name, run] of Object.entries(cases)) {
            for (const mk of [memStore, keyStore]) {
                const store = mk(rows)
                const round = roundNotesOf({ notes: store })
                await round.list.select()
                await run(round.notes)
                assert.deepEqual(idsOf(await round.list.select()), idsOf(await store.select()), name)
            }
        }
    })

    it('列表之 concepts 為複本:其後改動所寫入或所讀出之記錄,列表不變', async () => {
        const own = noteOf('a')
        const store = [own]
        const round = roundNotesOf({ notes: { select: async () => store, get: async (id) => store.find((r) => r.id === id), insertNew: async (xs) => store.push(...xs) && { added: xs }, patch: async () => true } })
        await round.list.select()
        const more = noteOf('b')
        await round.notes.insertNew([more])
        await round.notes.patch('a', {})
        own.concepts.push('其後所加')
        more.concepts.push('其後所加')
        assert.deepEqual((await round.list.select()).map((r) => r.concepts), [['a'], ['b']])
    })

    it('landed:列表有該文件之筆記者不重讀,沒有者於下次需要時重讀;尚未讀過、讀取失敗者不引發讀取亦不拋', async () => {
        const store = counted(memStore(ascending(3)))
        const round = roundNotesOf({ notes: store.notes })
        await round.landed('d1')
        assert.equal(store.reads.length, 0)
        await round.list.select()
        await round.landed('d1')
        await round.list.select()
        assert.equal(store.reads.length, 1)
        await round.landed('沒有')
        assert.equal(store.reads.length, 1, '需要時才讀')
        await round.list.select()
        assert.equal(store.reads.length, 2)

        const select = async () => {
            throw new Error('讀不到')
        }
        const bad = roundNotesOf({ notes: { select } })
        const first = bad.list.select()
        await bad.landed('d1')
        await assert.rejects(first, /^Error: 讀不到$/)
    })

    it('end 之後:寫入與查詢皆直接對原集合,不讀列表、不看文件之 noteSlug', async () => {
        const store = counted(memStore(ascending(3)))
        const round = roundNotesOf({ notes: store.notes, docs: { get: async () => assert.fail('不應查文件') } })
        await round.list.select()
        round.end()
        store.reads.length = 0
        await round.notes.insertNew([noteOf('新', 'd9')])
        assert.deepEqual(store.reads, [])
        assert.deepEqual([idsOf(await round.notes.select({ docId: 'd9' })), idsOf(await round.notes.select({ docId: '沒有' }))], [['新'], []])
        assert.deepEqual(store.reads.map((x) => x.find), [{ docId: 'd9' }, { docId: '沒有' }])
        let gets = 0
        store.notes.get = async () => {
            gets++
            return null
        }
        assert.deepEqual([await round.notes.del('新'), gets], [true, 0], '不再增補')
    })

    it('viewOf:所列成員讀得所給之值,換掉後讀得換後者;其餘之讀、寫、刪、列舉對原物件', () => {
        class Base {
            #v = 1
            get v() {
                return this.#v
            }

            set v(x) {
                this.#v = x
            }
        }
        const o = Object.assign(new Base(), { stores: '原', tag: 'x' })
        const view = viewOf(o, { stores: '本輪' })
        assert.deepEqual([view.stores, view.tag, view.沒有, view.v], ['本輪', 'x', undefined, 1])
        assert.deepEqual([{ ...view }, Object.keys(view), 'tag' in view, Object.hasOwn(view, 'stores'), view instanceof Base], [{ stores: '本輪', tag: 'x' }, ['stores', 'tag'], true, true, true])
        view.seen = 3
        view.v = 5
        delete view.tag
        assert.deepEqual([o.seen, o.v, Object.keys(o), o.stores], [3, 5, ['stores', 'seen'], '原'])
        view.stores = '宿主所換'
        assert.deepEqual([view.stores, o.stores], ['宿主所換', '宿主所換'])

        const frozen = viewOf(Object.freeze(Object.assign(new Base(), { stores: '原', tag: 'x' })), { stores: '本輪' })
        assert.deepEqual([frozen.stores, { ...frozen }, frozen instanceof Base, frozen.v], ['本輪', { stores: '本輪', tag: 'x' }, true, 1])
        assert.throws(() => {
            frozen.tag = 'y'
        }, TypeError)
        assert.equal(frozen.tag, 'x')
    })

    it('寫入方法:引數與 this 原樣轉交、回傳值原樣交回;增補時讀取失敗者不影響寫入之結果,下次需要時重讀', async () => {
        const store = memStore(ascending(2))
        const calls = []
        let broken = false
        const notes = { tag: '原集合', limit: 7 }
        for (const k of ['insertNew', 'patch', 'replace', 'del', 'count', 'select', 'get']) {
            notes[k] = async function(...args) {
                assert.ok(this === notes, `${k} 之 this`)
                if (k === 'get' && broken) throw new Error('讀不到')
                const r = await store[k](...args)
                if (['get'].includes(k)) return r
                calls.push([k, args])
                return k === 'select' || k === 'insertNew' ? r : { k, n: args.length }
            }
        }
        const round = roundNotesOf({ notes })
        await round.list.select()
        calls.length = 0
        assert.deepEqual([round.notes.tag, round.notes.limit, round.notes.沒有], ['原集合', 7, undefined])
        assert.deepEqual(await round.notes.patch('k00', { concepts: ['改'] }, { unset: ['x'] }), { k: 'patch', n: 3 })
        assert.deepEqual(await round.notes.replace(noteOf('k02')), { k: 'replace', n: 1 })
        assert.deepEqual(await round.notes.count({ id: 'k00' }), { k: 'count', n: 1 })
        assert.deepEqual((await round.notes.insertNew([noteOf('m')])).added.map((r) => r.id), ['m'])
        assert.deepEqual(calls, [['patch', ['k00', { concepts: ['改'] }, { unset: ['x'] }]], ['replace', [noteOf('k02')]], ['count', [{ id: 'k00' }]], ['insertNew', [[noteOf('m')]]]])
        broken = true
        calls.length = 0
        assert.deepEqual(await round.notes.patch('k00', { concepts: ['再改'] }), { k: 'patch', n: 2 })
        assert.deepEqual((await round.list.select()).map((r) => r.concepts[0]), ['再改', 'k02', 'm'])
        assert.deepEqual(calls.map((c) => c[0]), ['patch', 'select'])
    })

})
