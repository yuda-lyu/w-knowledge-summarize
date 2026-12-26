// openRun.mjs — 未完之執行之標記檔(存量處置之套用與回退:中斷後重跑據以續作並補交通知)
//
// 【為何另記】處置帳記的是「寫過什麼」,看不出某次執行有沒有做完、結果有沒有交給呼叫端:記帳之後中斷者,重跑時該篇 md 已不須修而被當成沒有事可做,
//   記錄從此缺寫,標題變更等通知亦不再送出。
// 【生命週期】第一次寫入前建立;正常結束而沒有未完之列即刪除,有者只留那些列;行程中止者整份留下。沒有寫入之執行不建立。
//   刪除或收窄失敗不算錯:下次多續作一遍(各步皆可重複)、通知多交一次,不會少交。
// 【形狀】{ ats:[中止之執行之時刻], rows:[未完之帳列之鍵] }。壞檔即拋(不得當成沒有未完之執行)。

import fs from 'fs'
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'
import { writeFileAtomic } from '../core/capturePackage.mjs'

/**
 * 帳列之鍵(同一次處置之同一列;有序號者帶之)
 *
 * @param {Object} r 輸入帳列 { at, seq?, object, id }
 * @returns {String} 回傳鍵
 * @example
 * console.log(rowKeyOf({ at: 'T', seq: 0, object: 'note', id: 'n1' }), rowKeyOf({ at: 'T', object: 'note', id: 'n1' }))
 * // => T|0|note|n1 T||note|n1
 */
export function rowKeyOf(r) {
    return `${r?.at}|${r?.seq ?? ''}|${r?.object}|${r?.id}`
}

/**
 * 讀標記檔並開一次執行
 *
 * @param {String} file 輸入標記檔路徑
 * @param {String} at 輸入本次執行之時刻
 * @returns {Object} 回傳 { ats:Array(中止之執行之時刻), rows:Array(未完之帳列之鍵), begin:()=>void(第一次寫入前呼叫;重複呼叫只寫一次),
 *   end:(rows)=>void(正常結束時呼叫;rows 為仍未完之帳列之鍵) }
 * @throws {Error} 標記檔存在而讀不到或無法解析時拋出;begin 於寫檔失敗時拋出
 * @example
 * need test in nodejs.
 *
 * const run = openRunOf(`${ledgerFile}.note-apply.json`, at)
 * run.begin()
 * // …寫入…
 * run.end([])
 */
export function openRunOf(file, at) {
    let prior = { ats: [], rows: [] }
    let exists = true
    try {
        const v = JSON.parse(fs.readFileSync(file, 'utf8'))
        if (!isobj(v) || !isarr(v.ats) || !isarr(v.rows)) throw new Error('形狀不符')
        prior = { ats: v.ats, rows: v.rows }
    }
    catch (e) {
        if (e?.code !== 'ENOENT') throw new Error(`未完之執行之標記檔讀不到或無法解析（${file}）：${getErrorMessage(e)}`)
        exists = false
    }
    let begun = false
    const save = (ats, rows) => writeFileAtomic(file, JSON.stringify({ ats, rows }))
    return {
        ats: prior.ats,
        rows: prior.rows,
        begin: () => {
            if (begun) return
            save([...prior.ats, at], prior.rows)
            begun = true
            exists = true
        },
        end: (rows) => {
            if (!exists) return
            try {
                if (rows.length) save([], rows)
                else fs.unlinkSync(file)
            }
            catch {
                // 檔頭【生命週期】:留著者下次多續作一遍
            }
        },
    }
}

export default { rowKeyOf, openRunOf }
