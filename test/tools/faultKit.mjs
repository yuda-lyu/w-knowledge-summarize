// faultKit.mjs — 中斷注入:把一段作業之全部磁碟與集合動作編號,於第 k 個動作拋錯,或於第 k 個動作之前中止行程(不帶 .test. 中綴:共用層)
//
// 【兩種失敗】throw:第 k 個動作不生效並拋錯(磁碟、集合暫時不可寫),其後照常;kill:第 k 個動作起全部不生效——每一個動作皆拋同一哨兵,
//   被測程式即使攔下,其後之清理、作廢、還原亦一律不落地,與行程於該處結束相同(不需子行程)。
// 【另有 edit】第 k 個動作為集合動作時,先執行給定之回呼再照常做該動作:模擬使用者於作業等待期間存檔。磁碟動作之間沒有等待,不在此列。
// 【磁碟動作】改寫 node:fs 預設匯出之同步方法;被測程式與自有套件皆以預設匯入取用者才攔得到(以具名匯入取用者不在內)。只計 root 之下之路徑,
//   故模組載入、測試執行器之讀寫不計。以檔案描述子為參數者(readSync、closeSync)不計,只計開檔。existsSync 於 throw 時回 false(真實之
//   existsSync 查不到狀態即回 false,不拋)。
// 【集合】deepStore 之 patch 為深合併(陣列依索引合併)、replace 為整筆取代,同正式之集合;select、get 回複本。

import fs from 'node:fs'
import path from 'node:path'
import merge from 'lodash-es/merge.js'

const FS_OPS = ['readFileSync', 'writeFileSync', 'appendFileSync', 'renameSync', 'copyFileSync', 'linkSync', 'unlinkSync', 'rmSync', 'mkdirSync', 'openSync', 'statSync', 'lstatSync', 'existsSync', 'readdirSync']
const STORE_OPS = ['select', 'get', 'patch', 'replace', 'insertNew', 'del', 'count']

/** 中止後每一個動作所拋之哨兵 */
export class KilledError extends Error {
    constructor() {
        super('（行程已中止）')
        this.name = 'KilledError'
    }
}

const clone = (v) => (v === undefined ? undefined : structuredClone(v))

/**
 * 深合併之記憶體集合(同正式集合:patch 深合併、id 不存在則插入;replace 整筆取代)
 *
 * @param {Array} [rows=[]] 輸入初始記錄
 * @returns {Object} 回傳集合物件;dump() 回全部記錄之複本(依 id 序;不計動作)
 */
export function deepStore(rows = []) {
    const m = new Map(rows.map((r) => [r.id, clone(r)]))
    const hit = (r, find) => !find || Object.entries(find).every(([k, v]) => r[k] === v)
    return {
        select: async (find) => [...m.values()].filter((r) => hit(r, find)).map(clone),
        get: async (id) => clone(m.get(String(id))) ?? null,
        patch: async (id, fields) => {
            m.set(id, merge({}, m.get(id) ?? {}, clone(fields), { id }))
        },
        replace: async (rec) => {
            m.set(rec.id, clone(rec))
        },
        insertNew: async (items) => {
            const added = items.filter((x) => !m.has(x.id))
            for (const x of added) m.set(x.id, clone(x))
            return { added: added.map(clone), addCount: added.length, dupCount: items.length - added.length }
        },
        del: async (id) => m.delete(String(id)),
        count: async (find) => [...m.values()].filter((r) => hit(r, find)).length,
        dump: () => [...m.values()].map(clone).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    }
}

/**
 * 於注入下執行一段作業:作業結束(含拒絕)後才還原 node:fs 並回傳;同一行程同時只能有一段
 *
 * @param {Object} o 輸入設定物件
 * @param {String} o.root 輸入計入磁碟動作之根目錄
 * @param {Object} [o.stores={}] 輸入集合(名稱 → 集合);作業收到者為其計數之外包
 * @param {String} [o.mode=''] 輸入 'throw'|'kill'|'edit',未給只計數
 * @param {Integer} [o.at=0] 輸入第幾個動作(1 起)
 * @param {Function} [o.onEdit] 輸入 edit 之回呼(同步)
 * @param {Function} fn 輸入作業 async (stores) => 結果
 * @returns {Promise} 回傳 Promise,resolve 回傳 { log:Array(字串;動作依序), fired:String(觸發之動作;未觸發為 ''), killed:Boolean, value, error }
 */
export async function withFault(o, fn) {
    const root = path.resolve(o.root).toLowerCase()
    const mode = o.mode || ''
    const st = { log: [], fired: '', dead: false }
    const name = (f) => path.basename(String(f))
    const step = (label, isStore) => {
        if (st.dead) throw new KilledError()
        st.log.push(label)
        if (!mode || st.log.length !== o.at) return ''
        if (mode === 'edit') {
            if (!isStore) return ''
            st.fired = label
            o.onEdit()
            return ''
        }
        st.fired = label
        if (mode === 'kill') {
            st.dead = true
            throw new KilledError()
        }
        return 'throw'
    }
    const boom = (label) => Object.assign(new Error(`注入之失敗：${label}`), { code: 'EIO' })

    const real = Object.fromEntries(FS_OPS.map((k) => [k, fs[k]]))
    let busy = false // 改寫中之方法內部再呼叫者(如 rmSync 之遞迴)不重複計
    for (const k of FS_OPS) {
        fs[k] = function(...a) {
            const f = a[0]
            const inRoot = typeof f === 'string' && path.resolve(f).toLowerCase().startsWith(root)
            if (busy || !inRoot) return real[k].apply(fs, a)
            const label = `${k} ${k === 'renameSync' ? `${name(a[0])}→${name(a[1])}` : name(f)}`.replace(/\.[^.]*\.tmp|~[^→\s]*/g, '.tmp')
            if (step(label, false) === 'throw') {
                if (k === 'existsSync') return false
                throw boom(label)
            }
            busy = true
            try {
                return real[k].apply(fs, a)
            }
            finally {
                busy = false
            }
        }
    }
    const stores = Object.fromEntries(Object.entries(o.stores || {}).map(([cl, base]) => [cl, Object.fromEntries(STORE_OPS.map((k) => [k, async (...a) => {
        const id = typeof a[0] === 'string' ? a[0] : (a[0]?.id ?? '')
        const label = `${cl}.${k} ${id}`.trim()
        if (step(label, true) === 'throw') throw boom(label)
        return base[k](...a)
    }]))]))
    const out = { value: undefined, error: null }
    try {
        out.value = await fn(stores)
    }
    catch (e) {
        out.error = e
    }
    finally {
        for (const k of FS_OPS) fs[k] = real[k]
    }
    return { log: st.log, fired: st.fired, killed: st.dead, ...out }
}

export default { KilledError, deepStore, withFault }
