// sections.mjs — 筆記 md 之切章、讀清單項與寫入值之單行化(內部檔:不列入主入口,公開之讀寫函數在 md／noteContent)
//
// 【單一實作】章之切開與清單項之判定只在本檔(wsemi 之 mdGetSections:程式碼區塊內之 # 不算標題、標題可縮排 1 至 3 格、可有結尾之 #);
//   sectionOf、noteContentText、sectionItemsOf、mapContentSections 與存量處置之帳列單位皆取 sectionsOf／listItemsOf,不各切一次。
// 【章之範圍】內容章延伸到下一個二級標題(其間之一級標題段屬該章);來源章與下游投影章止於一級標題——其後之段落不是投影之內容,
//   重算投影章(先刪舊章)時不得一併刪除。來源章之後者另標 afterSource:原文標題含換行加「# 」之舊筆記,來源章之其餘欄位行落在該段。
// 【程式寫入之章讀不到】沒有關閉之圍欄與其後之圍欄配對,其間之來源章、投影章因此落在程式碼區塊內而併入前一章(sourceLostOf 逐章判之):內容章與程式寫入之行
//   分不開,檢定標準之存量修正不動其本文。
// 【寫入之值】模型與網頁之值含換行即造出假章或假清單項:一律壓成單行再寫。值首之圍欄會使該行成為程式碼區塊之起始(該項讀不到),
//   一句話重點以 # 起首者成為標題,故去掉;行內程式碼(三個反引號而其後另有反引號)不是圍欄,照寫。
// 【章名】PROJECTION_SECTION_TITLES、NON_CONTENT_SECTIONS 定義於此、由 noteContent 轉出:md 與 noteContent 皆用之,放在兩者之一會互相引用。

import mdGetSections from 'wsemi/src/mdGetSections.mjs'
import strOneline from 'wsemi/src/strOneline.mjs'

/** 來源章之章名(noteContent 之 NOTE_SECTION_TITLES.source 取此) */
export const SOURCE_SECTION = '來源'

/** 來源章第一行之欄名(noteContent 之 NOTE_SOURCE_LABELS.originalTitle 取此) */
export const SOURCE_TITLE_LABEL = '原文標題'

/** 下游投影章之章名(跨套件之資料契約:本套件列為非內容章、下游依名寫入與讀取——章名只定義於此,下游取用同一常數) */
export const PROJECTION_SECTION_TITLES = Object.freeze({ relations: '關聯', conflicts: '⚠ 衝突與反例' })

/** 非本筆記 AI 內容之章(程式產生之來源章、下游投影章) */
export const NON_CONTENT_SECTIONS = [SOURCE_SECTION, PROJECTION_SECTION_TITLES.relations, PROJECTION_SECTION_TITLES.conflicts]

/** 來源章或投影章讀不到(sourceLostOf)者之說明:存量修正之修不了與檢定之不合格同一字樣 */
export const SOURCE_LOST_DETAIL = '修不了：程式碼區塊未成對，讀不到來源章或下游投影章'

