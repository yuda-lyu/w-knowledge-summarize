// numbers.mjs — 數字紮根(摘要 SS4):抽取、正規化與比對之單一實作
//
// 【判準】受檢文字中之「數字事實」須能在材料中找到同值(依受檢數字之精度四捨五入比對;單位量級換算後亦可)。
//   須避免之四類誤判:①先跳過一位數再正規化:受檢「2.0」、材料「2」→ 判未紮根(不對稱);②只抽阿拉伯數字且無 NFKC:全形數字不受檢;
//   ③不換算量級:「397.7 億」對原文「39.77 billion」判未紮根(正確翻譯被殺);④材料不去代號連結:〔C12〕、[[…-e2e927cd]] 之數字
//   被當內容(如 slug 雜湊尾碼之「927」)。
// 【帶量級或百分比者不得只憑尾數】「5 億」換算後之值(5×10⁸)可對材料任一數;未換算之「5」只在材料另有同一量級之字樣(億、million、
//   表頭之「單位:百萬元」、kW 之 k 等)時才算,否則原文任一「5 個」即成為「5 億」之依據。百分比與基點同理:「30%」之「30」須材料另有
//   百分比之字樣(%、percent、百分之、三成…),或該值本身即以百分比寫成(三成 → 30、half → 50);換算為基點之值須材料另有基點之字樣。
//   字樣在材料之何處不拘(表頭之單位與數字不相鄰):材料同時有「30 家」與「12%」者,「30%」仍判有依據(已知限制:只會少判)。
//   單字母量級(m、b、t、k)另可為公尺、噸等(AMBIGUOUS_SCALE),未換算之值恆算。
// 【受檢側(輸出)】只抽阿拉伯數字(NFKC 後)與科學記號;一位整數須帶事實單位(%、倍、年、億…)才受檢,否則為序號／計數(3 種方法)不檢;
//   中文數字不抽(以中文數字寫出之數字不受檢:已知限制)。
// 【材料側】另抽中文數字(三成、百分之三十、二十年)與英文數字詞(twenty-five、two hundred、half)——原文為英文、筆記為中文,
//   譯成阿拉伯數字之正確翻譯不得誤殺。黏連數字(5～8 位數串)之切段另列(materialExactValues),只供逐字相等,不依精度四捨五入。
//   小數逗號(3,5 %)、空白千分位(12 345)、科學記號(3.2e-5、6.02 × 10²³)為另加之讀法,不取代原讀法(寧可多收,只會少判)。
// 【慣用語不是數字】十分(重要)、千萬(別)、萬一、萬分(感謝)與助動詞之 May 不抽;只排除確定之用法,可能為數字者(十分鐘、近千萬、
//   萬分之一、in May)照抽(IDIOM_RE、isMonthMay)。
// 【精度】受檢數字有小數 → 依其小數位四捨五入比對(10.1% 對 10.09%);整數 → 須相等,但帶量級單位或約數詞(約、近、逾、about…)者,
//   末尾之 0 視為四捨五入(約 400 億 對 397.7 億)。超過安全整數之整數以數字字串比對(轉為 Number 即失去末位)。正負號不比(方向錯誤屬
//   忠實性,另由 AI 標準判)。
// 【先去識別碼】網址、[[連結]]、〔代號〕、@ref、slug 之 8 碼雜湊尾碼、DOI、arXiv 編號——兩側皆去。網址之界線取抓取套件之 withoutForeignSpans
//   (與正體判定同一份):緊接於網址之後之中文為本文,不隨網址去除;DOI、arXiv 遇中文或全形標點即止。呼叫端另有識別碼(如下游之批內代號
//   N12)以 opt.stripPatterns(RegExp 陣列,須帶 g 旗標)傳入,不寫進本檔(本檔不認得下游之代號)。

import escapeRegExp from 'lodash-es/escapeRegExp.js'
import isarr from 'wsemi/src/isarr.mjs'
import { withoutForeignSpans } from '../capturePackage.mjs'

