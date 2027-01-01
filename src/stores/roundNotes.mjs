// roundNotes.mjs — 本輪之筆記:整個筆記集合每輪只列出一次,其後依本段之寫入增補(摘要段用)
//
// 【為何需要】既有概念(stores/knownConcepts)、每批提示詞之概念詞彙表(core/vocab/conceptGroups)與每篇新筆記之既有筆記判定(以 docId 對上)皆須走訪整個集合;
//   各自讀取者,讀取列數為「筆記總數 ×(批數＋新筆記篇數)」。本件每輪建一份,三者共用同一份列表(只留 id、docId、concepts)。
// 【以何時之值為準】列表＝本輪首次需要時之全表,加上本段其後之寫入。本段之寫入＝以 notes(交給動作鏈之集合)之 insertNew、patch、replace、del 所作者:
//   內建之落地,以及宿主以 tap／chain／sink 經 ctx.deps.stores.notes 所作者。其餘之寫入(人工同步、匯入、另一行程、宿主以自持之集合或 raw 所作者)
//   於下一輪才見於詞彙表與既有概念;惟某篇經動作鏈落地而列表沒有它者(宿主以自持之集合落地),隨即棄置列表而於下次需要時重讀(landed)。
// 【既有筆記之判定】列表只用來找出 id,回傳者一律為當下之記錄(已刪除、已改屬者不回);列表沒有者另看該文件記錄之 noteSlug(他處於本輪中為它建立筆記並已回鏈者)。
//   他處於本輪中新增而尚未回鏈、或把既有筆記改屬該文件者,下一輪才認得。
// 【列出次序】詞彙表之同數者、同鍵之多種寫法,以筆記之列出次序定先後;增補後之次序須與重讀所得相同,提示詞才不因是否重讀而異。
//   集合之列出次序有二:依主鍵(LMDB:主鍵之 UTF-8 位元組序)或依寫入先後。全表之 id 不遞增者即為後者;遞增而達 ORDER_SURE_ROWS 篇者視為前者
//   (依寫入先後列出而 id 為流水號者亦被視為前者,只影響同數者之次序);篇數更少者無從分辨,先當作兩者皆可,待新筆記之位置因次序而異時
//   重讀一次(其時列數甚少)而定之。
// 【不確定即重讀】寫入拋錯(可能已部分落地)、回傳看不出寫入了哪些記錄、或改寫列表所無之 id 者,棄置列表,下次需要時重讀;讀取失敗者原樣拋出,其後再讀。

import pick from 'lodash-es/pick.js'
import isarr from 'wsemi/src/isarr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isobj from 'wsemi/src/isobj.mjs'

/**
 * 全表之 id 遞增而視為「依主鍵列出」之最低篇數(依寫入先後列出而 id 之次序隨機者,10 篇恰為遞增之機會約為三百六十萬分之一)
 *
 * @type {Integer}
 */
const ORDER_SURE_ROWS = 10

const bytesOf = (id) => Buffer.from(String(id))
const isBefore = (a, b) => Buffer.compare(bytesOf(a), bytesOf(b)) < 0
const liteOf = (r) => (isobj(r) ? { id: r.id, docId: r.docId, concepts: isarr(r.concepts) ? [...r.concepts] : r.concepts } : r)

/**
 * 物件之檢視:own 所列之成員讀得所給之值,其餘之讀、寫、列舉、展開皆對原物件(宿主寫在其上之狀態照常保留);
 * own 所列之成員於原物件上被換掉者,讀得換後者
 *
 * @param {Object} o 輸入原物件
 * @param {Object} own 輸入要換之成員
 * @param {Function} [read] 輸入其餘成員之讀法 (名) => 值,未給則為 o[名]
 * @returns {Object} 回傳檢視(原物件已凍結者照樣可讀可展開,寫入則如原物件拒絕)
 * @example
 * const deps = { stores: 1, tag: 'x' }
 * const view = viewOf(deps, { stores: 2 })
 * view.seen = 3
 * console.log(view.stores, { ...view }, deps)
 * // => 2 { stores: 2, tag: 'x', seen: 3 } { stores: 1, tag: 'x', seen: 3 }
 */
export function viewOf(o, own, read = (k) => o[k]) {
    const was = Object.fromEntries(Object.keys(own).map((k) => [k, o[k]]))
    // 唯讀之成員不得讀得他值(Proxy 之限制),故凍結者以淺複本為底
    const base = Object.isFrozen(o) ? Object.assign(Object.create(Object.getPrototypeOf(o)), o) : o
    return new Proxy(base, {
        get: (t, k) => (Object.hasOwn(own, k) && o[k] === was[k] ? own[k] : read(k)),
        set: (t, k, v) => Reflect.set(o, k, v),
    })
}

/**
 * 本輪之筆記(每輪、每段建一份;建立時不讀集合)
 *
 * @param {Object} stores 輸入集合 { notes(select、get、insertNew;寫入方法有 patch、replace、del 者一併增補), docs?(get;讀 noteSlug) }
 * @returns {Object} 回傳 {
 *   list:{ select:()=>Promise<Array> }(本輪列表 [{ id, docId, concepts }];次序同重讀。供 knownConceptOf、conceptVocabulary),
 *   notes:Object(交給動作鏈之集合:寫入後增補列表;select({ docId }) 由列表找出而回當下之記錄;其餘同原集合),
 *   landed:(docId)=>Promise(某文件之筆記已落地:列表沒有它者棄置列表,下次需要時重讀),
 *   end:Function(本段結束:其後 notes 之行為全同原集合) }
 * @example
 * const rows = [{ id: 'b', docId: 'd1', concepts: ['太陽黑子'] }]
 * let reads = 0
 * const notes = {
 *     select: async () => {
 *         reads++
 *         return rows.map((r) => ({ ...r }))
 *     },
 *     get: async (id) => rows.find((r) => r.id === id) || null,
 *     insertNew: async (xs) => {
 *         rows.push(...xs)
 *         return { added: xs, addCount: xs.length, dupCount: 0 }
 *     },
 * }
 * const round = roundNotesOf({ notes })
 * console.log((await round.list.select()).length, (await round.notes.select({ docId: 'd1' }))[0].id, reads)
 * // => 1 b 1
 *
 * await round.notes.insertNew([{ id: 'c', docId: 'd2', concepts: ['日冕'] }])
 * console.log((await round.list.select()).map((r) => r.id), (await round.notes.select({ docId: 'd2' }))[0].id, reads)
 * // => [ 'b', 'c' ] c 1
 */
