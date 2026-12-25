// h1Notes.mjs — 內容章內有一級標題之既有筆記(測試夾具;共用層,不帶 .test. 中綴)
//
// 【用途】切章改用共用函數後,這類既有筆記之讀取結果(摘要、清單項、同步雜湊)與 SS2／SS4 之判定須與改前相同:內容章延伸到下一個二級標題,
//   其間之一級標題段屬該章。各值為改前之實作(1.0.96)對同一份本文實跑所得,不是現行實作之輸出——改了切章而不同即轉紅。
// 【取用】檢定標準(unit-summarize-standards)、內容同步(-sync)、存量處置(-ops)各取所需之欄。

/** 四份筆記共用之 frontmatter */
export const H1_FRONT = Object.freeze({ title: '恆星分類', concepts: ['恆星', '光譜型'], claim_type: '實證研究', evidence_level: '中', sample_period: '未載明', caveats: [] })

/** SS4 之材料(不含「99」) */
export const H1_MATERIAL = '恆星分類\n依光譜型分類'

const QUALITY = ['## 品質與證據標注', '', '- 內容類型：實證研究', '- 證據等級：中', '- 數據樣本期間：未載明', '']
const SOURCE = ['## 來源', '', '- 原文標題：恆星分類', '- 發布時間：2026-01-01', '']
const bodyOf = (summary, keyPoints) => ['# 恆星分類', '', '## 一句話重點', '', ...summary, '', ...QUALITY, '## 核心知識', '', ...keyPoints, '', ...SOURCE].join('\n')

/** 各筆記:{ name, body, summary:摘要, items:核心知識之清單項, hash:同步雜湊, ss4:SS4 之 [status, detail] }(SS2 皆合格) */
export const H1_NOTES = Object.freeze([
    {
        name: '重點章之後有「# 補充」',
        body: bodyOf(['依光譜型分類', '', '# 補充', '', '補充之文字'], ['- 主序星', '- 紅巨星']),
        summary: '依光譜型分類 # 補充 補充之文字',
        items: ['主序星', '紅巨星'],
        hash: 'fabf15f9f78054844d0e2b76582e81c5e5340204',
        ss4: ['pass', ''],
    },
    {
        name: '核心知識內有「# 附錄」',
        body: bodyOf(['依光譜型分類'], ['- 主序星', '', '# 附錄', '', '- 紅巨星']),
        summary: '依光譜型分類',
        items: ['主序星', '紅巨星'],
        hash: 'b92cfae124b79dd7b7d34d216b391087c017227a',
        ss4: ['pass', ''],
    },
    {
        name: '兩章皆以「# 小標」起首',
        body: bodyOf(['# 小標', '', '依光譜型分類'], ['# 小標', '', '- 主序星', '- 紅巨星']),
        summary: '# 小標 依光譜型分類',
        items: ['主序星', '紅巨星'],
        hash: '6816024c7a4dacb40c4f760b10dea94984f86a7c',
        ss4: ['pass', ''],
    },
    {
        name: '「# 附錄」段含原文沒有之數字',
        body: bodyOf(['依光譜型分類'], ['- 主序星', '', '# 附錄', '', '- 共 99 項', '- 紅巨星']),
        summary: '依光譜型分類',
        items: ['主序星', '共 99 項', '紅巨星'],
        hash: 'b92cfae124b79dd7b7d34d216b391087c017227a',
        ss4: ['violation', '原文沒有之數字：99'],
    },
])

export default { H1_FRONT, H1_MATERIAL, H1_NOTES }