const SCALE = {
    萬: 1e4, 億: 1e8, 兆: 1e12, 千: 1e3, 百萬: 1e6, 千萬: 1e7, 十億: 1e9, 百億: 1e10, 千億: 1e11,
    萬億: 1e12,
    thousand: 1e3, k: 1e3, K: 1e3, million: 1e6, mn: 1e6, mil: 1e6, m: 1e6, M: 1e6,
    billion: 1e9, bn: 1e9, b: 1e9, B: 1e9, trillion: 1e12, tn: 1e12, t: 1e12, T: 1e12,
    // 南亞計數(原文常見:12 lakh → 120 萬)
    lakh: 1e5, lakhs: 1e5, lac: 1e5, crore: 1e7, crores: 1e7, cr: 1e7,
}
// 單字母之量級(m、b、t、k)亦可能是公尺、噸等:兩種解讀皆列入(受檢側與材料側同法,只會讓比對更寬,不會誤殺)
const AMBIGUOUS_SCALE = new Set(['k', 'K', 'm', 'M', 'b', 'B', 't', 'T'])
const PCT = new Set(['%', 'percent', 'pct', '百分點', '個百分點', 'percentage point', 'percentage points'])
const BPS = new Set(['bps', 'bp', '基點', '個基點', 'basis point', 'basis points'])
// 一位整數帶這些單位才算數字事實
const FACT_UNITS = new Set([...PCT, ...BPS, ...Object.keys(SCALE), '倍', 'x', '×', '年', '個月', '月', '週', '周', '天', '日', '小時', '分鐘', '秒', '美元', '元', '美分', '港元', '日圓', '歐元'])
const UNIT_ALTS = [
    '個百分點', '百分點', 'percentage points', 'percentage point', 'percent', 'pct', '%',
    '個基點', '基點', 'basis points', 'basis point', 'bps', 'bp',
    '百萬', '千萬', '十億', '百億', '千億', '萬億', '萬', '億', '兆', '千',
    'thousand', 'million', 'billion', 'trillion', 'lakhs', 'lakh', 'lac', 'crores', 'crore', 'cr', 'mn', 'mil', 'bn', 'tn', 'k', 'K', 'm', 'M', 'b', 'B', 't', 'T',
    '倍', 'x', '×', '個月', '小時', '分鐘', '年', '月', '週', '周', '天', '日', '秒', '美元', '美分', '港元', '日圓', '歐元', '元',
]
// 英文字母單位之後不得緊接字母(5 months 不是 5m)
const UNIT_RE = UNIT_ALTS.map((u) => (/^[A-Za-z]/.test(u) ? `${escapeRegExp(u)}(?![A-Za-z])` : escapeRegExp(u))).join('|')
// 數字:可小數點開頭(p < .001、.041%)。受檢側:緊接拉丁字母之後者為名稱(H100、GPT4、COVID19)不抽;
//   材料側照抽(原文之 COVID19 須能支持受檢文字之「COVID 19」——寬以待材料,只會少判、不會誤殺)
const NUM_RE = new RegExp(`(?<![\\d.A-Za-z_])(\\d*\\.\\d+|\\d+(?:\\.\\d+)?)(?:\\s*(${UNIT_RE}))?`, 'g')
const NUM_RE_MATERIAL = new RegExp(`(?<![\\d.])(\\d*\\.\\d+|\\d+(?:\\.\\d+)?)(?:\\s*(${UNIT_RE}))?`, 'g')
const APPROX_BEFORE = /(?:約|大約|約略|近|逾|超過|超|將近|接近|about|approximately|around|nearly|roughly|over|~|≈)\s*$/i
const APPROX_AFTER = /^\s*(?:左右|餘|多|以上|上下)/
// slug 之雜湊尾碼(「-」＋8 碼十六進位、至少一個字母、其後不接英數小寫——全數字者可能是日期等內容,不去)與其前緊鄰之字母／數字串
const SLUG_TAIL_RE = /-(?=[0-9]*[a-f])[0-9a-f]{8}(?![0-9a-z])/g
const LETTER_OR_DIGIT_RE = /^[\p{L}\p{N}]$/u

// 科學記號:3.2e-5、6.02 × 10^23、10^-9(以 10 之上標寫者於 NFKC 前已轉為 ^,見 stripRefs 之後之步驟)
const SCI_RE = /(?<![\d.,A-Za-z_^])(?:(\d+(?:\.\d+)?)(?:[eE]([+\-−]?\d{1,3})(?!\.?\d|[A-Za-z])|\s*(?:[x×*·⋅]|\\times)\s*10\^\{?([+\-−]?\d{1,3})\}?(?!\d))|10\^\{?([+\-−]?\d{1,3})\}?(?!\d))/g
// 材料側另收:乘號後之 10 緊接負號(3.2 × 10-5:頁面轉純文字時上標脫落)
const SCI_FLAT_RE = /(?<![\d.,A-Za-z_^])(\d+(?:\.\d+)?)\s*[x×·⋅]\s*10[-−](\d{1,2})(?!\d)/g
// 小數逗號(3,5;0,032;1.234,56;12 345,6);逗號後恰三位者為千分位,整數部為 0 者除外;逗號連用者為列舉
const COMMA_DECIMAL_RE = new RegExp(`(?<![\\d.,])(\\d{1,3}(?:[. ]\\d{3})+|\\d+),(\\d+)(?![.,]?\\d)(?:\\s*(${UNIT_RE}))?`, 'g')
// 空白千分位(12 345、1 234 567.8;U+00A0 等空白於 NFKC 後同為半形空白)
const SPACE_GROUP_RE = new RegExp(`(?<![\\d.,])(\\d{1,3}(?: \\d{3})+(?:\\.\\d+)?)(?![.,]?\\d)(?:\\s*(${UNIT_RE}))?`, 'g')

// 中文數字之慣用語(檔頭【慣用語不是數字】):前接數字者(三十分、五千萬、三萬一)、後接計量字者為數字,不在此列
const CN_NUM = '零〇一二兩两三四五六七八九十百千萬万億亿'
const NOT_AFTER_NUM = `(?<![${CN_NUM}數数幾几近上逾約约破達达]|\\d\\s*)`
const IDIOM_RE = new RegExp([
    `${NOT_AFTER_NUM}(?<![點点時时加扣])十分(?=\\p{Script=Han})(?![鐘钟鍾之位制的以左])`,
    `${NOT_AFTER_NUM}千[萬万](?=[別别要勿]|不(?![等只到足止含])|記得|记得)`,
    `${NOT_AFTER_NUM}[萬万]一(?![${CN_NUM}])`,
    `${NOT_AFTER_NUM}[萬万]分(?!之)`,
].join('|'), 'gu')

