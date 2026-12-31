// noteUnits.mjs — 筆記 md 之改寫單位(存量處置之帳列與回退、同步修正之中斷復原共用之單一實作)
//
// 【單位】front 各鍵(`front:<鍵>`)與本文之段(首段 `head`、各章 `section:<章名>#<同名序>`、來源章或投影章之後由一級標題起之段落 `tail#<序>`);
//   一次改寫只記實際有變之單位之改寫前後值。修法不增刪段;前後之段序不同時本文為單一單位 `body`。
// 【用途】逐單位比現值即可判定:＝後值者為該次所寫、＝前值者未寫(或已還原)、皆不是者其後被改動——不受使用者於其他章之編修影響。

import isobj from 'wsemi/src/isobj.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import { normalizeConcept, sameValue, rollbackPlanOf } from '../core/capturePackage.mjs'
import { rewriteMdText } from '../core/md/md.mjs'
import { sectionsOf, joinSections } from '../core/md/sections.mjs'

/** 本文切法之標記(新列一律記之;帳列無標記者為舊切法——standards/stockFix 檔頭【處置帳】) */
export const BODY_SPLIT = 'sections'

/**
 * 本文之段與其鍵
 *
 * @param {*} body 輸入 md 本文
 * @param {String} [split] 輸入切法標記:BODY_SPLIT 者同 mapContentSections 之切法(sections.mjs 之 sectionsOf),鍵為 head、section:<章名>#<同名序>、tail#<序>;
 *   其餘(帳列無標記)以 `\n(?=## )` 切,首段非章者為 head
 * @returns {Array} 回傳 [{ key, text, sep }](依原序;以 joinSections 接回即原本文)
 * @example
 * const body = '# 太陽\n\n## 來源\n\n- 甲\n# 附錄\n'
 * console.log(bodyPartsOf(body, BODY_SPLIT).map((p) => p.key), bodyPartsOf(body).map((p) => p.key))
 * // => [ 'head', 'section:來源#0', 'tail#0' ] [ 'head', 'section:來源#0' ]
 */
function bodyPartsOf(body, split) {
    const src = String(body ?? '').replace(/\r\n/g, '\n')
    const seen = new Map()
    const keyOf = (name) => {
        const n = seen.get(name) || 0
        seen.set(name, n + 1)
        return `${name}#${n}`
    }
    if (split === BODY_SPLIT) return sectionsOf(src).map((s) => ({ key: s.level === 0 ? 'head' : keyOf(s.level === 2 ? `section:${s.title}` : 'tail'), text: s.text, sep: s.sep }))
    return src.split(/\n(?=## )/).map((text, i) => ({
        key: i === 0 && !text.startsWith('## ') ? 'head' : keyOf(`section:${(/^## ([^\n]*)/.exec(text)?.[1] ?? '').trim()}`), text, sep: '\n',
    }))
}

/**
 * md 之單位(檔頭【處置帳】):front 之各鍵＋本文(parts:各段;whole:整份為 body)
 *
 * @param {Object} md 輸入 { front, body }
 * @param {String} mode 輸入 'parts'|'whole'
 * @param {String} [split] 輸入本文之切法標記(bodyPartsOf)
 * @returns {Object} 回傳 單位 → 值
 * @example
 * console.log(noteUnitsOf({ front: { title: '太陽' }, body: '## 甲\n\n- a' }, 'parts', BODY_SPLIT))
 * // => { 'front:title': '太陽', 'section:甲#0': '## 甲\n\n- a' }
 */
export function noteUnitsOf(md, mode, split) {
    const out = {}
    for (const [k, v] of Object.entries(isobj(md?.front) ? md.front : {})) if (v !== undefined) out[`front:${k}`] = v
    if (mode === 'whole') out.body = String(md?.body ?? '').replace(/\r\n/g, '\n')
    else for (const p of bodyPartsOf(md?.body, split)) out[p.key] = p.text
    return out
}

/**
 * 處置所修改之單位(處置前後之 md 以現行切法逐單位比;本文之段序不同時本文為單一單位)
 *
 * @param {Object} md0 輸入處置前之 md
 * @param {Object} md1 輸入處置後之 md
 * @returns {Object} 回傳 { body:'parts'|'whole', before:Object, after:Object }(只列有變之單位;某側不存在者不列於該側)
 * @example
 * console.log(changedUnitsOf({ front: {}, body: '## 甲\n\n- a' }, { front: {}, body: '## 甲\n\n- b' }))
 * // => { body: 'parts', before: { 'section:甲#0': '## 甲\n\n- a' }, after: { 'section:甲#0': '## 甲\n\n- b' } }
 */
