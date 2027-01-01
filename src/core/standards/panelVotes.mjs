// panelVotes.mjs — 判定小組一席回覆之讀法(通用機制;各 AI 標準與預篩確認共用之單一實作)
//
// 【讀法】一席之回覆為逐項之裁決(各項帶項編號 index)。下列規則與標準無關,故只此一份;各標準之差異(合法之裁決值、理由要件、兩票何時算相同)由呼叫端給:
//   ①編號只收整數之數字:字串('1'、'0x1')、布林、陣列、小數之項不採——寬鬆轉為數字者會與正確之票併成同編號矛盾而作廢。
//   ②只收本席所見之項(seen);模型自編之編號不採。
//   ③同編號重複而兩票不同者作廢為缺票(null),其後再有相同之票亦不恢復——任取其一都是替模型做決定;相同者保留首票。
//     不合格之票(null)與有效之票亦算不同。
//   ④裁決值與理由只收字串:非字串者視為沒有(空字串),不轉為文字——物件轉成文字會通過理由之字數下限。
// 【票】明確之裁決(由呼叫端定其形狀;物件或字串)、PANEL_UNSURE(不確定)或 null(不合格＝缺票);沒有回覆之編號不在 Map 內,交 decidePanel 視為缺票。
// 【成立與否不在此檔】兩票是否成立、第三席是否須叫由 core/standards/panel 判;一頁之執行由 core/standards/panelRun。

import isarr from 'wsemi/src/isarr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import strOneline from 'wsemi/src/strOneline.mjs'
import { sameValue } from '../capturePackage.mjs'
import { strictReader, funOf } from '../strictOpts.mjs'

/**
 * 須附理由之裁決,其理由之最少字數(不足者為缺票,不是不確定)
 *
 * @type {Integer}
 */
export const VERDICT_MIN_REASON = 10

const VOTES_OPT_KEYS = Object.freeze(['voteOf', 'seen', 'same'])
const isSeen = (v) => v instanceof Set || isfun(v)

/**
 * 一項裁決之裁決值與理由:裁決值去頭尾空白並轉小寫,理由壓成單行並去頭尾空白;非字串者為空字串(檔頭④)
 *
 * @param {*} raw 輸入一席回覆中之一項 { verdict, reason, … }
 * @returns {Object|null} 回傳 { verdict, reason };非一般物件回 null(不合格＝缺票)
 * @example
 * console.log(verdictFieldsOf({ verdict: ' Same ', reason: '兩者\n談的是同一件事' }))
 * // => { verdict: 'same', reason: '兩者 談的是同一件事' }
 *
 * console.log(verdictFieldsOf({ verdict: 'same', reason: { text: '兩者談的是同一件事' } }), verdictFieldsOf('same'))
 * // => { verdict: 'same', reason: '' } null
 */
export function verdictFieldsOf(raw) {
    if (!isobj(raw)) return null
    const { verdict, reason } = raw
    return { verdict: typeof verdict === 'string' ? verdict.trim().toLowerCase() : '', reason: strOneline(reason) }
}

/**
 * 判定小組一席回覆之各項 → 逐項票:編號只收整數之數字,只收本席所見之項,同編號而兩票不同者作廢為缺票(檔頭①～③)
 *
 * @param {*} items 輸入一席回覆之各項 [{ index, … }](非陣列視為沒有回覆)
 * @param {Object} o 輸入設定物件
 * @param {Function} o.voteOf 輸入單票之驗證 (項, 編號) => 票|PANEL_UNSURE|null(不合格;回 undefined 者同)
 * @param {Set|Function} [o.seen] 輸入本席所見之項:編號之集合,或 (編號) => 是否所見;未給不限
 * @param {Function} [o.same] 輸入兩票是否相同 (a, b) => Boolean(只在兩票皆為物件時詢問;其餘以全等判),未給者內容相同即相同
 * @returns {Map} 回傳 Map(編號 → 票|PANEL_UNSURE|null;依首次出現之序)
 * @throws {Error} o 缺 voteOf、o 之鍵給了而無效或含不認得之鍵時拋出;voteOf、seen、same 拋錯者原樣拋出
 * @example
 * const voteOf = (raw) => (['same', 'different'].includes(raw.verdict) ? { verdict: raw.verdict } : null)
 * const items = [
 *     { index: 1, verdict: 'same' },
 *     { index: 2, verdict: 'same' },
 *     { index: 2, verdict: 'different' },
 *     { index: '3', verdict: 'same' },
 *     { index: 4, verdict: 'maybe' },
 *     { index: 9, verdict: 'same' },
 * ]
 * console.log([...votesByIndexOf(items, { voteOf, seen: new Set([1, 2, 3, 4]) })])
 * // => [ [ 1, { verdict: 'same' } ], [ 2, null ], [ 4, null ] ]
 */
export function votesByIndexOf(items, o) {
    const rd = strictReader('votesByIndexOf', o, 'o', VOTES_OPT_KEYS)
    const voteOf = funOf(rd, 'voteOf')
    if (!voteOf) throw new Error('invalid o.voteOf: must be a function')
    const seen = rd.strict('seen', null, isSeen, 'a Set or a function')
    const same = funOf(rd, 'same') || sameValue
    const isIn = seen instanceof Set ? (i) => seen.has(i) : seen
    const out = new Map()
    const bad = new Set()
    for (const it of isarr(items) ? items : []) {
        const i = isobj(it) ? it.index : undefined
        if (!Number.isInteger(i) || (isIn && !isIn(i))) continue
        const v = voteOf(it, i) ?? null
        if (!out.has(i)) {
            out.set(i, v)
            continue
        }
        const a = out.get(i)
        if (!(a === v || (isobj(a) && isobj(v) && same(a, v)))) bad.add(i)
    }
    for (const i of bad) out.set(i, null)
    return out
}

export default { VERDICT_MIN_REASON, verdictFieldsOf, votesByIndexOf }
