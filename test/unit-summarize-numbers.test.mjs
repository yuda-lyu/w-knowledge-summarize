// 數字紮根(SS4)之判準與讀法(規則帳本 STD-02):每案為 [受檢文字, 材料, 應列為未紮根者];
//   「不得放行」與「不得誤殺」成對,一方收緊時另一方須仍綠
import assert from 'assert/strict'
import * as N from '../src/core/standards/numbers.mjs'

const run = (cases) => {
    for (const [out, mat, want] of cases) assert.deepEqual(N.ungroundedNumbers(out, mat), want, `「${out}」對「${mat}」`)
}

describe('數字紮根(SS4)', () => {

    // STD-02:帶量級單位者比對換算後之值;未換算之值須材料另有同一量級之字樣
    it('帶量級之數字不得只憑尾數:原文只有「5 個」者「5 億」未紮根;異量級之字樣不算', () => {
        run([
            ['營收 5 億元', '共有 5 個據點', ['5 億']],
            ['約 3 萬人', '有 3 場活動', ['3 萬']],
            ['約 1.5 兆元', '每人 1.5 公升', ['1.5 兆']],
            ['營收 5 億元', '5 個據點、3 百萬人', ['5 億']],
            ['營收 5 百萬元', '5 個據點、3 億人', ['5 百萬']],
        ])
    })

    it('帶量級之數字:同一量級之字樣在表頭、縮寫、簡體、外文或 SI 前綴者,未換算之值照算', () => {
        run([
            ['營收 125 百萬元', '單位:百萬元\n營收 125', []],
            ['營收 125 百萬元', 'Revenue (in millions): 125', []],
            ['營收 125 百萬美元', 'Revenue (US$ m) 125', []],
            ['營收 125 百萬美元', 'Revenue ($mm) 125', []],
            ['營收 1234 千元', 'Revenue ($\'000) 1,234', []],
            ['營收 12 十億歐元', 'Umsatz 12 Milliarden', []],
            ['約 3 萬人', '约3万人', []],
            ['規模 2.3 億元', '规模2.3亿元', []],
            ['規模 1.5 兆元', '规模1.5万亿元', []],
            ['約 5 萬人', '5만 명', []],
            ['裝置容量 5 千瓦', 'a 5 kW system', []],
            ['裝置容量 3 百萬瓦', 'a 3-megawatt plant', []],
            ['裝置容量 3 兆瓦', 'a 3 MW plant', []],
            ['深 100 m', '深 100 公尺', []],
        ])
        // 兆只於計量單位之 M 前綴時作 10⁶,百萬(million)不算
        run([['規模 3 兆元', '3 plants, 2 million users', ['3 兆']]])
    })

    it('換算後之值照舊比對;「萬億」為一個量級(1.5 萬億 對 1.5 trillion)', () => {
        run([
            ['營收 50 億元', 'revenue of $5 billion', []],
            ['營收 5 億元', 'revenue of $0.5B', []],
            ['規模 1.5 萬億元', '1.5 trillion', []],
            ['規模 1.5 萬億元', '每人 1.5 公升、3 萬人', ['1.5 萬億']],
        ])
        assert.equal(N.outputNumbers('1.5 萬億')[0].abs, 1.5e12)
    })

    // STD-02:單位之後界只對英文字母單位有效
    it('英文字母單位之後緊接字母者不是該單位(12 months 不是 12 m);中文與符號單位之後緊接字母者照算', () => {
        const raws = (t) => N.outputNumbers(t).map((o) => o.raw)
        for (const [text, want] of [
            ['工期 12 months', ['12']], ['重 20 kg', ['20']], ['共 12 bits', ['12']], ['工期 5 months', []],
            ['共 12 m', ['12 m']], ['共 20 k,', ['20 k']], ['營收 3 billion', ['3 billion']],
            ['售價 3 萬USD', ['3 萬']], ['成長 5%YoY', ['5%']], ['為期 3 年Q1', ['3 年']],
        ]) assert.deepEqual(raws(text), want, text)
        assert.deepEqual([...N.numberSet('工期 12 months,售價 3 萬USD')], ['12', '30000'])
    })

    // STD-02:百分比、基點同一原則
    it('百分比與基點不得只憑尾數:原文只有「30 家」「3000 家」者「30%」未紮根;「50 家」不支持「50 個基點」', () => {
        run([
            ['成長 30%', '共 30 家公司', ['30%']],
            ['成長 30%', '共 3000 家公司', ['30%']],
            ['調升 50 個基點', '共 50 家公司', ['50 個基點']],
            ['調升 0.5 個百分點', '共 50 家公司', ['0.5 個百分點']],
            ['約 50%', '每季 a quarter of 50 firms', ['50%']],
        ])
    })

    it('百分比與基點:材料以百分比、成、分數詞或基點寫成,或表頭有字樣者照算', () => {
        run([
            ['佔 30%', '三成的樣本', []],
            ['佔 30%', '百分之三十', []],
            ['佔 30%', '30 per cent', []],
            ['佔 30%', '30 percentage points', []],
            ['約 50%', 'around half of all samples', []],
            ['約 25%', 'a quarter of all samples', []],
            ['降 0.5%', 'cut by 50 bps', []],
            ['比率 4.5%', '項目（%）\n比率 4.5', []],
            ['比率 4.5%', 'Ratio, percent\n4.5', []],
            ['降 50 個基點', 'cut by 0.5 percentage points', []],
            ['差 120 個基點', 'Spread (bps)\n120', []],
            ['差 1.2%', 'Spread (bps)\n120', []],
            ['差 50 個基點', '項目（%）\n差 0.5', []],
        ])
    })

    // STD-02:兩側先去識別碼;網址之界線與正體判定同一份
    it('識別碼之後之中文為本文:緊接網址、DOI、arXiv 編號之數字照檢,材料側亦照收', () => {
        run([
            ['見https://example.com/a，產量成長77%', '無', ['77%']],
            ['見https://example.com/a產量成長77%', '無', ['77%']],
            ['見https://example.com/a？2024 年起', '無', ['2024 年']],
            ['見www.example.com/a，成長77%', '無', ['77%']],
            ['見10.1234/abc.5，樣本為88筆', '無', ['88']],
            ['見10.1234/abc樣本為88筆', '無', ['88']],
            ['見arXiv:2401.01234，樣本為99筆', '無', ['99']],
            ['見arXiv:2401.01234樣本為99筆', '無', ['99']],
            ['樣本為88筆', '見https://example.com/a，樣本為88筆', []],
        ])
    })

    it('識別碼之內之數字不受檢:路徑、大寫、www、未編碼之中文路徑、全形字元、帶括號之 DOI', () => {
        run([
            ['見 https://example.com/a/2024/123456', '無', []],
            ['見 HTTPS://EXAMPLE.com/2024/123456 與 www.example.com/998', '無', []],
            ['見https://example.com/搜尋/2024', '無', []],
            ['見ｈｔｔｐｓ：／／example.com/2024', '無', []],
            ['doi 10.1016/0304-405X(93)90023-5', '無', []],
            ['arXiv：2401.01234', '無', []],
        ])
        assert.equal(N.stripIdentifiers('見https://example.com/a，週期 1,000 年'), '見 、週期 1000 年')
    })

    // STD-02:慣用語不抽,只排除確定之用法
    it('慣用語不當數字:十分重要、千萬別、萬一、萬分感謝與助動詞之 May', () => {
        run([
            ['歷時 10 天', '這十分重要', ['10 天']],
            ['損失 1000 萬元', '千萬別這樣做', ['1000 萬']],
            ['損失 1000 萬元', '千萬記得備份，千萬不可省略，千萬要留意', ['1000 萬']],
            ['共 1 萬人', '萬一失敗，萬分感謝', ['1 萬']],
            ['共 5 月', 'May cause drowsiness', ['5 月']],
        ])
        assert.deepEqual(N.materialValues('這十分重要，千萬別忘，萬一有誤，萬分抱歉'), [])
    })

    it('慣用語之反例:可能為數字者照抽(十分鐘、十分之一、十點十分、千萬元、五千萬不止、萬分之一、日年月相鄰或介詞後之 May)', () => {
        run([
            ['歷時 10 分鐘', '歷時十分鐘', []],
            ['10 分之 1', '十分之一', []],
            ['第 10 分位', '十分位數', []],
            ['滿分 10 分', '滿分為十分。', []],
            ['10:10 出發', '十點十分出發', []],
            ['共 30 分', '得三十分且領先', []],
            ['損失 1000 萬元', '損失千萬元', []],
            ['損失 1000 萬元', '損失千萬不等', []],
            ['損失 5000 萬元', '損失五千萬不止', []],
            ['共 31000 人', '三萬一千人', []],
            ['5 月 12 日', 'on May 12', []],
            ['5 月', '12 May 2024', []],
            ['5 月', '2024 May', []],
            ['5 月', 'in May', []],
            ['5 月', 'by mid-May', []],
            ['5 月', 'May–June', []],
            ['5 月', 'April and May', []],
            ['5 月', 'May, 2024', []],
        ])
        assert.deepEqual(N.materialValues('萬分之五').includes(5), true)
    })

    // STD-02:材料側另加之讀法,不取代原讀法
    it('材料側:小數逗號、空白千分位(含不換行空白)、科學記號皆讀得', () => {
        run([
            ['成長 3.5%', 'croissance de 3,5 %', []],
            ['規模 150 萬', '1,5 million', []],
            ['比重 0.125', '0,125', []],
            ['總額 1234.56', '1.234,56 €', []],
            ['總額 12345.6', '12 345,6 €', []],
            ['共 1234567 人', '1 234 567 personnes', []],
            ['共 12345 人', '12\u00a0345 personnes', []],
            ['共 12345 人', '12\u202f345 personnes', []],
            ['約 0.000032', 'about 3.2e-5.', []],
            ['約 0.000032', 'about 3.2 × 10-5 mol', []],
            ['約 1500', '1.5 × 10^3', []],
        ])
    })

    it('材料側:另加之讀法不取代原讀法,千分位與列舉不作小數', () => {
        run([
            ['共 3500 人', '3,500 人', []],
            ['比重 3.5', '3,500 人', ['3.5']],
            ['比重 1.2', '1,2,3', ['1.2']],
            ['共 12 項、345 人', '12 345', []],
            ['共 1023 件', '10²³', []],
        ])
        const vals = N.materialValues('1,234 與 3,5 與 12 345')
        for (const v of [1234, 3, 5, 3.5, 12, 345, 12345]) assert.ok(vals.includes(v), `應含 ${v}`)
    })

    it('受檢側:科學記號為一個數,不拆讀;有效數字或指數不符即未紮根;極小之值不與 0 相符', () => {
        run([
            ['濃度 3.2e-5', 'about 3.2 × 10⁻⁵', []],
            ['約 6.02 × 10²³', '6.02e23', []],
            ['約 6.02 × 10^{23}', '6.02 \\times 10^{23}', []],
            ['約 10^5 次', '100,000 times', []],
            ['濃度 3.2e-5', '0.000032', []],
            ['濃度 3.2e-5', 'about 3.2e-6', ['3.2e-5']],
            ['濃度 3.3e-5', 'about 3.2e-5', ['3.3e-5']],
            ['電荷 1.6e-19', '共 0 件', ['1.6e-19']],
        ])
        const outs = N.outputNumbers('甲 12 件，乙 3.2e-5，丙 34 件')
        assert.deepEqual(outs.map((o) => o.raw), ['12', '3.2e-5', '34'], '依出現之序')
        for (const o of outs) assert.deepEqual(Object.keys(o), ['raw', 'i', 'num', 'abs', 'pairs'])
    })

    it('超過安全整數之整數以數字字串比對:末位不同即未紮根;由科學記號所得者以值比對;約數照舊依末尾之 0', () => {
        run([
            ['編號 9007199254740993', '編號 9007199254740992', ['9007199254740993']],
            ['編號 9007199254740993', '編號 9,007,199,254,740,993', []],
            ['共 1000000000000000000', '1e18', []],
            ['約 10000000000000000000', '9.9e18', []],
        ])
        assert.equal(N.numberSet('9007199254740993 與 9007199254740992').size, 2)
        assert.deepEqual([...N.numberSet('距離 1.5 億公里')], ['150000000'])
    })

    // STD-02:量級字樣之全表。每一字樣只為同一量級之依據(對其餘量級皆不算)
    it('量級之字樣逐一:只支持同一量級之未換算值', () => {
        const rows = [
            ['千', '千 仟 thousand tausend', 'k'], ['萬', '萬 万', ''], ['百萬', '百萬 百万 million millionen millones', 'm mn mln mio mil'], ['千萬', '千萬 千万 crore', 'cr'],
            ['億', '億 亿', ''], ['十億', '十億 十亿 billion milliard milliarde milliarden', 'b bn bln mrd'], ['百億', '百億 百亿', ''], ['千億', '千億 千亿', ''],
            ['兆', '萬億 万亿 兆 trillion', 't tn trn'], ['lakh', 'lakh lac', ''],
        ]
        const list = (s) => s.split(' ').filter(Boolean)
        const mats = [
            ...rows.flatMap(([u, words, short]) => [...list(words).map((w) => [u, `單位:${w}\n12`]), ...list(short).map((w) => [u, `Revenue (US$ ${w})\n12`])]),
            ['千', '7천 명, 12'], ['萬', '7만 명, 12'], ['億', '7억 원, 12'], ['兆', '7조 원, 12'], ['百萬', 'Revenue ($mm)\n12'], ['百萬', 'IN MILLIONS\n12'], ['千', 'Revenue (’000)\n12'],
        ]
        assert.equal(mats.length, 53)
        for (const [own, mat] of mats) for (const [u] of rows) assert.deepEqual(N.ungroundedNumbers(`共 12 ${u}`, mat), u === own ? [] : [`12 ${u}`], `「12 ${u}」對「${mat}」`)
    })

    it('計量單位之 SI 前綴逐一:只支持同一量級;兆另可為 M(兆瓦)', () => {
        for (const [p, own] of [['k', ['千']], ['K', ['千']], ['kilo', ['千']], ['M', ['百萬', '兆']], ['mega', ['百萬', '兆']], ['G', ['十億']], ['giga', ['十億']], ['T', ['兆']], ['tera', ['兆']]]) {
            const mat = `a 5 ${p}${p.length > 1 ? 'watt' : 'W'} unit`
            for (const u of ['千', '百萬', '十億', '兆']) assert.deepEqual(N.ungroundedNumbers(`容量 5 ${u}瓦`, mat), own.includes(u) ? [] : [`5 ${u}`], `「5 ${u}瓦」對「${mat}」`)
        }
    })

    it('百分比與基點之字樣逐一:表頭有其一者,未換算之值照算;沒有者不算', () => {
        for (const w of ['%', '百分比', 'percent', 'per cent', 'pct', 'Prozent', 'pour cent', 'por ciento', 'per cento', 'パーセント', '퍼센트']) run([['比率 12%', `單位:${w}\n12`, []]])
        for (const w of ['基點', '基点', 'bp', 'bps', 'basis point', 'basis points']) run([['差 12 個基點', `單位:${w}\n12`, []], ['比率 12%', `單位:${w}\n12`, ['12%']]])
        run([['差 12 個基點', '單位:人\n12', ['12 個基點']], ['差 1.1%', 'Spread (bps)\n11020', []]])
    })

    it('慣用語之前接數字者照抽:五千萬不算多、三萬一、三萬分、每萬一萬', () => {
        run([
            ['損失 5000 萬元', '損失五千萬不算多', []],
            ['編號 30001', '編號三萬一，止', []],
            ['累計 30000 分', '累計三萬分', []],
            ['共 10000 元', '每萬一萬元', []],
        ])
    })

    it('May 之為月份:與他月並列、介詞或日與年在旁者逐一;其餘不算;相隔逾 24 字元者不算在旁', () => {
        const yes = ['May 12', 'May, 2024', 'May ’24', 'May of 2024', 'May and June', 'May to June', 'May or June', 'May through June', 'May/June', 'May Sept', '12 May', '1st May', '12 of May', '2024/May', 'June and May',
            'Jun. to May', 'June/May', 'In May', 'of May', 'by May', 'since May', 'until May', 'from May', 'during May', 'before May', 'after May', 'between May', 'last May', 'next May', 'this May', 'early May',
            'late May', 'each May', 'every May', `May${' '.repeat(23)}1`, `in${' '.repeat(22)}May`]
        const no = ['May I ask', 'costs, and May I add', '條款(May)12 項', 'Theresa May said', `May${' '.repeat(24)}1`, `in${' '.repeat(23)}May`]
        for (const s of yes) assert.equal(N.materialValues(s).includes(5), true, s)
        for (const s of no) assert.equal(N.materialValues(s).includes(5), false, s)
    })

    it('識別碼去除後之文字逐字:網址、DOI、arXiv 代以空白;上標記號與次方;未給者為空字串', () => {
        const cases = [
            ['甲www.example.com乙', '甲 乙'], ['見10.1234/abc.5樣本', '見 樣本'], ['見arXiv:2401.01234樣本', '見 樣本'], [null, ''], [undefined, ''], ['1,234,567 與 1,23', '1234567 與 1,23'],
            ['undefined 與 1,234', 'undefined 與 1234'], ['R²0.9794', 'R 0.9794'], ['10⁵ 次', '10^5 次'],
        ]
        for (const [s, want] of cases) assert.equal(N.stripIdentifiers(s), want, String(s))
        assert.equal(N.stripIdentifiers('甲12', null), '甲12')
        for (const bad of ['x', [1], [/x/], {}]) assert.throws(() => N.stripIdentifiers('x', bad), /stripPatterns/)
    })

    it('呼叫端之識別碼樣式於每一函數皆生效;材料可為陣列', () => {
        const opt = { stripPatterns: [/第\d+號/g] }
        assert.deepEqual(N.outputNumbers('第12345號、13 年', opt).map((o) => o.raw), ['13 年'])
        assert.deepEqual([...N.numberSet('第12345號、13 年', opt)], ['13'])
        assert.deepEqual(N.materialValues('第12345號、13 年', opt), [13])
        assert.deepEqual(N.materialExactValues('第12345號、13 年', opt), [])
        assert.deepEqual(N.ungroundedNumbers('第12345號、13 年', '第13號', opt), ['13 年'])
        assert.deepEqual(N.ungroundedNumbers('共 45 件', '第12345號', opt), ['45'])
        assert.deepEqual(N.materialValues(['甲 12', '乙 34']), [12, 34])
        assert.deepEqual(N.materialExactValues(['12345', '甲']).includes(123), true)
    })

    it('科學記號之輸出逐欄:值、精度、位置;純次方;超出範圍者不當一個數', () => {
        assert.deepEqual(N.outputNumbers('甲 1.5e4 乙 34 件、10^5'), [
            { raw: '1.5e4', i: 2, num: 15000, abs: 15000, pairs: [[15000, 1000]] },
            { raw: '34', i: 10, num: 34, abs: 34, pairs: [[34, 1]] },
            { raw: '10^5', i: 15, num: 100000, abs: 100000, pairs: [[100000, 100000]] },
        ])
        assert.deepEqual(N.outputNumbers('甲 1.5e400 乙 1.5e-400').map((o) => o.num).filter((x) => x === 0 || !Number.isFinite(x)), [])
        assert.deepEqual(N.materialValues('1.5e400').filter((x) => !Number.isFinite(x)), [])
        run([['共 100000 次', '10^5 times', []], ['約 10⁻⁵', '0.00001', []], ['比重 .041', '.041', []]])
    })

    it('超過安全整數者:前導零不計;帶量級或由量級換算者以值比對;小數不在此列', () => {
        run([
            ['編號 0009007199254740993', '編號 9007199254740993', []],
            ['編號 9007199254740993', '編號 0009007199254740993', []],
            ['共 12000000000000000000', '共 12000000 兆', []],
            ['共 9007199254740993 萬', '共 90071992547409930000', []],
            ['共 9007199254740993 萬', '共 5 件', ['9007199254740993 萬']],
        ])
        assert.deepEqual([...N.numberSet('p 值 .041、9007199254740993 萬')], ['0.041', '90071992547409920000'])
    })

    it('材料值逐一:百分比與基點之換算、空白千分位與小數逗號帶量級、陣列以換行相接、慣用語去除後前後仍分開', () => {
        const vals = (m) => N.materialValues(m).sort((a, b) => a - b)
        const exact = [
            ['調升 50 個基點', [0.5, 50]], ['上升 30%', [30, 3000]], ['佔三成', [30]], ['June 5', [5, 6]], ['as they May. Next', []], [['3', '500 人'], [3, 500]],
        ]
        for (const [m, want] of exact) assert.deepEqual(vals(m), want, String(m))
        const has = [['百分之三十', [30]], ['約 12 345 萬元', [12345, 123450000]], ['約 3,5 億元', [3.5, 350000000]], ['約 2 billion萬分thanks', [2, 2e9]]]
        for (const [m, want] of has) {
            assert.deepEqual(want.filter((x) => !vals(m).includes(x)), [], m)
            assert.deepEqual(vals(m).filter((x) => !Number.isFinite(x)), [], m)
        }
        run([
            ['調整 2970 個基點', '上升 30%', ['2970 個基點']],
            ['上升 0.505%', '調升 50 個基點', ['0.505%']],
            ['上升 0.495%', '調升 50 個基點', ['0.495%']],
            ['約 50%', '共五件', ['50%']],
            ['共 9007199254740993 件', '共 9007199254740993 千件', []],
            ['約 1.5e400', '', ['1.5']],
        ])
    })

    it('黏連數字之切段只供逐字相等:帶小數之值不經進位而相符', () => {
        run([['共 2.5 倍', '編號 30345', ['2.5 倍']], ['共 303 件', '編號 30345', []], ['成長 110%', '基數 1.1 倍、增幅 %,編號 11012', []]])
        // 切段含 0 者:極小之值不與之相符,值恰為 0 者照舊相符
        run([['比重 3.2e-12', '編號 12300', ['3.2e-12']], ['約 0.0000000001', '編號 10000', ['0.0000000001']], ['值 0.0', '編號 1230000', []]])
        assert.deepEqual(N.materialExactValues(['123', '456']), [])
    })
})
