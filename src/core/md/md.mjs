// md.mjs — 知識 md 的 frontmatter 讀寫與組裝（泛用件）
//
// frontmatter 只用「純量 + 一維字串陣列」兩種型別，並自行序列化／解析，
// 不引入 YAML 套件：知識檔要能被任何工具（含 AI、grep、編輯器）穩定讀取，
// 型別越少越不會出現「寫得出來卻解析不回去」的不對稱。

import fs from 'fs'
import isobj from 'wsemi/src/isobj.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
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
        lines.push(frontLineOf(k, v))
    }
    lines.push('---')
    return lines.join('\n')
}

/**
 * frontmatter 一鍵之列:陣列為雙引號逗號分隔清單,數字／布林原樣,其餘字串加雙引號
 *
 * @param {String} k 輸入鍵
 * @param {*} v 輸入值(非 undefined／null)
 * @returns {String} 回傳該列文字
 */
function frontLineOf(k, v) {
    if (isarr(v)) return `${k}: [${v.map((x) => quote(x)).join(', ')}]`
    if (typeof v === 'number' || typeof v === 'boolean') return `${k}: ${v}`
    return `${k}: ${quote(v)}`
}

/** 檔首之 BOM(U+FEFF;連續者一併;以碼位組 RegExp,理由同 LINE_BREAKS) */
const LEAD_BOM = new RegExp(`^${String.fromCharCode(0xFEFF)}+`)

/** 屬性區塊:首列為 ---,終止列為整列之 ---(其後只許空白);「---文字」不是終止列 */
const FRONT_BLOCK = /^---\r?\n([\s\S]*?)\r?\n---[^\S\r\n]*(?:\r?\n([\s\S]*))?$/

/** 屬性區塊之一列「鍵: 值」(本檔所讀之鍵:英數與底線);值以 [\s\S] 取到行尾:`.` 不跨 \r／U+2028／U+2029,含這些字元之既有值會整鍵解析不回(見 quote) */
const FRONT_LINE = /^([A-Za-z0-9_]+):\s*([\s\S]*)$/

/** 屬性區塊中承上一鍵之列:縮排者,與寫在行首之清單項(YAML 允許清單與其鍵同一縮排) */
const FRONT_CONT = /^(?:[^\S\r\n]|-(?:\s|$))/

/** 不讀之鍵:賦值於一般物件即改其原型,不成為鍵 */
const FRONT_SKIP = '__proto__'

/** 一維字串陣列之元素(雙引號包住,允許跳脫) */
const FRONT_ITEM = /"((?:[^"\\]|\\.)*)"/g

/** 筆記 md 中值須為一維字串陣列之鍵 */
const FRONT_ARRAY_KEYS = Object.freeze(['concepts', 'caveats'])

/**
 * 解析 md 檔頭之 frontmatter 區塊(--- 包夾),還原純量與一維字串陣列;無 frontmatter 區塊時回空 front、原文全文為 body
 *
 * 檔首之 BOM(U+FEFF;部分編輯器存 UTF-8 時所加)先去除,front 與 body 皆不含之:留著即認不出區塊。其他位置之 U+FEFF 不動
 *
 * 終止列須為整列之 ---(其後只許空白):「---文字」不算,否則其後之鍵與真正之終止列會落入本文。陣列之元素須以雙引號包住;方括號內另有其他文字者
 *   (如 [甲, 乙])不是可讀之陣列,回原字串——當成空陣列即等於清空該鍵
 *
 * front 只含英數與底線之鍵之單行值;其餘列(中文或含連字號之鍵、分行之清單、註解)不列入 front,改寫既有檔時以 rewriteMdText 逐列保留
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
 *
 * console.log(parseFrontmatter('---\ntags: [a, b]\nnote: ""\n---附註\nn: 1\n---\n文').front)
 * // => { tags: '[a, b]', note: '', n: 1 }
 */
