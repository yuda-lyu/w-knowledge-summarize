// noteFile.mjs — 筆記 md 之讀取、改寫(同步、存量處置與其回退、重標與其補寫共用)與新建(摘要落地)之單一實作
//
// 【比對後才寫】讀取與改寫之間有等待(讀原文、讀概念、寫記錄)者,使用者可能已改過該檔;改寫一律經 replaceNoteFile:寫入當下重讀全文,與本次讀到者
//   逐字相同才寫,不同即不寫、由呼叫端列明並留待下一次。比對、記帳與寫入為同一段同步程式,其間沒有等待。
// 【新建不覆寫】摘要落地時同名之檔已存在者(前次寫了 md 而記錄沒有入庫、其後使用者又改過;或使用者自放之檔)一律不覆寫(writeNewNoteFile):
//   沒有筆記記錄指向它 → 同夾改名為 <原檔名>.orphan-<時刻> 保留,再寫新檔;不以 .md 結尾,同步與稽核(皆由記錄之 file 取檔)及只收 .md 之工具都不讀它。
//   有他篇之記錄指向它,或改名失敗(目標已存在、被占用)→ 拋錯,不寫。是否為同一檔由檔案系統判(取其真實路徑;noteFileOwnerOf):Windows 之檔名
//   不分大小寫,比字串會把他篇之檔當成無主而覆寫。人工匯入同用本件(有記錄指向者由匯入端列為已存在而略過)。
// 【讀不到之分流】檔案不存在與暫時讀不到(被占用、權限)分開回報:前者為記錄與檔案不一致,後者下次可能恢復,不得當成沒有。

import fs from 'fs'
import path from 'path'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import { writeFileAtomic, entryExists } from '../core/capturePackage.mjs'
import { parseFrontmatter, writeMd } from '../core/md/md.mjs'

/** 讀取後被改動而未寫入者之說明(各處置之錯誤列、日誌同一字樣) */
export const NOTE_FILE_CHANGED = 'md 於讀取後被改動，未寫入（重新執行即依現況處置）'

/**
 * 讀筆記 md 之全文並解析
 *
 * @param {*} file 輸入 md 路徑(非非空字串者視為不存在)
 * @returns {Object} 回傳 { raw:String|null(全文), md:Object|null({ front, body }), error:Error|null(檔案存在而讀取失敗) };檔案不存在者三者皆 null
 * @example
 * console.log(readNoteFile('./not-exist.md'), readNoteFile(null))
 * // => { raw: null, md: null, error: null } { raw: null, md: null, error: null }
 */
export function readNoteFile(file) {
    if (!isestr(file)) return { raw: null, md: null, error: null }
    let raw
    try {
        raw = fs.readFileSync(file, 'utf8')
    }
    catch (e) {
        return { raw: null, md: null, error: e?.code === 'ENOENT' ? null : e }
    }
    return { raw, md: parseFrontmatter(raw), error: null }
}

/**
 * 改寫既有之筆記 md:現行全文與 base 逐字相同才寫(檔頭【比對後才寫】);全程同步
 *
 * @param {String} file 輸入 md 路徑
 * @param {String} base 輸入本次讀到之全文(readNoteFile 之 raw)
 * @param {String} text 輸入新全文
 * @param {Function} [beforeWrite] 輸入比對相同後、寫入前執行之同步函數(記帳);拋錯者不寫入
 * @returns {Boolean} 回傳是否寫入;全文已與 base 不同(含檔案已不存在)者回 false,檔案不動
 * @throws {Error} 重讀失敗(非不存在)、beforeWrite 拋錯、或原子寫失敗時拋出(檔案皆維持原內容)
 * @example
 * need test in nodejs.
 *
 * const { raw } = readNoteFile(file)
 * if (!replaceNoteFile(file, raw, text)) console.log(NOTE_FILE_CHANGED)
 */
export function replaceNoteFile(file, base, text, beforeWrite) {
    const cur = readNoteFile(file)
    if (cur.error) throw cur.error
    if (cur.raw === null || cur.raw !== base) return false
    if (isfun(beforeWrite)) beforeWrite()
    writeFileAtomic(file, text)
    return true
}

/**
 * 檔案系統上之真實路徑(同一檔之各種寫法得同一值;檔名為磁碟上之大小寫)
 *
 * @param {*} p 輸入路徑
 * @returns {String} 回傳真實路徑;非非空字串、檔案不存在或取不到者回空字串
 */
function realOf(p) {
    if (!isestr(p)) return ''
    try {
        return fs.realpathSync.native(p)
    }
    catch {
        return ''
    }
}

/**
 * 指向某檔之筆記記錄(是否為同一檔由檔案系統判,檔頭【新建不覆寫】)
 *
 * @param {Array} rows 輸入筆記記錄陣列
 * @param {String} file 輸入 md 路徑
 * @returns {Object|undefined} 回傳第一筆指向該檔之記錄;檔案不存在或沒有記錄指向者回 undefined
 * @example
 * console.log(noteFileOwnerOf([{ id: 'n1', file: './package.json' }], 'package.json')?.id, noteFileOwnerOf([], 'package.json'))
 * // => n1 undefined
 */
export function noteFileOwnerOf(rows, file) {
    const real = realOf(file)
    return real ? rows.find((r) => realOf(r?.file) === real) : undefined
}

/**
 * 新建筆記之 md(檔頭【新建不覆寫】)
 *
 * @param {Object} notes 輸入筆記集合(同名之檔已存在時才讀:select)
 * @param {String} file 輸入 md 路徑
 * @param {Object} md 輸入 { front, body }
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.nowIso] 輸入時刻(保留檔之檔名用;未給取現在)
 * @param {Function} [opt.onMoved] 輸入改名後、寫新檔前之同步回呼 ({ from, to })(皆為檔名,不含路徑)
 * @returns {Promise} 回傳 Promise,resolve 回傳 undefined
 * @throws {Error} 有無同名檔讀不到、該檔有他篇筆記之記錄指向、保留檔之檔名已存在、改名或寫檔失敗時拋出(既有之檔皆維持原內容)
 * @example
 * need test in nodejs.
 *
 * await writeNewNoteFile(stores.notes, file, { front, body }, { nowIso, onMoved: ({ from, to }) => console.log(`${from} → ${to}`) })
 */
export async function writeNewNoteFile(notes, file, md, opt = {}) {
    if (entryExists(file, `筆記檔 ${path.basename(file)} `)) {
        const rows = await notes.select()
        // 自此至寫入為一段同步程式:其間沒有等待,新出現之同名檔不會被覆寫
        const owner = noteFileOwnerOf(rows, file)
        const from = path.basename(realOf(file) || file)
        if (owner) throw new Error(`筆記檔 ${from} 屬於筆記 ${owner.id}，不覆寫`)
        const to = `${from}.orphan-${String(opt?.nowIso || new Date().toISOString()).slice(0, 19).replace(/[^0-9T]/g, '')}`
        const dest = path.join(path.dirname(file), to)
        if (entryExists(dest, `筆記檔 ${to} `)) throw new Error(`筆記檔 ${from} 已存在而沒有筆記記錄指向它，欲改名保留為 ${to} 而該檔名亦已存在，不覆寫`)
        fs.renameSync(file, dest)
        if (isfun(opt?.onMoved)) opt.onMoved({ from, to })
    }
    writeMd(file, md.front, md.body)
}

export default { NOTE_FILE_CHANGED, readNoteFile, replaceNoteFile, noteFileOwnerOf, writeNewNoteFile }
