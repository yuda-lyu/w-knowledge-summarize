// md.mjs — 知識 md 的 frontmatter 讀寫與組裝（泛用件）
//
// frontmatter 只用「純量 + 一維字串陣列」兩種型別，並自行序列化／解析，
// 不引入 YAML 套件：知識檔要能被任何工具（含 AI、grep、編輯器）穩定讀取，
// 型別越少越不會出現「寫得出來卻解析不回去」的不對稱。

import fs from 'fs'
import isobj from 'wsemi/src/isobj.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import strOneline from 'wsemi/src/strOneline.mjs'
import { writeFileAtomic } from '../capturePackage.mjs'
import { sectionsOf, valueLineOf } from './sections.mjs'

/** 換行類字元:\r\n、單獨 \r、\n、U+2028、U+2029(後兩者以碼位組 RegExp,避免編輯器把跳脫序列存成實體字元而使正則字面值失效) */
const LINE_BREAKS = new RegExp(`\\r\\n|[\\r\\n${String.fromCharCode(0x2028, 0x2029)}]`, 'g')

/**
 * frontmatter 值轉為雙引號包覆字串(跳脫反斜線與雙引號,換行類字元壓成空格)
 *
 * 換行類字元含單獨之 \r 與 U+2028／U+2029:若只壓 \r?\n,單獨 \r 寫得出、解析端 `.*` 又不跨這些字元 →
 * 該鍵解析不回,下次以 {...md.front} 重寫時永久消失(來源資料確有單獨 CR)
 *
 * @param {*} s 輸入任意值，null／undefined 視為空字串，其餘轉字串
 * @returns {String} 回傳雙引號包覆之字串(內容已跳脫)
 */
function quote(s) {
    return `"${String(s ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(LINE_BREAKS, ' ')}"`
}

/**
 * 去除 frontmatter 值兩側之雙引號並還原跳脫字元;非雙引號包覆之字串原樣回傳(去頭尾空白)
 *
 * @param {*} s 輸入任意值，null／undefined 視為空字串，其餘轉字串
 * @returns {String} 回傳還原後字串
 */
function unquote(s) {
    const t = String(s ?? '').trim()
    if (t.startsWith('"') && t.endsWith('"')) {
        return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    }
    return t
}

/**
 * 組出 frontmatter 區塊字串(--- 包夾之 key: value 清單);陣列值以雙引號逗號分隔清單呈現,數字／布林原樣,其餘字串加雙引號
 *
 * @param {Object} front 輸入 frontmatter 物件，非物件視為{}；值為 undefined／null 之鍵略過不輸出
 * @returns {String} 回傳 frontmatter 區塊字串(含首尾 --- 行)
 * @example
 * console.log(renderFrontmatter({ title: 'T', tags: ['a', 'b'], n: 3, ok: true }))
 * // => ---
 * //    title: "T"
 * //    tags: ["a", "b"]
 * //    n: 3
 * //    ok: true
 * //    ---
 */
export function renderFrontmatter(front) {

    //check
    if (!isobj(front)) {
        front = {}
    }

    const lines = ['---']
    for (const [k, v] of Object.entries(front)) {
        if (v === undefined || v === null) continue
        if (Array.isArray(v)) {
            lines.push(`${k}: [${v.map((x) => quote(x)).join(', ')}]`)
        }
        else if (typeof v === 'number' || typeof v === 'boolean') {
            lines.push(`${k}: ${v}`)
        }
        else {
            lines.push(`${k}: ${quote(v)}`)
        }
    }
    lines.push('---')
    return lines.join('\n')
}

/**
 * 解析 md 檔頭之 frontmatter 區塊(--- 包夾),還原純量與一維字串陣列;無 frontmatter 區塊時回空 front、原文全文為 body
 *
 * @param {*} text 輸入 md 檔案全文，null／undefined 視為空字串
 * @returns {Object} 回傳 { front:Object, body:String }
 * @example
 * const { front, body } = parseFrontmatter('---\ntitle: "T"\ntags: ["a", "b"]\n---\n\n內文')
 * console.log(front, JSON.stringify(body))
 * // => { title: 'T', tags: [ 'a', 'b' ] } "\n內文"
 *
 * const { front: f2, body: b2 } = parseFrontmatter('no frontmatter here')
 * console.log(f2, JSON.stringify(b2))
 * // => {} "no frontmatter here"
 */
