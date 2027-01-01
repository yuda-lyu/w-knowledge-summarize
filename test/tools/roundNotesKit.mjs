// roundNotesKit.mjs — 摘要段每輪讀一次筆記集合之測試共用件:讀取計數之集合、依主鍵列出之集合

import { memStore } from './captureForTest.mjs'

/**
 * 讀取計數之集合:記下每次 select 之條件與當時集合之筆數(列出須走訪整個集合者)
 *
 * @param {Object} store 輸入集合
 * @returns {Object} 回傳 { notes:包裝後之集合, reads:[{ find, rows }], total():讀取列數之和 }
 */
export const counted = (store) => {
    const reads = []
    const notes = {
        ...store,
        select: async (find) => {
            reads.push({ find, rows: (await store.select()).length })
            return store.select(find)
        },
        count: (find) => store.count(find),
    }
    return { notes, reads, total: () => reads.reduce((s, r) => s + r.rows, 0) }
}

/** 主鍵序之集合(列出依 id 之 UTF-8 位元組序;同 LMDB) */
export const keyStore = (rows = []) => {
    const s = memStore(rows)
    return { ...s, select: async (find) => (await s.select(find)).sort((a, b) => Buffer.compare(Buffer.from(a.id), Buffer.from(b.id))) }
}