export function roundNotesOf(stores) {
    const notes = stores?.notes
    const docs = stores?.docs
    let memo = null // 列表之 Promise(並行之首次讀取共用;null＝下次需要時讀)
    let byKey = null // 列出次序:true 依主鍵、false 依寫入先後、null 未定
    let ended = false
    const renew = () => {
        memo = null
    }
    const end = () => {
        ended = true
        renew()
    }
    const landed = async (docId) => {
        const rows = await memo?.catch(() => null) // 讀取失敗者已自行棄置
        if (rows && !rows.some((r) => r?.docId === docId)) renew()
    }
    if (!isfun(notes?.select)) return { list: {}, notes, landed, end } // 缺 select 者由使用處依其訊息拋出

    // 原集合之方法(以原集合為 this:集合可為帶私有欄位之實例)。先取出:宿主於集合上就地包裝方法(其內呼叫本件者)時,不致互相呼叫而無窮
    const raw = {}
    for (const k of ['select', 'insertNew', 'patch', 'replace', 'del']) if (isfun(notes[k])) raw[k] = notes[k].bind(notes)

    const load = () => {
        if (memo) return memo
        const p = (async () => {
            const rows = (await raw.select()).map(liteOf)
            if (rows.some((r, i) => i > 0 && !isBefore(rows[i - 1]?.id, r?.id))) byKey = false
            else if (rows.length >= ORDER_SURE_ROWS) byKey ??= true
            return rows
        })()
        memo = p
        p.catch(() => {
            if (memo === p) memo = null
        })
        return p
    }

    /** 增補新增之記錄:同 id 者就地換新,新者依列出次序插入(列表未讀或已棄置者不必增補——下次讀取即含)。一次寫入之數筆連續處理,不與並行之他次交錯 */
    const add = async (recs) => {
        if (!memo) return true
        const rows = await memo
        for (const row of recs.map(liteOf)) {
            const at = rows.findIndex((r) => r?.id === row.id)
            if (at >= 0) rows[at] = row
            else if (byKey === false || !rows.length || isBefore(rows.at(-1).id, row.id)) rows.push(row)
            else if (byKey) rows.splice(rows.findIndex((r) => isBefore(row.id, r.id)), 0, row) // 末筆在其後(上已判),必有其位
            else {
                // 依主鍵與依寫入先後所得之位置不同,而現有列表分辨不出:重讀一次,仍為遞增者即依主鍵(不遞增者已由 load 定為依寫入先後)
                renew()
                await load()
                byKey ??= true
                break
            }
        }
        return true
    }

    /** 現值回補:以 id 取當下之記錄換入列表,不在者自列表移除;列表沒有此 id 者回 false(新建者之位置、集合對 id 之正規化皆無從得知) */
    const refresh = async (id) => {
        if (!memo) return true
        const [rows, now] = await Promise.all([memo, notes.get(id)])
        const at = rows.findIndex((r) => r?.id === id)
        if (at < 0) return false
        rows.splice(at, 1, ...(isobj(now) ? [liteOf(now)] : []))
        return true
    }

    /**
     * 寫入方法之包裝:先寫原集合,再增補;寫入拋錯者原樣拋出,增補不成者不影響寫入之結果,兩者皆棄置列表
     *
     * @param {String} name 輸入方法名
     * @param {Function} after 輸入增補 async (args, 回傳值) => 是否已增補
     * @returns {Function} 回傳包裝後之方法
     */
    const writing = (name, after) => async (...args) => {
        let done = false
        try {
            const r = await raw[name](...args)
            done = await after(args, r).catch(() => false)
            return r
        }
        finally {
            if (!done) renew()
        }
    }

    const wrapped = {
        select: async (find, ...rest) => {
            if (ended || !isobj(find) || Object.keys(find).join() !== 'docId' || !isestr(find.docId) || rest.length) return raw.select(find, ...rest)
            const out = []
            for (const id of (await load()).filter((r) => r?.docId === find.docId).map((r) => r.id)) {
                const now = await notes.get(id)
                if (now?.docId === find.docId) out.push(now)
            }
            if (out.length || !isfun(docs?.get)) return out
            const slug = (await docs.get(find.docId))?.noteSlug
            const now = isestr(slug) ? await notes.get(slug) : null
            return now?.docId === find.docId ? [now] : []
        },
        insertNew: writing('insertNew', async (args, r) => isarr(r?.added) && add(r.added)),
        patch: writing('patch', ([id]) => refresh(id)),
        replace: writing('replace', ([rec]) => refresh(rec?.id)),
        del: writing('del', ([id]) => refresh(id)),
    }
    return {
        list: { select: async () => [...await load()] },
        notes: viewOf(notes, pick(wrapped, Object.keys(raw)), (k) => (isfun(notes[k]) ? notes[k].bind(notes) : notes[k])),
        landed,
        end,
    }
}

export default { viewOf, roundNotesOf }