export function parseFrontmatter(text) {
    const m = String(text || '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
    if (!m) return { front: {}, body: String(text || '') }
    const front = {}
    for (const line of m[1].split(/\r?\n/)) {
        // 值以 [\s\S] 取到行尾:`.` 不跨 \r／U+2028／U+2029,含這些字元之既有值會整鍵解析不回(見 quote)
        const kv = line.match(/^([A-Za-z0-9_]+):\s*([\s\S]*)$/)
        if (!kv) continue
        const [, k, rawV] = kv
        const v = rawV.trim()
        if (v.startsWith('[') && v.endsWith(']')) {
            // 逐一抓出被雙引號包住的元素（允許 \" 轉義）；用切割字串的做法會被含逗號的元素咬到
            const inner = v.slice(1, -1)
            front[k] = [...inner.matchAll(/"((?:[^"\\]|\\.)*)"/g)]
                .map((mm) => mm[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\'))
        }
        else if (v === 'true' || v === 'false') {
            front[k] = v === 'true'
        }
        else if (/^-?\d+(\.\d+)?$/.test(v)) {
            front[k] = Number(v)
        }
        else {
            front[k] = unquote(v)
        }
    }
    return { front, body: m[2] }
}

/**
 * 寫入 md 檔(frontmatter ＋ 空行 ＋ 本文),自動建立父目錄
 *
 * body 非字串視為空字串(以 String(body) 轉換時,body 為 undefined 會把字面 'undefined' 寫進筆記)
 * 原子寫(暫存檔＋rename;rename 被暫時占用時退回直接覆寫):筆記 md 是正文唯一副本(記錄只存 300 字之一句話重點),
 *   直接覆寫中途被砍即毀損正文
 *
 * @param {String} file 輸入 md 檔案路徑字串
 * @param {Object} front 輸入 frontmatter 物件，非物件視為{}
 * @param {*} body 輸入本文，非字串視為''
 * @returns {String} 回傳寫入之 file 路徑(原樣回傳輸入)
 * @throws {Error} file 非有效字串時拋出
 * @example
 * need test in nodejs.
 *
 * writeMd('./tmp/note.md', { title: 'T' }, '# 內容')
 */
export function writeMd(file, front, body) {

    //check
    if (!isestr(file)) {
        throw new Error('writeMd 需要 file（檔案路徑字串）')
    }
    if (!isobj(front)) {
        front = {}
    }
    if (!isstr(body)) {
        body = ''
    }

    writeFileAtomic(file, mdText(front, body), { fallbackOverwrite: true })
    return file
}

/**
 * 組 md 全文(frontmatter＋本文),與 writeMd 寫出者逐字相同(供寫前計算雜湊,如核心 md 之手改偵測)
 *
 * @param {Object} front 輸入 frontmatter 物件，非物件視為{}
 * @param {*} body 輸入本文，非字串視為''
 * @returns {String} 回傳 md 全文字串
 * @example
 * console.log(JSON.stringify(mdText({ title: 'T' }, '# 內容')))
 * // => "---\ntitle: \"T\"\n---\n\n# 內容\n"
 */
export function mdText(front, body) {
    if (!isobj(front)) front = {}
    if (!isstr(body)) body = ''
    return `${renderFrontmatter(front)}\n\n${body.trim()}\n`
}

/**
 * 讀 md 檔並解析 frontmatter;file 非有效字串、讀取失敗或解析拋錯皆回 null(維持「失敗回 null」語意)
 *
 * @param {String} file 輸入 md 檔案路徑字串
 * @returns {Object|null} 回傳 { front, body }，失敗時回傳 null
 * @example
 * need test in nodejs.
 *
 * console.log(readMd('./not-exist.md'))
 * // => null
 */
export function readMd(file) {

    //check
    if (!isestr(file)) {
        return null
    }

    try {
        return parseFrontmatter(fs.readFileSync(file, 'utf8'))
    }
    catch {
        return null
    }
}

/**
 * 以 md 章節組裝：section('標題', 內容) → '## 標題\n\n內容' 或空字串(內容為陣列時逐項轉為 - 開頭清單,過濾空白項)
 *
 * 【陣列項一律單行】各項壓成單行(值內換行會造出假章或假清單項)並去掉值首之圍欄(該項會讀不到;sections.mjs 之 valueLineOf),去掉後為空者不寫入;
 *   項內自帶之子清單因此併入該項。字串內容不改寫(可為多行):來自模型或網頁者由呼叫端先壓單行
 *
 * @param {String} title 輸入章節標題字串
 * @param {*} content 輸入章節內容，字串則直接使用(去頭尾空白)，陣列則逐項轉字串、壓成單行、去值首之圍欄、過濾空值後轉為清單，其餘視為空
 * @returns {String} 回傳組好之章節字串，內容為空時回傳空字串(呼叫端可用 .filter(Boolean) 濾掉)
 * @example
 * console.log(JSON.stringify(section('重點', ['a', '', 'b'])))
 * // => "## 重點\n\n- a\n- b"
 *
 * console.log(JSON.stringify(section('重點', ['甲\n## 乙', '~~~js\nfoo()\n~~~', '~~~'])))
 * // => "## 重點\n\n- 甲 ## 乙\n- js foo()"
 *
 * console.log(section('重點', ''))
 * // =>
 */
export function section(title, content) {
    const c = Array.isArray(content)
        ? content.filter((x) => String(x || '').trim()).map((x) => valueLineOf(x)).filter(Boolean).map((x) => `- ${x}`).join('\n')
        : String(content || '').trim()
    if (!c) return ''
    return `## ${title}\n\n${c}`
}

/**
 * 找出 H2 章節「## title」的範圍：自標題起、到下一個 H2 之前(或檔尾)；來源章與下游投影章止於一級標題。找不到回 null。
 *
 * 【為何要「到下一個 H2 為止」】章節操作若一律延伸到檔尾,只在該章節恰為最後一章時正確；
 *   筆記之各章可能由不同階段於不同時機寫入(如摘要之後才由下游追加之章)、先後順序不定,
 *   延伸到檔尾會把後面的章節一起算進來——已存在之章被誤判為「已寫過」而漏寫,或被連同剝掉。
 *
 * 【來源章與投影章止於一級標題】其後由一級標題起之段落不是程式所寫:下游重算投影章時先清舊章,延伸到下一個 H2 會把該段一併刪除。
 * 【切章】經 sections.mjs 之 sectionsOf:程式碼區塊內之 ## 不算章;標題可縮排 1 至 3 格、可有結尾之 #。同名章取第一個。
 * 【章名行容 CRLF】CRLF 檔(如 git core.autocrlf＝true 重新 checkout 之檔)照樣找得到既有章,否則依章名清除再追加者會清不掉舊章、追加出重複章。
 *   本函數不轉換換行:位移對傳入之原字串,呼叫端據以切取。
 *
 * @param {*} body 輸入 md 本文，null／undefined 視為空字串
 * @param {String} title 輸入章節標題字串(不含 ## 前綴)
 * @returns {Object|null} 找到時回傳 { start:Number, end:Number, text:String }(end 為下一段之前的換行位置,不含；text 即原字串之該段)；找不到回傳 null
 * @example
 * const body = '前言\n\n## 甲\n\n內容甲\n\n## 乙\n\n內容乙'
 * console.log(sectionOf(body, '甲'))
 * // => { start: 4, end: 14, text: '## 甲\n\n內容甲\n' }
 *
 * console.log(sectionOf('```\n## 甲\n```\n\n  ## 甲 ##\n\n真', '甲'))
 * // => { start: 14, end: 26, text: '  ## 甲 ##\n\n真' }
 *
 * console.log(sectionOf('無此章節', '甲'))
 * // => null
 */
export function sectionOf(body, title) {
    const s = sectionsOf(body).find((x) => x.level === 2 && x.title === title)
    return s ? { start: s.start, end: s.end, text: s.text } : null
}

/**
 * 移除 H2 章節「## title」(僅該章,不動其後章節),回傳整理過空行的正文(下游重算其投影章時先清舊章)；章之範圍同 sectionOf:
 *   移除來源章或投影章時,其後由一級標題起之段落保留
 *
 * @param {*} body 輸入 md 本文，null／undefined 視為空字串
 * @param {String} title 輸入章節標題字串(不含 ## 前綴)
 * @returns {String} 回傳移除該章節後之正文(該章不存在時回傳去尾空白後之原文)
 * @example
 * const body = '前言\n\n## 甲\n\n內容甲\n\n## 乙\n\n內容乙'
 * console.log(JSON.stringify(dropSection(body, '甲')))
 * // => "前言\n\n## 乙\n\n內容乙"
 *
 * console.log(JSON.stringify(dropSection('## 來源\n\n- x\n\n# 附錄\n\n文', '來源')))
 * // => "# 附錄\n\n文"
 */
export function dropSection(body, title) {
    const src = String(body || '')
    const sec = sectionOf(src, title)
    if (!sec) return src.trimEnd()
    const head = src.slice(0, sec.start).trimEnd()
    const tail = src.slice(sec.end).replace(/^\n+/, '').trimEnd()
    return [head, tail].filter(Boolean).join('\n\n')
}

/** 筆記 md 之「一句話重點」章名(domain/noteDomain.renderNoteBody 產出;內容同步與下游皆以 summaryTextOf 讀回) */
export const SUMMARY_SECTION = '一句話重點'

/**
 * 讀回筆記 md 之「一句話重點」全文(單一實作:摘要之內容同步欄位,及下游工作讀取筆記重點全文;記錄之 summary 有 300 字上限,不足以代表全文)
 *
 * @param {Object} md 輸入 readMd 之產物 { front, body }
 * @returns {String|null} 回傳全文(CRLF 轉 LF、去章名行、空白類字元壓成單一空白);md 無效或無此章回 null
 * @example
 * console.log(summaryTextOf({ front: {}, body: '# T\n\n## 一句話重點\n\n第一行\n第二行\n\n## 核心知識\n\n- k' }))
 * // => 第一行 第二行
 */
export function summaryTextOf(md) {
    if (!isobj(md)) return null
    const sec = sectionOf(String(md.body || '').replace(/\r\n/g, '\n'), SUMMARY_SECTION)
    if (!sec) return null
    return strOneline(sec.text.replace(/^[^\n]*\n?/, ''))
}

export default { renderFrontmatter, parseFrontmatter, writeMd, mdText, readMd, section, sectionOf, dropSection, SUMMARY_SECTION, summaryTextOf }
