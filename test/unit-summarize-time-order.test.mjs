// unit-summarize-time-order.test.mjs — 時刻之先後以時刻比較(時區表示可不同),不比字面
// 規則(規則帳本 SUM-25;抓取套件之 timeOrderOf、byRetryTierFifo):
//   T1 取件之序(poolOrderOf)之收錄時刻以時刻比較;未給或無法解析者排同層之最後;時刻相同者依 id
//   T2 預篩確認之佇列依判定時刻,以時刻比較;未記或無法解析者最先;時刻相同者依 id
//   T3 守門:src 不得直接以大小於、cmp、localeCompare、無比較函數之 sort 比時刻字串;新增之時刻欄須登記(判定與其盲點見抓取套件之 test/tools/timeCompareScan)
// 作法:各站以「字面之序與時刻之序相反」之一對為輸入——晚 2026-09-01T01:00:00Z(01:00)、早 2026-09-01T08:30:00+08:00(00:30 UTC)
// 執行:自套件根 node <mocha> test/unit-summarize-time-order.test.mjs(記憶體集合,不寫檔、不連網;替身 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { stageTriage } from '../src/stages/triageStage.mjs'
import { poolOrderOf } from '../src/stores/docStatus.mjs'
import { resolveSummarizeSettings } from '../src/core/summarizeSettings.mjs'
import { PKG_ROOT } from './tools/summarizeTestKit.mjs'
import { memStore, nullLogger, sourceFilesOf, TIME_NAMES, timeCompareSitesOf, timeLikeNamesOf } from './tools/captureForTest.mjs'

const LATE = '2026-09-01T01:00:00Z'
const EARLY = '2026-09-01T08:30:00+08:00'
/** 無法解析之時刻值:只給日期、省略時差、非時刻之字、比任何時刻字面都大者、非字串 */
const BAD = ['2026-09-01', '2026-09-01T00:00:00', '昨天', '~', 9e15, null, undefined]
const clock = { iso8: () => '2026-10-06T12:00:00+08:00', nowMs: () => Date.parse('2026-10-06T12:00:00+08:00') }