// 百分比、基點之字樣(在材料之何處不拘;NFKC 後)
const PCT_WORD_RE = /%|百分|(?<![A-Za-z])(?:per\s?cent|pct|prozent|pour\s?cent|por\s?ciento|per\s?cento)|\d\s*趴|パーセント|퍼센트/i
const BPS_WORD_RE = /基[點点]|(?<![A-Za-z])(?:bps?|basis\s+points?)(?![A-Za-z])/i
// 量級之字樣:中日韓(長者先)、外文全字、緊接數字或幣別之縮寫、「'000」
const SCALE_WORDS = Object.fromEntries([
    [1e3, '千 仟 천 thousand tausend k'],
    [1e4, '萬 万 만'],
    [1e5, 'lakh lac'],
    [1e6, '百萬 百万 million millionen millones m mn mm mln mio mil'],
    [1e7, '千萬 千万 crore cr'],
    [1e8, '億 亿 억'],
    [1e9, '十億 十亿 billion milliard milliarde milliarden b bn bln mrd'],
    [1e10, '百億 百亿'],
    [1e11, '千億 千亿'],
    [1e12, '萬億 万亿 兆 조 trillion t tn trn'],
].flatMap(([v, words]) => words.split(' ').map((w) => [w, v])))
const SCALE_WORD_RE = new RegExp([
    '萬億|万亿|[千百十][億亿]|[千百][萬万]|[億亿萬万兆千仟]',
    '(?<=\\d\\s*)[만억조천]',
    '(?<![A-Za-z])(?:thousand|millionen|millones|million|billion|trillion|lakh|lac|crore|tausend|milliarden|milliarde|milliard)(?=s?(?![A-Za-z]))',
    '(?<=(?:\\d|[$€£¥₹]|(?<![A-Za-z])(?:USD|EUR|GBP|JPY|TWD|NTD|CNY|RMB|HKD|INR|Rs\\.?))\\s*)(?:k|mn|mln|mio|mil|m|bn|bln|b|mrd|tn|trn|t|cr)(?![A-Za-z])',
    '(?<=[$€£¥]\\s*)mm(?![A-Za-z])',
].join('|'), 'gi')
const THOUSANDS_RE = /['’]000(?!\d)/
// 計量單位之 SI 前綴(5 千瓦 對 5 kW;兆於此指 10⁶ 者有之:3 兆瓦 對 3 MW)
const SI = { k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12, kilo: 1e3, mega: 1e6, giga: 1e9, tera: 1e12 }
const SI_RE = /(?<![A-Za-z])(?:([kKMGT])(?:Wh?|Wp|Hz|bps|bit|byte|cal|eV|Pa|VA|[BbVJtgmN])(?![a-z])|(kilo|mega|giga|tera)(?=[a-z]))/g

/**
 * 去 slug(字母／數字串＋雜湊尾碼):以尾碼為錨向前併入緊鄰之字母／數字串(以碼位計,不越過上一處之結尾),每處代以一個空白——
 *   與全域取代 /[\p{L}\p{N}]*-(?=[0-9]*[a-f])[0-9a-f]{8}(?![0-9a-z])/gu 之結果逐字相同(其最左匹配必起於該串之首或上一處之結尾);
 *   該正則於每個起點皆把字母／數字串掃到底,長串中文近平方(大庫之符合度掃描剖析:單此一式約佔全量 1/10)
 *
 * @param {String} s 輸入文字
 * @returns {String} 回傳去除後之文字
 */
function stripSlugs(s) {
    let out = ''
    let pos = 0
    for (const m of s.matchAll(SLUG_TAIL_RE)) {
        let st = m.index
        while (st > pos) {
            const lo = s.charCodeAt(st - 1)
            const hi = st - 2 >= pos ? s.charCodeAt(st - 2) : 0
            const w = lo >= 0xdc00 && lo <= 0xdfff && hi >= 0xd800 && hi <= 0xdbff ? 2 : 1
            if (!LETTER_OR_DIGIT_RE.test(s.slice(st - w, st))) break
            st -= w
        }
        out += `${s.slice(pos, st)} `
        pos = m.index + m[0].length
    }
    return pos ? out + s.slice(pos) : s
}

/**
 * 去除網址、DOI、arXiv 編號(檔頭【先去識別碼】:界線在中文或全形標點)
 *
 * @param {String} s 輸入文字
 * @returns {String} 回傳去除後之文字(每處代以一個空白)
 */
function stripRefs(s) {
    const urls = s
        .replace(/https?:\/\//gi, (x) => x.toLowerCase())
        .replace(/(?<![\w./-])www\.(?=[\w-])/gi, 'https://www.')
    return withoutForeignSpans(urls)
        .replace(/\b10\.\d{4,9}\/[!-~]+/g, ' ')
        .replace(/arXiv[:：]\s*[!-~]+/gi, ' ')
}

/**
 * 去除識別碼並 NFKC,千分位尚未去除(兩側抽取之共同前處理;stripIdentifiers 再去千分位)
 *
 * @param {*} text 輸入文字
 * @param {Array} [patterns] 輸入呼叫端另要去除之識別碼樣式
 * @returns {String} 回傳清理後文字
 * @throws {Error} patterns 不合時拋出(stripPatternsOf)
 */
function cleanText(text, patterns) {
    const extra = stripPatternsOf(patterns)
    // NFKC 之前:網址等之界線須看全形標點(NFKC 後成半形,會被當成網址之一部分);
    //   全形逗號是中文之列舉分隔,NFKC 後成半形會被當千分位(「2003–2018，530萬」→ 2018530萬);
    //   10 之上標是次方(10⁻⁵),字母後之上標是記號(R²、σ²),NFKC 後皆成一般數字(「R²0.9794」→ 20.9794)
    let s = stripRefs(String(text ?? ''))
        .replace(/，/g, '、')
        .replace(/(?<![\d.])10([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, '10^$1')
        .replace(/([\p{L}])[⁰¹²³⁴⁵⁶⁷⁸⁹]+/gu, '$1 ')
        .normalize('NFKC')
    for (const re of extra) s = s.replace(re, ' ')
    // 以全形字元寫成之網址於 NFKC 後才認得:再去一次
    s = stripRefs(s)
        .replace(/\[\[[^\]]*\]\]/g, ' ')
        .replace(/〔[^〕]*〕/g, ' ')
        .replace(/@[A-Za-z0-9_]+/g, ' ')
    // slug 之雜湊尾碼(stripSlugs)
    return stripSlugs(s)
        // 單獨之筆記雜湊(文字引用他篇筆記時常以「bdd7415f 提出…」稱呼對方):8 碼十六進位且兼有字母與數字者
        .replace(/(?<![0-9A-Za-z])(?=[0-9a-f]*[a-f])(?=[0-9a-f]*[0-9])[0-9a-f]{8}(?![0-9A-Za-z])/gi, ' ')
        // 候選／篇章編號(篇55、第 12 篇)
        .replace(/篇\s*\d+|第\s*\d+\s*篇/g, ' ')
}

/** 去千分位逗號(1,234,567 → 1234567) */
const dropThousands = (s) => s
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')

/**
 * 去除兩側皆不屬內容之識別碼(網址、連結、代號、slug 尾碼、DOI、arXiv)並 NFKC
 *
 * @param {*} text 輸入文字
 * @param {Array} [patterns] 輸入呼叫端另要去除之識別碼樣式(RegExp 陣列,須帶 g 旗標;於網址、DOI、arXiv 去除及 NFKC 之後、其餘內建樣式之前套用)
 * @returns {String} 回傳清理後文字(去除處以空白代替,不黏合前後數字;10 之上標寫成 10^n)
 * @throws {Error} patterns 給了而非 RegExp 陣列、或任一樣式無 g 旗標時拋出
 * @example
 * console.log(JSON.stringify(stripIdentifiers('詳見 [[黑子-e2e927cd]] 與 〔C12〕，週期 1,000 年')))
 * // => "詳見   與  、週期 1000 年"
 *
 * console.log(JSON.stringify(stripIdentifiers('批內代號 N12，週期 11 年', [/N\d+/g])))
 * // => "批內代號  、週期 11 年"
 *
 * console.log(JSON.stringify(stripIdentifiers('見https://example.com/a，週期 11 年')))
 * // => "見 、週期 11 年"
 */
export function stripIdentifiers(text, patterns) {
    return dropThousands(cleanText(text, patterns))
}

const decimalsOf = (s) => (s.includes('.') ? s.split('.')[1].length : 0) // .041 → 3
const trailingZeros = (s) => (s.includes('.') ? 0 : (s.match(/0+$/) || [''])[0].length)
const isScale = (unit) => Object.hasOwn(SCALE, unit)
/** 超過安全整數之整數數字串 → 去前導零之數字串;其餘(含小數)回空字串 */
const bigDigitsOf = (digits) => (digits.includes('.') || Number.isSafeInteger(Number(digits)) ? '' : digits.replace(/^0+/, ''))

/**
 * 科學記號一處之值與精度
 *
 * @param {String} mant 輸入有效數字(純次方 10^n 者為 '1')
 * @param {String} exp 輸入指數(可帶正負號)
 * @returns {Object} 回傳 { v:值, p:精度 }
 */
function sciOf(mant, exp) {
    const e = Number(exp.replace('−', '-'))
    return { v: Number(`${mant}e${e}`), p: Number(`1e${e - decimalsOf(mant)}`) }
}

/**
 * 呼叫端之識別碼樣式(opt.stripPatterns)之檢核:未給回 [];給了須為帶 g 旗標之 RegExp 陣列(無 g 之 replace 只去第一處,是靜默失效)
 *
 * @param {*} patterns 輸入樣式陣列
 * @returns {Array} 回傳 RegExp 陣列
 * @throws {Error} 形狀不合時拋出
 */
function stripPatternsOf(patterns) {
    if (patterns === undefined || patterns === null) return []
    if (!isarr(patterns) || !patterns.every((re) => re instanceof RegExp && re.flags.includes('g'))) throw new Error('stripPatterns 須為帶 g 旗標之 RegExp 陣列')
    return patterns
}

/**
 * 受檢側之數字事實(outputNumbers 之內部形式:另帶單位與數字串)
 *
 * @param {*} text 輸入受檢文字
 * @param {Object} [opt={}] 輸入 { stripPatterns }
 * @returns {Array} 回傳 [{ raw, i, num, abs, pairs, unit, digits }](unit 為 '' 或 UNIT_ALTS 之一;科學記號者 digits 為 '')
 * @throws {Error} opt.stripPatterns 不合時拋出(stripPatternsOf)
 */
function outputFactsOf(text, opt = {}) {
    let s = stripIdentifiers(text, opt?.stripPatterns)
    const out = []
    // 科學記號為一個數:抽出後以等長空白蓋去,不再拆讀為有效數字、10 與指數
    s = s.replace(SCI_RE, (raw, m1, e1, e2, e3, i) => {
        const { v, p } = sciOf(m1 ?? '1', e1 ?? e2 ?? e3)
        if (!Number.isFinite(v) || !(p > 0)) return raw
        out.push({ raw, i, num: v, abs: v, pairs: [[v, p]], unit: '', digits: '' })
        return ' '.repeat(raw.length)
    })
    for (const m of s.matchAll(NUM_RE)) {
        const digits = m[1]
        const unit = m[2] || ''
        const num = Number(digits)
        if (!Number.isFinite(num)) continue
        const dec = decimalsOf(digits)
        if (dec === 0 && num < 10 && !FACT_UNITS.has(unit)) continue
        const scaled = isScale(unit)
        const approx = APPROX_BEFORE.test(s.slice(Math.max(0, m.index - 6), m.index)) || APPROX_AFTER.test(s.slice(m.index + m[0].length, m.index + m[0].length + 3))
        let prec = dec > 0 ? 10 ** -dec : 1
        if (dec === 0 && (scaled || approx)) prec = 10 ** trailingZeros(digits)
        const pairs = [[num, prec]]
        if (scaled) pairs.push([num * SCALE[unit], prec * SCALE[unit]])
        if (BPS.has(unit)) pairs.push([num / 100, prec / 100])
        if (PCT.has(unit)) pairs.push([num * 100, prec * 100])
        out.push({ raw: m[0].trim(), i: m.index, num, abs: scaled ? num * SCALE[unit] : num, pairs, unit, digits })
    }
    return out.sort((a, b) => a.i - b.i)
}

/**
 * 受檢側之數字事實(阿拉伯數字與科學記號;一位整數須帶事實單位)
 *
 * @param {*} text 輸入受檢文字
 * @param {Object} [opt={}] 輸入 { stripPatterns:Array(呼叫端另要去除之識別碼樣式;見 stripIdentifiers) }
 * @returns {Array} 回傳 [{ raw, i, num, abs, pairs:[[值, 精度]] }]:abs＝量級換算後之值(無量級單位即 num);pairs 之首組未經換算,其餘為換算後之值
 *   (帶量級或百分比者,未換算之值是否算有依據須看材料之字樣:見 ungroundedNumbers)
 * @example
 * console.log(JSON.stringify(outputNumbers('週期約 11 年，共 3 種方法，亮度增加 2.5%').map((o) => [o.raw, o.abs])))
 * // => [["11 年",11],["2.5%",2.5]]
 *
 * console.log(outputNumbers('距離 1.5 億公里')[0].abs, outputNumbers('質量 3.2e-5')[0].raw)
 * // => 150000000 3.2e-5
 */
export function outputNumbers(text, opt = {}) {
    return outputFactsOf(text, opt).map(({ raw, i, num, abs, pairs }) => ({ raw, i, num, abs, pairs }))
}

const CN_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const CN_UNIT = { 十: 10, 百: 100, 千: 1000 }
const CN_BIG = { 萬: 1e4, 万: 1e4, 億: 1e8, 亿: 1e8 }

/** 中文數字串之值(二十五→25、三千五百→3500、兩萬→20000;無法解析回 null) */
function cnValue(t) {
    let total = 0
    let section = 0
    let digit = null
    for (const ch of t) {
        if (ch in CN_DIGIT) digit = CN_DIGIT[ch]
        else if (ch in CN_UNIT) {
            section += (digit ?? 1) * CN_UNIT[ch]
            digit = null
        }
        else if (ch in CN_BIG) {
            total += (section + (digit ?? 0)) * CN_BIG[ch]
            section = 0
            digit = null
        }
        else return null
    }
    return total + section + (digit ?? 0)
}

const EN_SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const EN_MULT = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 }
const EN_SPECIAL = { half: [0.5, 50], quarter: [0.25, 25], double: [2], twice: [2], triple: [3], dozen: [12] }
const EN_WORD = Object.keys({ ...EN_SMALL, ...EN_MULT }).join('|')
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }
const MONTH_NAME = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec'
const MONTH_RE = new RegExp(`\\b(${MONTH_NAME})\\b\\.?`, 'g')
const EN_SEQ_RE = new RegExp(`\\b(?:${EN_WORD})(?:[\\s-]+(?:and[\\s-]+)?(?:${EN_WORD}))*\\b`, 'gi')
// May 為月份之依據:其後接日或年、其前接日或年、與他月並列、或前接時間之介詞(助動詞不在介詞之後);其餘為助動詞或專名
const MAY_AFTER_RE = new RegExp(`^\\s*(?:[-–—/,'’]\\s*)?(?:of\\s+)?(?:\\d|(?:(?:and|to|or|through)\\s+)?(?:${MONTH_NAME})\\b)`)
const MAY_BEFORE_RE = new RegExp(`(?:\\d(?:st|nd|rd|th)?[\\s\\-–/,]*(?:of\\s+)?|\\b(?:${MONTH_NAME})\\.?\\s*(?:[-–—/,]|\\b(?:and|to|or|through)\\b)\\s*|\\b(?:in|of|by|since|until|till|from|during|before|after|through|to|between|last|next|this|early|mid|late|each|every)[\\s-]+)$`, 'i')

/**
 * 材料中之「May」是否為月份(檔頭【慣用語不是數字】)
 *
 * @param {String} s 輸入材料文字
 * @param {Integer} i 輸入 May 之起始索引
 * @returns {Boolean} 回傳是否為月份
 */
const isMonthMay = (s, i) => MAY_AFTER_RE.test(s.slice(i + 3, i + 27)) || MAY_BEFORE_RE.test(s.slice(Math.max(0, i - 24), i))

function enValue(seq) {
    let total = 0
    let cur = 0
    for (const w of seq.toLowerCase().split(/[\s-]+/).filter((x) => x && x !== 'and')) {
        if (w in EN_SMALL) cur += EN_SMALL[w]
        else if (w === 'hundred') cur = (cur || 1) * 100
        else if (w in EN_MULT) {
            total += (cur || 1) * EN_MULT[w]
            cur = 0
        }
    }
    return total + cur
}

/**
 * 讀材料:數值集合與比對所需之字樣(兩側比對之單一讀法;materialValues 取其 vals)
 *
 * @param {*} material 輸入材料(陣列則合併)
 * @param {Object} [opt={}] 輸入 { stripPatterns }
 * @returns {Object} 回傳 { vals:Set(全部數值), pct:Set(以百分比寫成者), bps:Set(以基點寫成或自百分比換算者), derived:Set(換算或科學記號所得、非逐字之整數),
 *   bigs:Set(超過安全整數之整數之數字串), scales:Set(所見之量級), si:Set(所見計量單位之 SI 前綴), hasPct:Boolean, hasBps:Boolean }
 * @throws {Error} opt.stripPatterns 不合時拋出(stripPatternsOf)
 */
function readMaterial(material, opt = {}) {
    const raw = String((isarr(material) ? material.join('\n') : material) ?? '')
    const text = cleanText(raw, opt?.stripPatterns).replace(IDIOM_RE, (x) => ' '.repeat(x.length))
    const s = dropThousands(text)
    const vals = new Set()
    const pct = new Set()
    const bps = new Set()
    const derived = new Set()
    const bigs = new Set()
    const put = (num, unit) => {
        vals.add(num)
        if (isScale(unit)) {
            vals.add(num * SCALE[unit])
            derived.add(num * SCALE[unit])
        }
        if (BPS.has(unit)) {
            vals.add(num / 100)
            bps.add(num)
            pct.add(num / 100)
        }
        if (PCT.has(unit)) {
            vals.add(num * 100)
            pct.add(num)
            bps.add(num * 100)
        }
    }
    for (const m of s.matchAll(NUM_RE_MATERIAL)) {
        const num = Number(m[1])
        if (!Number.isFinite(num)) continue
        put(num, m[2] || '')
        const big = bigDigitsOf(m[1])
        if (big) bigs.add(big)
    }
    // 中文數字(百分之三十、三成、二十年)
    for (const m of s.matchAll(/百分之([零〇一二兩两三四五六七八九十百千]+)/g)) {
        const v = cnValue(m[1])
        if (v === null) continue
        vals.add(v)
        pct.add(v)
    }
    for (const m of s.matchAll(/([零〇一二兩两三四五六七八九十百千萬万億亿]+)(成)?/g)) {
        const v = cnValue(m[1])
        if (v === null) continue
        vals.add(m[2] ? v * 10 : v)
        if (m[2]) pct.add(v * 10)
    }
    // 英文數字詞
    for (const m of s.matchAll(EN_SEQ_RE)) {
        const v = enValue(m[0])
        vals.add(v)
        // 數字詞後接量級(three million 已含;1.5 million 由阿拉伯數字路徑處理)
    }
    for (const m of s.matchAll(/\b(half|halve[ds]?|halving|quarter|double[ds]?|doubling|twice|triple[ds]?|tripling|dozen)\b/gi)) {
        const w = m[1].toLowerCase()
        const key = /^hal/.test(w) ? 'half' : /^doub/.test(w) ? 'double' : /^trip/.test(w) ? 'triple' : w
        for (const v of EN_SPECIAL[key]) vals.add(v)
        if (EN_SPECIAL[key].length > 1) pct.add(EN_SPECIAL[key][1]) // half → 50%、quarter → 25%
    }
    // half a million、a quarter of a billion(more than half a million visitors → 逾 50 萬人)
    for (const m of s.matchAll(/\b(half|quarter)\s+(?:of\s+)?an?\s+(thousand|million|billion|trillion)\b/gi)) {
        vals.add((m[1].toLowerCase() === 'half' ? 0.5 : 0.25) * EN_MULT[m[2].toLowerCase()])
    }
    // 英文月份名(the week of May 12-18 → 5 月 12 日);May 另為助動詞,須有月份之依據
    for (const m of s.matchAll(MONTH_RE)) if (m[1] !== 'May' || isMonthMay(s, m.index)) vals.add(MONTHS[m[1].slice(0, 3).toLowerCase()])
    // 12 小時制(Submit by 3 PM → 15:00 前提交)
    for (const m of s.matchAll(/(?<!\d)(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?(?![A-Za-z])/gi)) {
        const h = Number(m[1])
        if (h > 12) continue
        vals.add(m[3].toLowerCase() === 'p' && h < 12 ? h + 12 : (m[3].toLowerCase() === 'a' && h === 12 ? 0 : h))
        if (m[2]) vals.add(Number(m[2]))
    }
    // 年份區間簡寫(2008-09 → 2009;1998-02 → 2002):受檢文字寫成完整年份是正確解讀
    for (const m of s.matchAll(/(?<!\d)((?:19|20)\d{2})\s*[-–~～至到]\s*(\d{2})(?!\d)/g)) {
        const y = Number(m[1])
        const yy = Number(m[2])
        const century = Math.floor(y / 100) * 100
        vals.add(yy >= y % 100 ? century + yy : century + 100 + yy)
    }
    // 另加之讀法(檔頭【材料側】):小數逗號、空白千分位、科學記號;讀去千分位前之文字(3,500 為千分位,不作 3.5)
    for (const m of text.matchAll(COMMA_DECIMAL_RE)) {
        if (m[2].length === 3 && m[1] !== '0') continue
        put(Number(`${m[1].replace(/[. ]/g, '')}.${m[2]}`), m[3] || '')
    }
    for (const m of text.matchAll(SPACE_GROUP_RE)) put(Number(m[1].replace(/ /g, '')), m[2] || '')
    const putSci = (mant, exp) => {
        const { v } = sciOf(mant, exp)
        if (!Number.isFinite(v)) return
        vals.add(v)
        derived.add(v)
    }
    for (const m of s.matchAll(SCI_RE)) putSci(m[1] ?? '1', m[2] ?? m[3] ?? m[4])
    for (const m of s.matchAll(SCI_FLAT_RE)) putSci(m[1], `-${m[2]}`)
    // 10 之上標原讀為連寫之數(10²³ → 1023):原讀法仍列入
    for (const m of raw.matchAll(/(?<![\d.])10[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g)) vals.add(Number(m[0].normalize('NFKC')))

    const scales = new Set()
    for (const m of text.matchAll(SCALE_WORD_RE)) scales.add(SCALE_WORDS[m[0].toLowerCase()])
    if (THOUSANDS_RE.test(text)) scales.add(1e3)
    const si = new Set()
    for (const m of text.matchAll(SI_RE)) si.add(SI[m[1] ?? m[2]])
    return { vals, pct, bps, derived, bigs, scales, si, hasPct: PCT_WORD_RE.test(text), hasBps: BPS_WORD_RE.test(text) }
}

/**
 * 材料側之數值集合(阿拉伯數字含量級換算、中文數字、英文數字詞、小數逗號、空白千分位、科學記號;一位數亦收)
 *
 * @param {*} material 輸入材料(陣列則合併)
 * @param {Object} [opt={}] 輸入 { stripPatterns }(見 stripIdentifiers)
 * @returns {Array} 回傳數值陣列(去重)
 * @example
 * console.log(materialValues('週期 11 年，約三成黑子'))
 * // => [ 11, 30 ]
 *
 * console.log(materialValues('這十分重要，歷時十分鐘'))
 * // => [ 10 ]
 */
export function materialValues(material, opt = {}) {
    return [...readMaterial(material, opt).vals]
}

/**
 * 材料側之黏連數字切段(只供逐字相等之比對):爬回之原文常有數字黏連(Annual Review in 20261. Overview、value = 100100),
 *   5～8 位數之數字串另收其各種二分之兩段。切段不是原文之量值,**不參與依精度之四捨五入**——否則「3 萬」會經 299,792 之切段 29979
 *   進位成 30000 而誤判紮根(量級差 10 倍)
 *
 * @param {*} material 輸入材料(陣列則合併)
 * @param {Object} [opt={}] 輸入 { stripPatterns }(見 stripIdentifiers)
 * @returns {Array} 回傳切段之數值陣列(去重)
 * @example
 * console.log(JSON.stringify(materialExactValues('編號 12345').sort((a, b) => a - b)))
 * // => [1,5,12,45,123,345,1234,2345]
 */
export function materialExactValues(material, opt = {}) {
    const s = stripIdentifiers(isarr(material) ? material.join('\n') : material, opt?.stripPatterns)
    const vals = new Set()
    for (const m of s.matchAll(/(?<!\d)(?<!\d\.)\d{5,8}(?!\d)(?!\.\d)/g)) {
        for (let k = 1; k < m[0].length; k++) {
            vals.add(Number(m[0].slice(0, k)))
            vals.add(Number(m[0].slice(k)))
        }
    }
    return [...vals]
}

/** 一組 [值, 精度] 於數值集合中有無相符者(依精度四捨五入;容差取相對值,極小之值不因此與 0 相符) */
function near([v, p], mats) {
    const tol = Math.abs(p) * 1e-6 + Math.abs(v) * 1e-12
    for (const m of mats) if (Math.abs(Math.round(m / p) * p - v) <= tol) return true
    return false
}

/**
 * 一個受檢數字於材料中有無依據(檔頭【帶量級或百分比者不得只憑尾數】、【精度】)
 *
 * @param {Object} o 輸入 outputFactsOf 之一筆
 * @param {Object} M 輸入 readMaterial 之產物
 * @param {Set} exact 輸入黏連切段之數值(逐字相等才算,不四捨五入)
 * @returns {Boolean} 回傳是否有依據
 */
function groundedIn(o, M, exact) {
    const same = (v) => exact.has(Math.round(v)) && Math.abs(Math.round(v) - v) <= Math.abs(v) * 1e-12 // 換算後之值可帶浮點尾差(1.1 × 100);取相對值,極小之值不與 0 相符
    const hit = (pair) => near(pair, M.vals) || same(pair[0])
    const [own, conv] = o.pairs
    // 超過安全整數之整數:以數字字串比對;由換算或科學記號所得之材料值無數字串,以值比對
    const big = bigDigitsOf(o.digits)
    if (big && own[1] === 1) {
        if (M.bigs.has(big) || M.derived.has(o.num)) return true
        return conv ? hit(conv) : false
    }
    if (isScale(o.unit)) {
        const written = AMBIGUOUS_SCALE.has(o.unit) || M.scales.has(SCALE[o.unit]) || M.si.has(SCALE[o.unit]) || (o.unit === '兆' && M.si.has(1e6))
        return hit(conv) || (written && hit(own))
    }
    if (PCT.has(o.unit)) return near(own, M.pct) || near(conv, M.bps) || (M.hasPct && hit(own)) || (M.hasBps && hit(conv))
    if (BPS.has(o.unit)) return near(own, M.bps) || near(conv, M.pct) || (M.hasBps && hit(own)) || (M.hasPct && hit(conv))
    return hit(own)
}

/**
 * 未紮根之數字:受檢文字中之數字事實在材料中找不到者
 *
 * - 帶量級單位者(5 億)比對換算後之值;未換算之值只在材料另有同一量級之字樣(含表頭之單位)時才算
 * - 帶百分比、基點者(30%)比對材料中以百分比或基點寫成之值;材料另有百分比之字樣者(表頭之 %)方與其餘數值比對
 *
 * @param {*} text 輸入受檢文字
 * @param {*} material 輸入材料(字串或陣列)
 * @param {Object} [opt={}] 輸入 { stripPatterns:Array(呼叫端另要去除之識別碼樣式,兩側皆去;見 stripIdentifiers) }
 * @returns {Array} 回傳未紮根者之原文字串陣列(空＝全紮根)
 * @example
 * console.log(ungroundedNumbers('用戶 397.7 億人次，單日成長 10.1%', '39.77 billion visits, up 10.09% in one day'))
 * // => []
 *
 * console.log(ungroundedNumbers('營收 5 億元，成長 30%', '全臺 5 個據點、30 名員工'))
 * // => [ '5 億', '30%' ]
 *
 * console.log(ungroundedNumbers('營收 125 百萬元', '單位：百萬元\n營收 125'))
 * // => []
 */
export function ungroundedNumbers(text, material, opt = {}) {
    const outs = outputFactsOf(text, opt)
    if (!outs.length) return []
    const M = readMaterial(material, opt)
    const exact = new Set(materialExactValues(material, opt))
    return outs.filter((o) => !groundedIn(o, M, exact)).map((o) => o.raw)
}

/**
 * 數字集合(判兩句是否同一主張時比對用):受檢側規則之數值,依量級換算後之值(超過安全整數之整數為其數字串)
 *
 * @param {*} text 輸入文字
 * @param {Object} [opt={}] 輸入 { stripPatterns }(見 outputNumbers)
 * @returns {Set} 回傳數值字串集合
 * @example
 * console.log(numberSet('距離 1.5 億公里，週期 11 年'))
 * // => Set(2) { '150000000', '11' }
 *
 * console.log(numberSet('距離 15000 萬公里').has('150000000'))
 * // => true
 */
export function numberSet(text, opt = {}) {
    return new Set(outputFactsOf(text, opt).map((o) => (isScale(o.unit) ? '' : bigDigitsOf(o.digits)) || String(o.abs)))
}

export default { stripIdentifiers, outputNumbers, materialValues, materialExactValues, ungroundedNumbers, numberSet }