// 程式寫入之章,其標題後第一個非空行之版型:來源章為原文標題行(摘要之 renderNoteBody),投影章為含連結之清單行(下游寫入)
const SOURCE_FIRST_RE = new RegExp(`^- ${SOURCE_TITLE_LABEL}：`)
const PROJECTION_FIRST_RE = /^- .*\[\[/

/** 段是否為某章:二級標題,章名(去頭尾空白,含全形空白)相同或其後接半形空格與註記 */
const isTitled = (s, title) => {
    const t = s.title.trim()
    return s.level === 2 && (t === title || t.startsWith(`${title} `))
}

/**
 * 是否為非內容章(二級標題,章名為 NON_CONTENT_SECTIONS 之一,或其後接半形空格與註記)
 *
 * @param {Object} s 輸入段 { level, title }(sectionsOf 或 mdGetSections 之一段)
 * @returns {Boolean} 回傳是否為來源章或下游投影章
 * @example
 * console.log(isNonContent({ level: 2, title: '來源' }), isNonContent({ level: 2, title: '⚠ 衝突與反例 (3)' }))
 * // => true true
 *
 * console.log(isNonContent({ level: 1, title: '來源' }), isNonContent({ level: 2, title: '來源說明' }))
 * // => false false
 */
export const isNonContent = (s) => NON_CONTENT_SECTIONS.some((t) => isTitled(s, t))

/**
 * 筆記本文切成依序相接之段(章名去頭尾空白,含全形空白:模型與使用者之標題行常帶之,而 mdGetSections 只去半形空白與 Tab):內容章延伸到下一個二級標題(併入其間之一級標題段);來源章與投影章止於一級標題,其後自成一段(level 1);
 *   第一個二級標題之前併為一段(level 0、title '')
 *
 * @param {*} body 輸入 md 本文，null／undefined 視為空字串，其餘轉字串(換行不轉換：位移對原字串)
 * @returns {Array} 回傳各段 { level, title, start, end, text, sep }：start、end 為 text 於原字串之起訖(不含 end)；sep 為與下一段之間之換行
 *   (text 不含之，無者為 '')；各段之 text＋sep 依序相接即原文。無內容回 []。level 1 之段另帶 afterSource：前一章為來源章者 true、為投影章者 false。
 *   另帶之 body 為併段前之值，不取用
 * @example
 * const body = '# 太陽\n\n## 核心知識\n\n- 甲\n# 小標\n\n## 來源\n\n- 乙\n# 附錄\n'
 * console.log(sectionsOf(body).map((s) => [s.level, s.title, s.text, s.sep]))
 * // => [
 * //     [ 0, '', '# 太陽\n', '\n' ],
 * //     [ 2, '核心知識', '## 核心知識\n\n- 甲\n# 小標\n', '\n' ],
 * //     [ 2, '來源', '## 來源\n\n- 乙', '\n' ],
 * //     [ 1, '附錄', '# 附錄\n', '' ]
 * // ]
 *
 * console.log(sectionsOf('## 甲\n```\n## 乙\n```\n').map((s) => s.title))
 * // => [ '甲' ]
 */
export function sectionsOf(body) {
    const src = String(body ?? '')
    const out = []
    for (const x of mdGetSections(src)) {
        const s = { ...x, title: x.title.trim() }
        const prev = out[out.length - 1]
        if (!prev && s.level !== 2) out.push({ ...s, level: 0, title: '' })
        else if (s.level === 2) out.push(s)
        else if (isNonContent(prev)) out.push({ ...s, afterSource: isTitled(prev, SOURCE_SECTION) })
        else prev.end = s.end
    }
    return out.map((s, i) => {
        const sep = i < out.length - 1 && src[s.end - 1] === '\n' ? '\n' : ''
        const end = s.end - sep.length
        return { ...s, end, text: src.slice(s.start, end), sep }
    })
}

/**
 * 各段組回本文(篩選或改寫 sectionsOf 之段後接回;末段之後不補換行)
 *
 * @param {Array} ss 輸入段陣列(取 text、sep)
 * @returns {String} 回傳本文
 * @example
 * const ss = sectionsOf('## 甲\n\n- a\n\n## 乙\n\n- b\n')
 * console.log(JSON.stringify(joinSections(ss)))
 * // => "## 甲\n\n- a\n\n## 乙\n\n- b\n"
 *
 * console.log(JSON.stringify(joinSections(ss.filter((s) => s.title !== '乙'))))
 * // => "## 甲\n\n- a\n"
 */
export const joinSections = (ss) => ss.map((s, i) => (i < ss.length - 1 ? s.text + s.sep : s.text)).join('')

/**
 * 本文是否有讀不到之來源章或下游投影章(NON_CONTENT_SECTIONS 逐章判,任一章讀不到即是):切章得不到該章,而本文有單獨讀即為該章標題之行、其後第一個非空行
 *   又合該章之版型(來源章為「- 原文標題：」,投影章為含「[[」之清單行)——該章落在程式碼區塊內(沒有關閉之圍欄與其後之圍欄配對)
 *
 * 已知限制:①另有讀得到之同名章者(如使用者自寫第二個「## 來源」)判為讀得到;②本來沒有該章,而程式碼區塊之內容恰為該章之標題與版型者(如照抄一段筆記),
 *   判為讀不到
 *
 * @param {*} body 輸入 md 本文，null／undefined 視為空字串，其餘轉字串
 * @returns {Boolean} 回傳是否有讀不到之來源章或投影章(本來就沒有該章者為 false)
 * @example
 * const lost = '## 核心知識\n\n- ```js\nfoo()\n```\n\n## 來源\n\n- 原文標題：甲\n\n## 附註\n\n```\nbar()\n```\n'
 * console.log(sourceLostOf(lost), sourceLostOf('## 核心知識\n\n- 甲\n\n## 來源\n\n- 原文標題：甲\n'), sourceLostOf('## 核心知識\n\n- 甲\n'))
 * // => true false false
 *
 * console.log(sourceLostOf('## 來源\n\n- 原文標題：甲\n\n## 附註\n\n- ```js\nfoo()\n```\n\n## ⚠ 衝突與反例\n\n- 與 [[n2]] 乙：理由\n\n```\nbar()\n```\n'))
 * // => true
 */
export function sourceLostOf(body) {
    const src = String(body ?? '')
    const has = (ss, title) => ss.some((s) => isTitled(s, title))
    const got = sectionsOf(src)
    const ls = src.split(/\r\n?|\n/)
    return NON_CONTENT_SECTIONS.some((title) => {
        if (!src.includes(title) || has(got, title)) return false
        const first = title === SOURCE_SECTION ? SOURCE_FIRST_RE : PROJECTION_FIRST_RE
        return ls.some((l, i) => l.includes(title) && has(mdGetSections(l), title) && first.test(ls.slice(i + 1).find((x) => x.trim()) ?? ''))
    })
}

/**
 * 條列項之文字(「- 」或「* 」起首之行,去記號與頭尾空白、略空項;程式碼區塊內之列與以圍欄起首之項不算)
 *
 * 作法:條列行改寫成帶記號之一級標題再由 mdGetSections 讀回,區塊之判定與切章同一份;記號後為圍欄者不改寫,其間空白縮成一個
 *   (否則區塊內改寫後之列縮排不足,提早結束該項)
 * 已知限制:①與圍欄同行之清單記號縮排 2 格以上,或圍欄縮排 4 格以上者,區塊內之列仍讀成清單項;②清單項內之圍欄沒有結尾者,會與其後之圍欄
 *   配對,其間之項讀不到
 *
 * @param {*} text 輸入章之內文，null／undefined 視為空字串，其餘轉字串(換行須為 \n)
 * @returns {Array} 回傳條列項之文字陣列(縮排之子項依序同列)
 * @example
 * console.log(listItemsOf('- 甲\n  - 甲一\n* 乙 \n文\n- \n'))
 * // => [ '甲', '甲一', '乙' ]
 *
 * console.log(listItemsOf('- 甲\n```\n- 例\n```\n- ~~~x\n- 乙'))
 * // => [ '甲', '乙' ]
 *
 * console.log(listItemsOf('- ```x``` 甲'))
 * // => [ '```x``` 甲' ]
 */
export function listItemsOf(text) {
    const mark = String.fromCharCode(0)
    const src = String(text ?? '').split('\n').map((l) => l
        .replace(/^(\s*[-*])\s+(?=`{3,}[^`]*$|~{3})/, '$1 ')
        .replace(/^(\s*)[-*]\s+(?!`{3,}[^`]*$|~{3})/, (m, sp) => `${' '.repeat(sp.includes('\t') ? 3 : Math.min(sp.length, 3))}# ${mark}`)).join('\n')
    return mdGetSections(src, { level: 1 }).filter((s) => s.title.startsWith(mark)).map((s) => s.text.slice(s.text.indexOf(mark) + 1).split('\n')[0].trim()).filter(Boolean)
}

