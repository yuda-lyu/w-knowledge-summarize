// unit-summarize-panel-votes.test.mjs — 判定小組一席回覆之讀法(core/standards/panelVotes):各判定小組共用之單一實作
// 規則(規則帳本 STD-16;panelVotes 檔頭【讀法】):
//   V1 裁決值與理由只收字串:裁決值去頭尾空白並轉小寫、理由壓成單行;非字串者為空字串,不轉為文字;非一般物件之項為不合格
//   V2 編號只收整數之數字;字串、布林、陣列、小數等之項不採,也不與正確之票併成同編號矛盾
//   V3 只收本席所見之項(集合或函數);未給不限
//   V4 同編號重複而兩票不同者作廢為缺票,其後再有相同之票亦不恢復;相同者保留首票;不合格之票與有效之票亦算不同
//   V5 設定之檢核:缺 voteOf、鍵給了而無效、不認得之鍵即拋;呼叫端之函數拋錯者原樣拋出
//   V6 呼叫端之形狀:回覆本身為清單者、{ checks } 者,各給其清單;單票驗證收到 (項, 編號)
//   V7 忠實性覆核(standards/faithCheck)依之:理由非字串者不通過字數下限
// 執行:自套件根 node <mocha> test/unit-summarize-panel-votes.test.mjs(純函數,無暫存、不連網)

import assert from 'node:assert/strict'
import { VERDICT_MIN_REASON, verdictFieldsOf, votesByIndexOf } from '../src/core/standards/panelVotes.mjs'
import { PANEL_UNSURE } from '../src/core/standards/panel.mjs'
import { checkFaithVerdictOf, seatFaithVotesOf } from '../src/standards/faithCheck.mjs'

const REASON = '一句話重點寫成普遍成立，原文只限乙地'
/** 轉為文字後長於理由下限之非字串 */
const NOT_TEXT = [{}, { text: REASON }, [REASON], [REASON, REASON], 1234567890123, true, new Date(1), () => REASON, null, undefined, Number.NaN]