export function parseFrontmatter(text) {
    const s = String(text || '').replace(LEAD_BOM, '')
    const m = s.match(FRONT_BLOCK)
    if (!m) return { front: {}, body: s }
    const front = {}
    for (const line of m[1].split(/\r?\n/)) {
        const kv = line.match(FRONT_LINE)
        if (!kv || kv[1] === FRONT_SKIP) continue
        const [, k, rawV] = kv
        const v = rawV.trim()
        const inner = v.startsWith('[') && v.endsWith(']') && v.length > 1 ? v.slice(1, -1) : null
        if (inner !== null && /^[\s,]*$/.test(inner.replace(FRONT_ITEM, ''))) {
            // 逐一抓出被雙引號包住的元素（允許 \" 轉義）；用切割字串的做法會被含逗號的元素咬到
            front[k] = [...inner.matchAll(FRONT_ITEM)]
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
    return { front, body: m[2] ?? '' }
}

/**
 * 筆記 md 之屬性區塊(frontmatter)是否可信:寫回 md 或以 md 之標題、概念覆寫記錄之前先查,有問題者該篇略過並列明——
 *   解析不出區塊時 front 為空,照寫即以空值清掉記錄之標題與概念,並在原內容前再加一段區塊
 *
 * 只供有屬性區塊之筆記 md(本套件寫出者恆有,至少有 title);一般文字檔之 front 為空屬正常,不必查
 * 本文起首之分隔線(「---」)不算區塊,其內有行首 title 鍵者才算;title 有鍵而值為空者屬使用者之編修,不在此列
 * 概念(concepts)、限制(caveats)有列而讀不成陣列者(分行之清單、元素未以雙引號包住等)同屬有問題:照寫即以空陣列清掉;寫成 [] 者為清空
 *
 * @param {Object} md 輸入 readMd 或 parseFrontmatter 之產物 { front, body }
 * @returns {String} 回傳問題之說明;可信時回空字串
 * @example
 * console.log(JSON.stringify(mdFrontProblemOf(parseFrontmatter('---\ntitle: "T"\n---\n\n內文'))))
 * // => ""
 *
 * console.log(mdFrontProblemOf(parseFrontmatter('內文')))
 * // => 讀不到屬性區塊
 *
 * console.log(mdFrontProblemOf(parseFrontmatter('---\ncategory: "甲"\n---\n\n---\ntitle: "T"\n---\n\n內文')))
 * // => 本文起首另有一段屬性區塊
 *
 * console.log(mdFrontProblemOf(parseFrontmatter('---\ntitle: "T"\nconcepts:\n  - 甲\n---\n\n內文')))
 * // => 屬性區塊之 concepts 讀不成陣列（須為 ["甲", "乙"] 之形式）
 */
export function mdFrontProblemOf(md) {
    if (!isobj(md)) return '讀不到 md'
    const front = isobj(md.front) ? md.front : {}
    if (!Object.keys(front).length) return '讀不到屬性區塊'
    if (Object.hasOwn(parseFrontmatter(String(md.body ?? '').trimStart()).front, 'title')) return '本文起首另有一段屬性區塊'
    if (!Object.hasOwn(front, 'title')) return '屬性區塊沒有標題（title）'
    const bad = FRONT_ARRAY_KEYS.filter((k) => Object.hasOwn(front, k) && !isarr(front[k]))
    if (bad.length) return `屬性區塊之 ${bad.join('、')} 讀不成陣列（須為 ["甲", "乙"] 之形式）`
    return ''
}

/**
 * 寫入 md 檔(frontmatter ＋ 空行 ＋ 本文),自動建立父目錄
 *
 * body 非字串視為空字串(以 String(body) 轉換時,body 為 undefined 會把字面 'undefined' 寫進筆記)
 * 原子寫(暫存檔＋rename;rename 被暫時占用時短重試,仍占用即拋):筆記 md 是正文唯一副本(記錄只存 300 字之一句話重點),
 *   直接覆寫中途被砍即毀損正文。改寫既有之筆記 md 一律經 stores/noteFile 之 replaceNoteFile(比對後才寫),本函數供建立新檔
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

    writeFileAtomic(file, mdText(front, body))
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
 * 改寫既有 md 之全文:屬性區塊只重寫值有變之鍵,其餘各列逐字保留(parseFrontmatter 不讀之列亦然——中文或含連字號之鍵、分行之清單、註解、空行)
 *
 * 改寫既有之筆記 md 一律以本函數組出:mdText 只寫 front 所含之鍵,使用者或他工具所加而本套件不讀之屬性即遺失,未加引號之清單([a, b])亦成為字串
 *
 * - 值未變(解析後相同)之鍵:其列與承接之列(縮排者、清單項)原樣,不重新加引號;值內有單獨之 \r、U+2028、U+2029 者仍重寫(同 mdText 壓成空格)
 * - 值有變之鍵:於原位重寫為一列,原承接之列屬舊值而去除;同鍵重複者只留一列。front 中沒有(或為 undefined／null)之鍵:去除;原文沒有之鍵:加於最後
 * - 換行同 mdText 一律為 \n,檔首之 BOM 去除;本文之寫法同 mdText。原文讀不到屬性區塊者即 mdText
 *
 * @param {*} raw 輸入原全文(readNoteFile 之 raw)
 * @param {Object} front 輸入新 frontmatter 物件(由原文之 parseFrontmatter 產物改出)，非物件視為{}
 * @param {*} body 輸入新本文，非字串視為''
 * @returns {String} 回傳新全文
 * @example
 * const raw = '---\ntitle: 舊\n標籤: 甲\nrelated: [a, b]\naliases:\n  - x\n# 註解\n---\n\n內文\n'
 * const { front, body } = parseFrontmatter(raw)
 * console.log(rewriteMdText(raw, { ...front, title: '新', stage: 'x' }, body))
 * // => ---
 * //    title: "新"
 * //    標籤: 甲
 * //    related: [a, b]
 * //    aliases:
 * //      - x
 * //    # 註解
 * //    stage: "x"
 * //    ---
 * //
 * //    內文
 */
export function rewriteMdText(raw, front, body) {
    const s = String(raw ?? '').replace(LEAD_BOM, '')
    const m = s.match(FRONT_BLOCK)
    if (!m || !isobj(front)) return mdText(front, body)
    const cur = parseFrontmatter(s).front
    const segs = []
    for (const line of m[1].split(/\r?\n/)) {
        if (segs.length && FRONT_CONT.test(line)) {
            segs.at(-1).lines.push(line)
            continue
        }
        const k = FRONT_LINE.exec(line)?.[1] ?? ''
        segs.push({ key: k === FRONT_SKIP ? '' : k, lines: [line] })
    }
    const has = (k) => Object.hasOwn(front, k) && front[k] !== undefined && front[k] !== null
    const lastOf = new Map(segs.map((x, i) => [x.key, i]))
    const lines = segs.flatMap((x, i) => {
        if (!x.key) return x.lines
        if (!has(x.key)) return []
        if (JSON.stringify(front[x.key]) === JSON.stringify(cur[x.key]) && x.lines.every((l) => l === l.replace(LINE_BREAKS, ' '))) return x.lines
        return lastOf.get(x.key) === i ? [frontLineOf(x.key, front[x.key])] : []
    })
    for (const k of Object.keys(front)) if (has(k) && !lastOf.has(k)) lines.push(frontLineOf(k, front[k]))
    return `${['---', ...lines, '---'].join('\n')}\n\n${isstr(body) ? body.trim() : ''}\n`
}

/**
 * 讀 md 檔並解析 frontmatter;file 非有效字串、讀取失敗或解析拋錯皆回 null(維持「失敗回 null」語意)
 *
 * 檔首之 BOM 去除(同 parseFrontmatter),故以回傳之 front、body 寫回者不帶 BOM;解析不出屬性區塊者 front 為空,寫回前以 mdFrontProblemOf 查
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
    const c = isarr(content)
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

export default { renderFrontmatter, parseFrontmatter, mdFrontProblemOf, writeMd, mdText, rewriteMdText, readMd, section, sectionOf, dropSection, SUMMARY_SECTION, summaryTextOf }
