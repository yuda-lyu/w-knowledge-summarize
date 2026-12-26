// strictOpts.mjs — 決定處理範圍、停止條件、批量與寫入目標之選項:給了而無效一律拋錯(內部小件,不列入主入口)
//
// 【為何嚴格】這些鍵給錯時若改用預設,會處理呼叫端沒有要求之範圍(篇數上限給 '1' 而處理全部、指定之 id 不是陣列而處理全部),或使失敗達上限之
//   處置永不發生。故給了而無效即拋,且於任何讀寫與任何 AI 呼叫之前判定;未給(undefined、null)才用預設。整數收數字字串('5' 即 5)。
// 【空陣列】選取之鍵(ids、stds、only 等)之空陣列＝一項都不選,未給才是全部——篩選後恰為空者交入時,不得變成處理全部。
// 【不認得之鍵】會讀寫資料之入口交其可用鍵(strictReader 之 keys):鍵名打錯者正名鍵維持預設,同樣是處理沒有要求之範圍,故亦拋。
// 【判定取 wsemi】整數、數值、列舉、路徑與自訂檢測皆經 getOptReader 之嚴格讀取(rd.strict…),陣列元素經 chkValues,不另寫一份;本檔只固定
//   各種類之說明字樣與「陣列之元素為非空字串」「狀態名覆寫」兩種組合。訊息為「invalid <名稱>: must be <種類>」,不含傳入之值。
// 【同一鍵兩處可給】設定(settings.summarize…)與子階段之 opt 皆可給之鍵,兩處同一判準(settingsReader 之名稱為設定路徑)。設定經
//   resolveSummarizeSettings 解析者本已檢核;未經解析而直接給入之設定於此判定。開關亦同(enabledOf):'true' 等給錯者不得當成關閉。
// 【設定逐節判】設定路徑上任一節給了而非一般物件即拋並指出該節(settingsSection):只驗末節者,上層給錯時末節為未給,整段之上限即退回預設。

import getOptReader from 'wsemi/src/getOptReader.mjs'
import chkValues from 'wsemi/src/chkValues.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import { checkKeys } from './capturePackage.mjs'

/** 批數、篇數、次數之上限類整數:1 起(上限同 wsemi 之 count) */
const COUNT_MIN1 = Object.freeze({ use: 'count', min: 1 })

/** 可為 0 之整數(0＝本輪不做) */
const COUNT_MIN0 = Object.freeze({ use: 'count', min: 0 })

/** 狀態名覆寫可給之鍵(預篩只用 pending;平鋪於摘要物件之 statuses 兩段共用) */
const STATUS_KEYS = Object.freeze(['pending', 'failed'])

/**
 * 選項讀取器:opt 未給(undefined、null)視為無選項,給了而非一般物件即拋(否則全部之鍵皆視為未給,範圍退回預設)
 *
 * @param {String} fn 輸入函數名
 * @param {*} opt 輸入選項
 * @param {String} [name='opt'] 輸入訊息中代表該物件之名稱
 * @param {Array} [keys] 輸入可用鍵;給了則含其他鍵(值為 undefined 者亦算)即拋，未給不檢
 * @returns {Function} 回傳 wsemi getOptReader 之讀取函數
 * @throws {Error} opt 給了而非一般物件、或給了 keys 而含不認得之鍵時拋出
 * @example
 * try { strictReader('f', { limits: 1 }, 'opt', ['limit', 'ids']) } catch (e) { console.log(e.message) }
 * // => f 之 opt 含不認得之鍵：limits（可用：limit、ids）
 */
export function strictReader(fn, opt, name = 'opt', keys) {
    const rd = getOptReader(`w-knowledge-summarize ${fn}`, opt, { name }).assertOpt()
    if (keys) checkKeys(opt, keys, `${fn} 之 ${name}`)
    return rd
}

/**
 * 設定之某一節(檔頭【設定逐節判】):自 settings 起逐節驗,任一節未給(undefined、null)回 undefined
 *
 * @param {String} fn 輸入函數名
 * @param {*} settings 輸入設定(resolveSummarizeSettings 之產物或未經解析之同形物件)
 * @param {String} at 輸入該節之路徑,如 'summarize.triage'
 * @returns {Object|undefined} 回傳該節物件或 undefined
 * @throws {Error} settings 或路徑上任一節給了而非一般物件時拋出(訊息之名稱為該節之路徑)
 * @example
 * console.log(settingsSection('f', { summarize: { triage: { rounds: 2 } } }, 'summarize.triage'), settingsSection('f', { summarize: null }, 'summarize.triage'))
 * // => { rounds: 2 } undefined
 *
 * try { settingsSection('f', { summarize: 'x' }, 'summarize.triage') } catch (e) { console.log(e.message) }
 * // => invalid settings.summarize: must be a readable object
 */
export function settingsSection(fn, settings, at) {
    strictReader(fn, settings, 'settings')
    let v = settings
    let name = 'settings'
    for (const k of at.split('.')) {
        v = v?.[k]
        name = `${name}.${k}`
        strictReader(fn, v, name)
    }
    return v ?? undefined
}

/**
 * 設定某一節之讀取器(名稱為設定路徑:訊息如「invalid settings.summarize.triage.maxTries: …」);該節未給視為無此節之鍵
 *
 * @param {String} fn 輸入函數名
 * @param {*} settings 輸入設定(resolveSummarizeSettings 之產物或未經解析之同形物件)
 * @param {String} at 輸入該節之路徑,如 'summarize.triage'
 * @returns {Function} 回傳 wsemi getOptReader 之讀取函數
 * @throws {Error} settings 或路徑上任一節給了而非一般物件時拋出
 * @example
 * const rs = settingsReader('f', { summarize: { triage: { maxTries: '3', rounds: 'abc' } } }, 'summarize.triage')
 * console.log(countOf(rs, 'maxTries', 2), countOf(rs, 'docsPerCall', 10))
 * // => 3 10
 *
 * try { countOf(rs, 'rounds', 1, 0) } catch (e) { console.log(e.message) }
 * // => invalid settings.summarize.triage.rounds: must be a non-negative integer
 */