describe('unit-summarize-panel-votes', function() {

    it('V1 verdictFieldsOf:字串者正規化;非字串者為空字串;非一般物件回 null;理由之下限為 10 字', () => {
        assert.equal(VERDICT_MIN_REASON, 10)
        assert.deepEqual(verdictFieldsOf({ verdict: ' SaMe\n', reason: ' 兩者\n談的是　同一件事 ', index: 1 }), { verdict: 'same', reason: '兩者 談的是 同一件事' })
        for (const x of NOT_TEXT) {
            assert.deepEqual(verdictFieldsOf({ verdict: 'same', reason: x }), { verdict: 'same', reason: '' }, String(x))
            assert.deepEqual(verdictFieldsOf({ verdict: x, reason: REASON }), { verdict: '', reason: REASON }, String(x))
        }
        assert.deepEqual(verdictFieldsOf({}), { verdict: '', reason: '' })
        for (const x of [null, undefined, 'same', 1, true, ['same'], () => 1]) assert.equal(verdictFieldsOf(x), null, String(x))
    })

    it('V2 編號只收整數之數字:其餘之項不採,也不與正確之票併成同編號矛盾', () => {
        const voteOf = (raw) => raw.v
        const keysOf = (index) => [...votesByIndexOf([{ index, v: 'a' }], { voteOf }).keys()]
        for (const i of [1, 0, -3, 1e6]) assert.deepEqual(keysOf(i), [i])
        for (const i of ['1', ' 1 ', '01', '0x1', '', ' ', true, false, [1], ['1'], [], {}, null, undefined, 1.5, '1.5', Number.NaN, Infinity, 1n, new Date(1)]) {
            assert.deepEqual(keysOf(i), [], String(i))
            assert.deepEqual([...votesByIndexOf([{ index: 1, v: 'a' }, { index: i, v: 'b' }], { voteOf })], [[1, 'a']], String(i))
        }
        // 項不是物件者略過,voteOf 不收到
        assert.deepEqual([...votesByIndexOf([null, undefined, 1, 'x', [1], { index: 2, v: 'a' }], { voteOf })], [[2, 'a']])
        for (const items of [undefined, null, {}, { checks: [{ index: 1, v: 'a' }] }, 'x', 1]) assert.equal(votesByIndexOf(items, { voteOf }).size, 0, String(items))
    })

    it('V3 只收本席所見之項:集合或 (編號) => 是否;未給(undefined、null)不限;不採之項不驗其票', () => {
        const items = [{ index: 1 }, { index: 2 }, { index: 9 }]
        const seenBy = (seen) => {
            const asked = []
            const voteOf = (raw, i) => {
                asked.push(i)
                return 'a'
            }
            return [[...votesByIndexOf(items, { voteOf, seen }).keys()], asked]
        }
        assert.deepEqual(seenBy(new Set([1, 2, 3])), [[1, 2], [1, 2]])
        assert.deepEqual(seenBy((i) => i < 9), [[1, 2], [1, 2]])
        assert.deepEqual(seenBy(new Set()), [[], []])
        for (const none of [undefined, null]) assert.deepEqual(seenBy(none), [[1, 2, 9], [1, 2, 9]])
    })

    it('V4 同編號之重複:不同者作廢為缺票且不恢復;相同者保留首票;不確定、不合格與有效之票亦算不同;回 undefined 者同 null', () => {
        const A = { verdict: 'a' }
        const B = { verdict: 'b' }
        const voteOf = (raw) => raw.v
        const of = (...vs) => votesByIndexOf(vs.map((v) => ({ index: 1, v })), { voteOf }).get(1)
        assert.deepEqual([of(A, B), of(A, B, A), of(A, B, B, A, A)], [null, null, null])
        assert.deepEqual([of(A, PANEL_UNSURE), of(PANEL_UNSURE, A), of(A, null), of(null, A), of(A, undefined), of('a', 'b'), of('a', A)], Array.from({ length: 7 }, () => null))
        assert.deepEqual([of(PANEL_UNSURE, PANEL_UNSURE), of('a', 'a'), of(null, undefined), of(undefined)], [PANEL_UNSURE, 'a', null, null])
        const first = { verdict: 'a', by: [1, 2] }
        assert.ok(of(first, { by: [1, 2], verdict: 'a' }) === first, '內容相同(鍵序不同)者保留首票')
        assert.equal(of(first, { verdict: 'a', by: [2, 1] }), null)
        // 一項之矛盾不影響他項;依首次出現之序
        assert.deepEqual([...votesByIndexOf([{ index: 3, v: A }, { index: 1, v: A }, { index: 3, v: B }, { index: 2, v: 'x' }], { voteOf })], [[3, null], [1, A], [2, 'x']])
    })

    it('V4 相同之定義由呼叫端給:只在兩票皆為物件時詢問', () => {
        const asked = []
        const same = (a, b) => {
            asked.push([a, b])
            return a.verdict === b.verdict
        }
        const of = (...vs) => votesByIndexOf(vs.map((v) => ({ index: 1, v })), { voteOf: (raw) => raw.v, same }).get(1)
        const a1 = { verdict: 'a', reason: '甲' }
        const a2 = { verdict: 'a', reason: '乙' }
        assert.ok(of(a1, a2) === a1)
        assert.equal(of(a1, { verdict: 'b' }), null)
        assert.equal(asked.length, 2)
        for (const [x, y] of [[a1, PANEL_UNSURE], [null, a1], [PANEL_UNSURE, PANEL_UNSURE], ['a', 'b'], [a1, a1]]) of(x, y)
        assert.equal(asked.length, 2, '其餘以全等判')
        assert.equal(votesByIndexOf([{ index: 1, v: a1 }, { index: 1, v: a2 }], { voteOf: (raw) => raw.v, same: null }).get(1), null, 'same 為 null 者視為未給')
    })

    it('V5 設定之檢核與拋錯:先於讀任何一項', () => {
        const items = [{ index: 1 }]
        for (const o of [{}, { voteOf: undefined }, { voteOf: null }, undefined, null]) assert.throws(() => votesByIndexOf(items, o), /^Error: invalid o\.voteOf: must be a function$/)
        assert.throws(() => votesByIndexOf([], {}), /invalid o\.voteOf/)
        const voteOf = () => assert.fail('不應驗票')
        assert.throws(() => votesByIndexOf(items, { voteOf: 'x' }), /^Error: invalid o\.voteOf: must be a function$/)
        for (const seen of [[1], 'x', 1, {}, new Map(), true]) assert.throws(() => votesByIndexOf(items, { voteOf, seen }), /^Error: invalid o\.seen: must be a Set or a function$/, String(seen))
        for (const same of ['x', 1, {}, true]) assert.throws(() => votesByIndexOf(items, { voteOf, same }), /^Error: invalid o\.same: must be a function$/, String(same))
        assert.throws(() => votesByIndexOf(items, { voteOf, indices: new Set([1]) }), /^Error: votesByIndexOf 之 o 含不認得之鍵：indices（可用：voteOf、seen、same）$/)
        for (const o of ['x', 5, [voteOf]]) assert.throws(() => votesByIndexOf(items, o), /^Error: invalid o: must be a readable object$/, String(o))
        const boom = () => {
            throw new Error('壞')
        }
        assert.throws(() => votesByIndexOf(items, { voteOf: boom }), /^Error: 壞$/)
        assert.throws(() => votesByIndexOf(items, { voteOf: () => 'a', seen: boom }), /^Error: 壞$/)
        assert.throws(() => votesByIndexOf([{ index: 1 }, { index: 1 }], { voteOf: () => ({}), same: boom }), /^Error: 壞$/)
    })

    it('V6 呼叫端之形狀:回覆本身為清單而單票驗證須該項之現值者、回覆為 { checks } 而所見以函數給者,皆得逐項票', () => {
        // 回覆本身為清單;單票驗證依編號取該項之現值(改成同值者不算改)
        const current = new Map([[1, '甲'], [2, '乙']])
        const typeVoteOf = (raw, i) => {
            const { verdict, reason } = verdictFieldsOf(raw) ?? {}
            if (verdict === PANEL_UNSURE) return PANEL_UNSURE
            if (verdict === 'keep') return { verdict, reason }
            if (verdict === 'retype' && raw.to !== current.get(i) && reason.length >= VERDICT_MIN_REASON) return { verdict, reason, to: raw.to }
            return null
        }
        const list = [{ index: 1, verdict: 'retype', to: '甲', reason: REASON }, { index: 2, verdict: 'retype', to: '甲', reason: REASON }, { index: 3, verdict: 'keep' }, { index: '2', verdict: 'keep' }]
        assert.deepEqual([...votesByIndexOf(list, { voteOf: typeVoteOf, seen: new Set([1, 2]) })], [[1, null], [2, { verdict: 'retype', reason: REASON, to: '甲' }]])
        // 回覆為 { checks }
        const json = { checks: [{ index: 1, verdict: 'same', reason: '甲' }, { index: 1, verdict: 'same', reason: '乙' }, { index: 5, verdict: 'same', reason: '' }] }
        const m = votesByIndexOf(json?.checks, { seen: (i) => i >= 1 && i <= 2, voteOf: (raw) => verdictFieldsOf(raw), same: (a, b) => a.verdict === b.verdict })
        assert.deepEqual([...m], [[1, { verdict: 'same', reason: '甲' }]])
    })

    it('V7 忠實性覆核:理由非字串者以空理由計(unfaithful 不通過字數下限、faithful 之理由為空字串);裁決值非字串者為缺票;編號非整數數字者不採', () => {
        for (const reason of NOT_TEXT) {
            assert.equal(checkFaithVerdictOf({ verdict: 'unfaithful', reason }), null, String(reason))
            assert.deepEqual(checkFaithVerdictOf({ verdict: 'faithful', reason }), { verdict: 'faithful', reason: '' }, String(reason))
        }
        for (const verdict of [['faithful'], { toString: () => 'faithful' }, 1, null, undefined, '']) assert.equal(checkFaithVerdictOf({ verdict, reason: REASON }), null, String(verdict))
        for (const raw of [null, undefined, 'faithful', ['faithful']]) assert.equal(checkFaithVerdictOf(raw), null)
        assert.deepEqual(checkFaithVerdictOf({ verdict: 'unfaithful', reason: '甲'.repeat(10) }), { verdict: 'unfaithful', reason: '甲'.repeat(10) })
        assert.equal(checkFaithVerdictOf({ verdict: 'unfaithful', reason: '甲'.repeat(9) }), null)
        const checks = [{ index: 1, verdict: 'faithful' }, { index: '1', verdict: 'unfaithful', reason: REASON }, { index: 2, verdict: 'faithful' }, { index: 2, verdict: 'unfaithful', reason: { text: REASON } }]
        assert.deepEqual([...seatFaithVotesOf({ checks }, new Set([1, 2]))], [[1, { verdict: 'faithful', reason: '' }], [2, null]])
    })
})
