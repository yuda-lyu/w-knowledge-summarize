// quantRule.mjs — 測試用之證據規則(詞彙表之 evidenceRule;共用層,不帶 .test. 中綴)
//
// 【為何要有】關聯、提煉之測試經各自之 test/tools/summarizeForTest.mjs 以本檔之名取用;內容即 neutralRule.mjs 之規則(同一物件,不另寫一份)。
//   本套件之測試直接取 neutralRule.mjs。

export { NEUTRAL_RULE as QUANT_RULE, NEUTRAL_RULE as default } from './neutralRule.mjs'