export function changedUnitsOf(md0, md1) {
    const keys = (md) => bodyPartsOf(md?.body, BODY_SPLIT).map((p) => p.key).join('\u0000')
    const body = keys(md0) === keys(md1) ? 'parts' : 'whole'
    const u0 = noteUnitsOf(md0, body, BODY_SPLIT)
    const u1 = noteUnitsOf(md1, body, BODY_SPLIT)
    const before = {}
    const after = {}
    for (const k of [...new Set([...Object.keys(u0), ...Object.keys(u1)])]) {
        if (Object.hasOwn(u0, k) && Object.hasOwn(u1, k) && sameValue(u0[k], u1[k])) continue
        if (Object.hasOwn(u0, k)) before[k] = u0[k]
        if (Object.hasOwn(u1, k)) after[k] = u1[k]
    }
    return { body, before, after }
}

/**
 * 組回 md:給定之單位寫回處置前之值(front 之鍵處置前不存在者刪除;本文之段依現行之序替換——修法不增刪段)
 *
 * @param {Object} md 輸入現行之 md
 * @param {String} mode 輸入 'parts'|'whole'
 * @param {Object} before 輸入帳列之 before.units
 * @param {Array} units 輸入要寫回之單位
 * @param {String} [split] 輸入帳列之本文切法標記(bodyPartsOf)
 * @param {String} [raw] 輸入現行 md 之原全文:寫回檔案者須給,屬性區塊中未改之列逐字保留(core/md/md 之 rewriteMdText);只供解析者可不給
 * @returns {String} 回傳組回之 md 全文
 * @example
 * console.log(JSON.stringify(composeNoteMd({ front: {}, body: '## 甲\n\n- b\n\n## 乙' }, 'parts', { 'section:甲#0': '## 甲\n\n- a\n' }, ['section:甲#0'], BODY_SPLIT)))
 * // => "---\n---\n\n## 甲\n\n- a\n\n## 乙\n"
 */
export function composeNoteMd(md, mode, before, units, split, raw) {
    const front = { ...(isobj(md.front) ? md.front : {}) }
    for (const u of units.filter((x) => x.startsWith('front:'))) {
        const k = u.slice('front:'.length)
        if (Object.hasOwn(before, u)) front[k] = before[u]
        else delete front[k]
    }
    const bodyUnits = units.filter((x) => !x.startsWith('front:'))
    let body = String(md.body ?? '').replace(/\r\n/g, '\n')
    if (bodyUnits.length) {
        body = mode === 'whole'
            ? String(before.body ?? '')
            : joinSections(bodyPartsOf(body, split).map((p) => (bodyUnits.includes(p.key) && Object.hasOwn(before, p.key) ? { ...p, text: before[p.key] } : p)))
    }
    return rewriteMdText(raw, front, body)
}

/**
 * 一次改寫是否已寫入 md:有任一單位為改寫後之值即是(各單位之前後值必不同)
 *
 * @param {Object} md 輸入現行之 md { front, body }
 * @param {Object} u 輸入該次改寫之單位 { body:'parts'|'whole', split?, before, after }(changedUnitsOf 之產物;split 為切法標記)
 * @returns {Object} 回傳 { written:Boolean, units:Array(現為改寫後之值之單位) }
 * @example
 * const u = { ...changedUnitsOf({ front: { title: '甲' }, body: '' }, { front: { title: '乙' }, body: '' }), split: BODY_SPLIT }
 * console.log(unitsWrittenOf({ front: { title: '乙' }, body: '後加' }, u), unitsWrittenOf({ front: { title: '甲' }, body: '' }, u))
 * // => { written: true, units: [ 'front:title' ] } { written: false, units: [] }
 */
export function unitsWrittenOf(md, u) {
    const units = rollbackPlanOf(noteUnitsOf(md, u.body === 'whole' ? 'whole' : 'parts', u.split), { before: u.before, after: u.after }).restore
    return { written: units.length > 0, units }
}

/**
 * 概念改寫前後之分群鍵之增減(以概念分群之下游據以列出受影響之產物)
 *
 * @param {*} before 輸入改寫前之概念(非陣列視為空)
 * @param {*} after 輸入改寫後之概念(同上)
 * @returns {Object} 回傳 { removed:Array, added:Array }
 * @example
 * console.log(conceptKeysOf(['星系(246)', '黑洞'], ['星系', '黑洞']))
 * // => { removed: [ '星系246' ], added: [ '星系' ] }
 */
export function conceptKeysOf(before, after) {
    const [a, b] = [before, after].map((v) => new Set((isarr(v) ? v : []).map(normalizeConcept)))
    return { removed: [...a].filter((k) => !b.has(k)), added: [...b].filter((k) => !a.has(k)) }
}

export default { BODY_SPLIT, noteUnitsOf, changedUnitsOf, composeNoteMd, unitsWrittenOf, conceptKeysOf }