/**
 * 值壓成單行並去掉值首之記號;去掉者含 ~~~ 時連同值尾之 ~~~(成對之圍欄)
 *
 * @param {*} v 輸入值，null／undefined 視為空字串，其餘轉字串
 * @param {RegExp} lead 輸入值首要去掉之記號之正則(以 ^ 起首)
 * @returns {String} 回傳單行文字
 */
const lineOf = (v, lead) => {
    const s = strOneline(String(v ?? ''))
    const t = s.replace(lead, '')
    return s.slice(0, s.length - t.length).includes('~~~') ? t.replace(/ ?~{3,}$/, '') : t
}

/**
 * 寫入清單項之值:壓成單行,去掉值首會開啟程式碼區塊之圍欄(~~~,或其後已無反引號之 ```);去掉者含 ~~~ 時連同值尾之 ~~~
 *
 * @param {*} v 輸入值，null／undefined 視為空字串，其餘轉字串
 * @returns {String} 回傳單行文字(只有圍欄者為 '')
 * @example
 * console.log([valueLineOf('主序星\n## 來源'), valueLineOf('~~~js\nfoo()\n~~~'), valueLineOf('```js\nfoo()\n```'), valueLineOf('~~~')])
 * // => [ '主序星 ## 來源', 'js foo()', '```js foo() ```', '' ]
 */
export const valueLineOf = (v) => lineOf(v, /^(?:~{3,} ?|`{3,}(?=[^`]*$) ?)+/)

/**
 * 寫入一句話重點之值:同 valueLineOf,另去掉值首之 1 至 6 個 # 加空白(否則該行成為標題,讀回時缺一句話重點)
 *
 * @param {*} v 輸入值，null／undefined 視為空字串，其餘轉字串
 * @returns {String} 回傳單行文字
 * @example
 * console.log([summaryLineOf('## 重點 依光譜型分類'), summaryLineOf('# ~~~ 重點 ~~~'), summaryLineOf('#重點')])
 * // => [ '重點 依光譜型分類', '重點', '#重點' ]
 */
export const summaryLineOf = (v) => lineOf(v, /^(?:#{1,6} |~{3,} ?|`{3,}(?=[^`]*$) ?)+/)

export default { SOURCE_SECTION, SOURCE_TITLE_LABEL, PROJECTION_SECTION_TITLES, NON_CONTENT_SECTIONS, SOURCE_LOST_DETAIL, isNonContent, sectionsOf, joinSections, sourceLostOf, listItemsOf, valueLineOf, summaryLineOf }