export function settingsReader(fn, settings, at) {
    return strictReader(fn, settingsSection(fn, settings, at), `settings.${at}`)
}

/**
 * 設定某一節之開關(該節之 enabled):未給為 false
 *
 * @param {String} fn 輸入函數名
 * @param {*} settings 輸入設定
 * @param {String} at 輸入該節之路徑,如 'summarize.triage'
 * @returns {Boolean} 回傳是否開啟
 * @throws {Error} enabled 給了而非布林、或路徑上任一節給了而非一般物件時拋出
 * @example
 * console.log(enabledOf('f', { summarize: { triage: { enabled: true } } }, 'summarize.triage'), enabledOf('f', {}, 'summarize.triage'))
 * // => true false
 *
 * try { enabledOf('f', { summarize: { triage: { enabled: 'true' } } }, 'summarize.triage') } catch (e) { console.log(e.message) }
 * // => invalid settings.summarize.triage.enabled: must be a boolean
 */
export function enabledOf(fn, settings, at) {
    return boolOf(settingsReader(fn, settings, at), 'enabled', false)
}

/**
 * 整數(收數字字串);未給取 def
 *
 * @param {Function} rd 輸入 strictReader 之產物
 * @param {String} key 輸入鍵名
 * @param {*} def 輸入未給時之值
 * @param {Integer} [min=1] 輸入下限(0 或 1)
 * @returns {*} 回傳整數或 def
 * @throws {Error} 給了而非該範圍之整數時拋出
 * @example
 * const rd = strictReader('f', { limit: '2', batch: 0 })
 * console.log(countOf(rd, 'limit', Infinity), countOf(rd, 'none', 9), countOf(rd, 'batch', 1, 0))
 * // => 2 9 0
 *
 * try { countOf(rd, 'batch', 1) } catch (e) { console.log(e.message) }
 * // => invalid opt.batch: must be a positive integer
 */
export function countOf(rd, key, def, min = 1) {
    return min === 0
        ? rd.strictInt(key, def, COUNT_MIN0, 'a non-negative integer')
        : rd.strictInt(key, def, COUNT_MIN1, 'a positive integer')
}

/**
 * 布林;未給取 def
 *
 * @param {Function} rd 輸入 strictReader 之產物
 * @param {String} key 輸入鍵名
 * @param {*} def 輸入未給時之值
 * @returns {*} 回傳布林或 def
 * @throws {Error} 給了而非布林時拋出
 */
export function boolOf(rd, key, def) {
    return rd.strict(key, def, isbol, 'a boolean')
}

/**
 * 函數;未給回 null
 *
 * @param {Function} rd 輸入 strictReader 之產物
 * @param {String} key 輸入鍵名
 * @returns {Function|null} 回傳函數或 null
 * @throws {Error} 給了而非函數時拋出
 */
export function funOf(rd, key) {
    return rd.strict(key, null, isfun, 'a function')
}

/**
 * 非空字串之陣列(id、標準 id、線索型別);未給回 undefined(＝全部或預設)。空陣列為有效值,＝一項都不選(檔頭【空陣列】)
 *
 * @param {Function} rd 輸入 strictReader 之產物
 * @param {String} key 輸入鍵名
 * @param {String} [name='opt'] 輸入訊息中代表該物件之名稱(同 strictReader)
 * @returns {Array|undefined} 回傳新陣列或 undefined
 * @throws {Error} 給了而非陣列、或元素非非空字串時拋出(訊息帶索引)
 * @example
 * const rd = strictReader('f', { ids: ['a', 1], only: 'SS3', stds: ['SS3'] })
 * console.log(strListOf(rd, 'stds'), strListOf(rd, 'none'))
 * // => [ 'SS3' ] undefined
 *
 * for (const k of ['ids', 'only']) try { strListOf(rd, k) } catch (e) { console.log(e.message) }
 * // => invalid opt.ids[1]: must be a non-empty string
 * // => invalid opt.only: must be an array
 */
export function strListOf(rd, key, name = 'opt') {
    if (rd.status(key) === 'absent') return undefined
    const r = chkValues(rd.read(key), 'S1', `${name}.${key}`)
    if (!r.ok) throw new Error(r.msg)
    return r.vs
}

/**
 * 狀態名覆寫 { pending, failed }:未給之鍵不列入回傳(呼叫端併於預設之後)
 *
 * @param {Function} rd 輸入 strictReader 之產物(讀其 statuses)
 * @returns {Object} 回傳只含所給之鍵之物件
 * @throws {Error} 給了而非物件、含不認得之鍵、或值非非空字串時拋出
 * @example
 * console.log(statusesOf(strictReader('f', { statuses: { pending: 'todo', failed: null } })))
 * // => { pending: 'todo' }
 */
export function statusesOf(rd) {
    const s = rd.strict('statuses', null, isobj, 'an object')
    if (s === null) return {}
    checkKeys(s, STATUS_KEYS, 'opt.statuses')
    const rs = strictReader('statuses', s, 'opt.statuses')
    const out = {}
    for (const k of STATUS_KEYS) {
        const v = rs.strict(k, null, isestr, 'a non-empty string')
        if (v !== null) out[k] = v
    }
    return out
}

export default { strictReader, settingsSection, settingsReader, enabledOf, countOf, boolOf, funOf, strListOf, statusesOf }