describe('unit-summarize-time-order', function() {

    describe('T1 取件之序(poolOrderOf)', function() {
        const idsOf = (rows) => [...rows].sort(poolOrderOf('summarizeTries')).map((r) => r.id)

        it('收錄時刻以時刻比較:早者先取,不依字面、亦不依輸入順序', () => {
            const rows = [{ id: 'a', collectedAt: LATE }, { id: 'b', collectedAt: EARLY }]
            assert.deepEqual([idsOf(rows), idsOf([...rows].reverse())], [['b', 'a'], ['b', 'a']])
        })

        it('未給或無法解析者排同層之最後(次數、層級仍在先);彼此依 id;時刻相同(表示不同)者依 id', () => {
            for (const bad of BAD) {
                const rows = [{ id: 'a', collectedAt: bad }, { id: 'b', collectedAt: LATE }, { id: 'c', collectedAt: EARLY }, { id: 'd', summarizeTries: 1, collectedAt: EARLY }]
                assert.deepEqual(idsOf(rows), ['c', 'b', 'a', 'd'], String(bad))
            }
            assert.deepEqual(idsOf([{ id: 'y', collectedAt: '昨天' }, { id: 'x' }, { id: 'z', collectedAt: '2026-09-01' }]), ['x', 'y', 'z'])
            assert.deepEqual(idsOf([{ id: 'b', collectedAt: '2026-09-01T00:30:00Z' }, { id: 'a', collectedAt: EARLY }]), ['a', 'b'])
        })
    })

    describe('T2 預篩確認之佇列', function() {

        /** 待確認之數篇跑一輪、每輪名額一篇:回傳確認到之文件 id */
        const confirmed = async (rows) => {
            const docs = memStore(rows.map((d) => ({ status: 'raw', title: d.id, text: 'x', collectedAt: LATE, triage: 'reject-pending', triageRejectBy: 'p0', triageRejectReason: '無關', ...d })))
            const settings = resolveSummarizeSettings({ summarize: { triage: { enabled: true }, standards: { triageConfirm: { enabled: true, ai: { first: { use: 'cf' } } } } } })
            const isValidItem = (it, n) => Number.isInteger(it?.index) && it.index >= 1 && it.index <= n && typeof it.relevant === 'boolean'
            await stageTriage({
                domain: { buildPrompt: async () => 'p', isValidItem, reasonOf: () => '無關' },
                docsPerBatch: 1,
                parallel: 1,
                rounds: 1,
                callAI: async (p, c, o) => (o?.segment === 'triageConfirm' ? { ok: true, providerId: 'p-cf', data: [{ index: 1, relevant: false }] } : assert.fail('不應預篩')),
            }).run({ deps: { stores: { docs, notes: memStore(), frontier: memStore() }, clock, settings }, log: nullLogger() })
            return (await docs.select()).filter((d) => d.status === 'skip').map((d) => d.id).join()
        }

        it('依判定時刻,早者先確認:不依字面、亦不依列出順序;時刻相同(表示不同)者依 id', async () => {
            const rows = [{ id: 'a', triagedAt: LATE }, { id: 'b', triagedAt: EARLY }]
            assert.deepEqual([await confirmed(rows), await confirmed([...rows].reverse())], ['b', 'b'])
            assert.equal(await confirmed([{ id: 'b', triagedAt: '2026-09-01T00:30:00Z' }, { id: 'a', triagedAt: EARLY }]), 'a')
        })

        it('未記或無法解析者最先', async () => {
            for (const bad of BAD) assert.equal(await confirmed([{ id: 'a', triagedAt: EARLY }, { id: 'b', triagedAt: bad }]), 'b', String(bad))
        })
    })

    describe('T3 守門:src 不直接比時刻字串', function() {
        /** 本套件另有之時刻欄(抓取套件之登記以外者) */
        const OWN_TIMES = ['triagedAt', 'triageConfirmedAt', 'tagChangedAt', 'knowledgeChangedAt', 'scannedAt', 'relatedAt']
        /** 名稱像時刻而不是時刻字串者:名稱 → 理由 */
        const NOT_TIME = { charCodeAt: '字串方法', enforcedAt: '執行處(檔案:函數)之清單' }
        /** 依時刻欄之比較器(by<欄名>):其比較在 timeOrderOf 內 */
        const COMPARATOR = /^by[A-Z]\w*At$/
        /** 允許之站點:檔 → 各站之原始碼(理由:since 為毫秒之數字,與檔案之修改時間相比) */
        const ALLOWED = { 'ops/syncNotes.mjs': ['since > 0'] }
        const ROOT = `${PKG_ROOT}/src`
        const files = sourceFilesOf(ROOT)
        const srcOf = (rel) => fs.readFileSync(`${ROOT}/${rel}`, 'utf8')
        let added = []

        before(() => {
            added = OWN_TIMES.filter((k) => !TIME_NAMES.has(k))
            added.forEach((k) => TIME_NAMES.add(k))
        })
        after(() => added.forEach((k) => TIME_NAMES.delete(k)))

        it('自測:本套件之時刻欄以各種寫法比先後者皆命中;以 timeOrderOf 比者不命中', () => {
            for (const s of [
                'rows.sort((a, b) => cmp(String(a.triagedAt || ""), String(b.triagedAt || "")))', 'a.tagChangedAt < b.tagChangedAt', 'a.knowledgeChangedAt.localeCompare(b.knowledgeChangedAt)',
                'rows.map((r) => r.triageConfirmedAt).sort()', 'sortBy(rows, "relatedAt")', 'const { scannedAt: x } = o; x > y', 'cmp(a.collectedAt, b.collectedAt)',
            ]) assert.equal(timeCompareSitesOf(s).length, 1, s)
            assert.deepEqual(timeCompareSitesOf('const byTriagedAt = timeOrderOf("triagedAt"); rows.sort((a, b) => byTriagedAt(a, b) || cmp(String(a.id), String(b.id)))'), [])
        })

        it('全部原始檔之站點＝允許之站點', () => {
            assert.ok(files.length > 50, `掃描檔數 ${files.length}`)
            const got = Object.fromEntries(files.map((rel) => [rel, timeCompareSitesOf(srcOf(rel)).map((x) => x.code)]).filter(([, xs]) => xs.length))
            assert.deepEqual(got, ALLOWED)
        })

        it('欄名之登記:像時刻之名稱皆已列為時刻欄或附理由之非時刻;登記而已不存在者亦紅', () => {
            const seen = new Set(files.flatMap((rel) => [...timeLikeNamesOf(srcOf(rel))]))
            assert.deepEqual([...seen].filter((k) => !TIME_NAMES.has(k) && !Object.hasOwn(NOT_TIME, k) && !COMPARATOR.test(k)), [], '新增之時刻欄須登記於 OWN_TIMES(或附理由列於 NOT_TIME)')
            assert.deepEqual([...OWN_TIMES, ...Object.keys(NOT_TIME)].filter((k) => !seen.has(k)), [])
        })
    })
})
