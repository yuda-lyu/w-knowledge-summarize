// notePatch.mjs — 筆記記錄之寫入(一次寫入＋寫後回驗;同步、存量處置與重標共用之單一實作)
//
// 【一次寫入】集合之 patch 為深合併、陣列依索引合併:概念由 [甲,乙] 改為 [丙] 時直接 patch 會殘留成 [丙,乙];舊 produced 帶 promptFp、新 produced 無
//   該鍵時舊值亦殘留。深合併恰為新值者以一次 patch 寫入;會殘留者,或另有須刪之鍵者(patch 刪不了鍵),以現值組出整筆、一次 replace 寫入。
//   不得先清空再寫新值:中斷於兩次寫入之間者,記錄停在既非舊值亦非新值之狀態,處置與回退皆無從續作。
// 【集合之 replace】整筆取代、單次寫入(同 id 之記錄不經刪除)。沒有 replace 之集合以一次 patch 寫入,殘留者由寫後回驗擋下;須刪鍵而無 replace 者拋。
// 【寫後回驗】寫入後讀回逐欄比對(預設比對 patch 之全部欄;呼叫端可限定欄位,會殘留之欄與刪除之鍵恆驗),不符即拋——只驗雜湊會放過殘留之舊值。

import isarr from 'wsemi/src/isarr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import merge from 'lodash-es/merge.js'

/** 筆記記錄之陣列欄位(集合之 patch 依索引合併:改寫這些欄位須整欄取代,見 patchNoteRecord) */
export const NOTE_ARRAY_FIELDS = Object.freeze(['concepts', 'caveats', 'stdFixes'])

/** 筆記記錄之產出鏈物件／陣列欄位(同上) */
export const NOTE_PRODUCED_FIELDS = Object.freeze(['produced', 'producedHistory'])

/**
 * 物件鍵序無關之序列化(回驗用:深合併把新鍵附於既有鍵之後,鍵序與寫入時不同但內容相同;陣列依序)
 *
 * @param {*} v 輸入值
 * @returns {String} 回傳序列化字串
 */
const canon = (v) => JSON.stringify(v ?? null, (k, x) => (isobj(x) && !isarr(x) ? Object.fromEntries(Object.keys(x).sort().map((kk) => [kk, x[kk]])) : x))

/**
 * 深合併(物件逐鍵、陣列依索引;非物件值以新值取代)之結果是否恰等於新值:舊值之鍵或索引不在新值者會殘留,即不等
 *
 * @param {*} cur 輸入現值
 * @param {*} next 輸入欲寫入之新值
 * @returns {Boolean} 回傳 true＝以 patch 直接寫即恰為新值(不會殘留)
 * @example
 * console.log(mergeExactOf({ a: 1, b: 2 }, { a: 1, b: 3 }), mergeExactOf({ a: 1, b: 2 }, { a: 1 }))
 * // => true false
 *
 * console.log(mergeExactOf([{ x: 1 }], [{ x: 1 }, { x: 2 }]), mergeExactOf([{ x: 1 }, { x: 2 }], [{ x: 2 }]))
 * // => true false
 */
export function mergeExactOf(cur, next) {
    if (isarr(cur) && isarr(next)) {
        if (cur.length > next.length) return false
        return cur.every((v, i) => mergeExactOf(v, next[i]))
    }
    if (isobj(cur) && !isarr(cur) && isobj(next) && !isarr(next)) {
        return Object.keys(cur).every((k) => k in next && mergeExactOf(cur[k], next[k]))
    }
    return true
}

/**
 * 寫入筆記記錄之欄位:一次寫入(深合併會殘留者以整筆取代),寫後讀回逐欄回驗
 *
 * @param {Object} store 輸入筆記集合(具 patch、get;有 replace 者殘留之欄與刪鍵以之寫整筆)
 * @param {Object} cur 輸入現值記錄(須含 id)
 * @param {Object} patch 輸入欲寫之欄位
 * @param {Object} [opt={}] 輸入設定物件
 * @param {Array} [opt.verify] 輸入回驗之欄位(未給＝patch 之全部欄)
 * @param {Array} [opt.unset] 輸入欲刪除之鍵(與 patch 同一次寫入;須集合具 replace)
 * @param {String} [opt.label=''] 輸入錯誤訊息之用途字樣(如 '同步')
 * @returns {Promise} 回傳 Promise，resolve 回傳寫後讀回之記錄
 * @throws {Error} cur 無 id、須刪鍵而集合無 replace(先於任何寫入)、或回驗不符時拋出(訊息含筆記 id 與欄名)
 * @example
 * let row = { id: 'n1', concepts: ['甲', '乙'], note: '舊' }
 * let store = { get: async () => row, patch: async (id, o) => Object.assign(row, o), replace: async (r) => { row = r } }
 * console.log(await patchNoteRecord(store, row, { concepts: ['丙'] }, { unset: ['note'] }))
 * // => { id: 'n1', concepts: [ '丙' ] }
 */
export async function patchNoteRecord(store, cur, patch, opt = {}) {

    //check
    if (!cur?.id) {
        throw new Error('patchNoteRecord 需要現值記錄(含 id)')
    }
    if (opt === null || typeof opt !== 'object') {
        opt = {}
    }

    const label = String(opt.label || '')
    const unset = isarr(opt.unset) ? opt.unset : []
    const residue = Object.keys(patch).filter((k) => !mergeExactOf(cur[k], patch[k]))
    if (unset.length && !isfun(store.replace)) throw new Error('刪除記錄之鍵需要 notes 集合之 replace 方法')
    if ((unset.length || residue.length) && isfun(store.replace)) {
        // 以寫入當下之現值組整筆:cur 可能是較早所讀,其後他欄之變更不得被舊值覆寫
        const now = { ...(await store.get(cur.id) ?? cur) }
        for (const k of residue) now[k] = null
        const next = merge({}, now, patch)
        await store.replace(Object.fromEntries(Object.entries(next).filter(([k]) => !unset.includes(k))))
    }
    else await store.patch(cur.id, patch)
    const back = await store.get(cur.id)
    const keys = isarr(opt.verify) ? [...new Set([...opt.verify, ...residue])] : Object.keys(patch)
    for (const k of keys) {
        if (canon(back?.[k]) !== canon(patch[k])) throw new Error(`筆記 ${cur.id} 之${label}寫入後回驗不符（${k}）`)
    }
    const left = unset.filter((k) => back?.[k] !== undefined)
    if (left.length) throw new Error(`筆記 ${cur.id} 之${label}寫入後回驗不符（${left.join('、')} 未刪除）`)
    return back
}

export default { NOTE_ARRAY_FIELDS, NOTE_PRODUCED_FIELDS, mergeExactOf, patchNoteRecord }
