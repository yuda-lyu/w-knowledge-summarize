// unit-summarize-async-domain.test.mjs — 注入之 domain 之提示詞函數可回傳 Promise:每一處皆等待其完成才送出
// 規則(出自 core/stages/aiBatchStage 之 cfg.buildPrompt、core/standards/panelRun 之 o.buildPrompt、stages 各段之 JSDoc 與 README §7):
//   D1 domain 之 buildPrompt、buildRepairPrompt、buildFaithCheckPrompt 可回傳字串或 Promise;AI 收到之提示詞一律為字串,呼叫之次序、次數、席位與落帳結果
//      與同步之 domain 完全相同(預篩主呼叫、第二席、第三席;摘要主呼叫、修補、忠實性覆核三席;重標)
//   D2 判定小組:兩席之提示詞皆組好才呼叫任何席位;組字被拒絕即不呼叫,原樣拒絕
//   D3 組提示詞所耗時間計入送出前之時間判定:組好之後剩餘不足一次呼叫者不送出、不計次(同步之 domain 本即如此)
//   D4 組字被拒絕者:預篩確認不呼叫該席位(錯誤原樣拋出,同步之 domain 本即如此)
// 執行:自套件根 node <mocha> test/unit-summarize-async-domain.test.mjs(暫存 test/_tmp/summarize-async-domain-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { memStore } from './tools/captureForTest.mjs'
import { recLog, bagCtx } from './tools/stageKit.mjs'
import { writeMd } from '../src/core/md/md.mjs'
import { runPanelPage } from '../src/core/standards/panelRun.mjs'
import { resolveSummarizeSettings } from '../src/core/summarizeSettings.mjs'
import { resolveSummarizeVocab } from '../src/core/vocab/summarizeVocab.mjs'
import { createTriageDomain } from '../src/domain/triageDomain.mjs'
import { createSummarizeDomain } from '../src/domain/noteDomain.mjs'
import { createRetagDomain } from '../src/domain/retagDomain.mjs'
import { stageTriage } from '../src/stages/triageStage.mjs'
import { stageSummarize } from '../src/stages/noteStage.mjs'
import { stageRetag } from '../src/stages/retagStage.mjs'

const TMP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), `_tmp/summarize-async-domain-${process.pid}`).replace(/\\/g, '/')
const NOW = '2026-10-05T10:00:00+08:00'
const clock = { iso8: () => NOW }
const MIN = 60_000
const VOCAB = resolveSummarizeVocab({ categories: ['方法', '風險', '其他'], claimTypes: ['實證研究', '觀點評論'], evidenceLevels: ['高', '中', '低'] })

/** 提示詞函數改為回傳 Promise(過一個計時器回合才完成)之同一 domain;其餘成員不變 */
const asyncOf = (domain) => Object.fromEntries(Object.entries(domain).map(([k, f]) => [k, /^build\w*Prompt$/.test(k)
    ? async (...a) => {
        const s = f(...a)
        await new Promise((resolve) => setTimeout(resolve, 1))
        return s
    }
    : f]))

/** 結果之可比形:暫存目錄換為固定字樣 */
const norm = (v, dir) => JSON.parse(JSON.stringify(v).replaceAll(dir, '<dir>'))

/** 記錄 AI 呼叫之替身:提示詞須為字串;answer(seat, prompt) 回傳 data */
function stubAi(answer) {
    const calls = []
    const callAI = async (prompt, check, co = {}) => {
        const seat = co.segment ? `${co.segment}:${co.spec?.use}` : 'main'
        calls.push([seat, typeof prompt === 'string' ? prompt : `〔不是字串：${Object.prototype.toString.call(prompt)}〕`])
        const data = answer(seat, String(prompt))
        return check(data) ? { ok: true, providerId: `p-${seat}`, data } : { ok: false, error: '形狀不合' }
    }
    return { calls, callAI }
}

/** run(wrap, 名稱) 以同步與回傳 Promise 之 domain 各跑一次:AI 所收之提示詞、呼叫之次序與次數、回傳、資料皆相同;回傳同步者之結果 */
async function sameAsSync(run) {
    const a = await run((domain) => domain, 'sync')
    const b = await run(asyncOf, 'async')
    assert.deepEqual(b.calls.map(([seat]) => seat), a.calls.map(([seat]) => seat), '呼叫之次序與次數')
    assert.ok(a.calls.every(([, p]) => p.length > 20 && !p.startsWith('〔')), '對照組之提示詞為字串')
    assert.deepEqual(b.calls, a.calls, 'AI 所收之提示詞')
    assert.deepEqual(b, a, '回傳與資料')
    return a
}

describe('unit-summarize-async-domain', function() {

    before(() => fs.mkdirSync(TMP, { recursive: true }))
    after(() => fs.rmSync(TMP, { recursive: true, force: true }))

    describe('D1 各段:回傳 Promise 之 domain 與同步者結果相同', () => {

        it('預篩:主呼叫、第二席確認、第三席', async () => {
            const relevant = { 'main': { A: false, B: false, C: false }, 'triageConfirm:cf': { A: false, B: true, C: true }, 'triageConfirm:cf3': { B: true, C: false } }
            const run = async (wrap) => {
                const domain = wrap(createTriageDomain({ vocab: VOCAB }))
                const docs = memStore(['A 體育', 'B 動量', 'C 模糊'].map((title, i) => ({ id: `d${i}`, status: 'raw', title, text: 'x', collectedAt: `2026-06-0${i + 1}` })))
                const { calls, callAI } = stubAi((seat, p) => ['A 體育', 'B 動量', 'C 模糊'].filter((t) => p.includes(t)).map((t, i) => ({ index: i + 1, relevant: relevant[seat][t[0]], reason: '與知識庫無關之內容' })))
                const settings = resolveSummarizeSettings({ summarize: { triage: { enabled: true }, standards: { triageConfirm: { enabled: true, ai: { first: { use: 'cf' }, third: { use: 'cf3' } } } } } })
                const r = await stageTriage({ domain, docsPerBatch: 3, parallel: 1, rounds: 1, callAI }).run(bagCtx({ stores: { docs, notes: memStore(), frontier: memStore() }, clock, settings }))
                return { calls, stats: r.stats, detail: r.detail, docs: await docs.select() }
            }
            const r = await sameAsSync(run)
            assert.deepEqual(r.calls.map(([seat]) => seat), ['main', 'triageConfirm:cf', 'triageConfirm:cf3'])
            assert.deepEqual([r.detail.confirmed, r.detail.overturned, r.detail.confirmCalls], [2, 1, 2])
        })

        it('摘要:主呼叫、欄位定向修補、忠實性覆核之三席', async () => {
            const item = { index: 1, relevant: true, title: '動量因子之實證', summary: '年化超額 8.2%', key_points: ['年化超額 8.2%', '夏普 1.9'], concepts: ['動量因子', '回測'], category: '方法', claim_type: '實證研究', evidence_level: '中' }
            const faith = { f1: 'faithful', f2: 'unfaithful', f3: 'faithful' }
            const run = async (wrap, tag) => {
                const domain = wrap(createSummarizeDomain({ vocab: VOCAB }))
                const dir = `${TMP}/${tag}/notes`
                const docs = memStore([{ id: 'd1', status: 'raw', title: '動量研究', text: 'annual excess return 8.2% over 2010-2024; Sharpe 0.71.', url: 'https://example.com/d1', sourceName: 's', sourceTier: 1, collectedAt: NOW }])
                const [notes, holds] = [memStore(), memStore()]
                const { calls, callAI } = stubAi((seat) => {
                    if (seat.startsWith('summarizeRepair')) return { repairs: [{ no: 1, value: '夏普值 0.71' }] }
                    if (seat.startsWith('summarizeFaith')) return { checks: [{ index: 1, verdict: faith[seat.split(':')[1]], reason: '一句話重點寫成普遍成立，原文只限該段期間' }] }
                    return [item]
                })
                const settings = resolveSummarizeSettings({ summarize: { ai: { use: 'x' }, triage: { enabled: false }, standards: { repair: { enabled: true }, faithCheck: { enabled: true, ai: { first: { use: 'f1' }, second: { use: 'f2' }, third: { use: 'f3' } } } } } })
                const log = recLog()
                const r = await stageSummarize({ docsPerBatch: 1, parallel: 1, rounds: 1, callAI }).run(bagCtx({ stores: { docs, notes, holds, frontier: memStore() }, clock, settings, dirs: { notes: dir }, domains: { summarize: domain } }, log))
                const rows = await notes.select()
                return norm({ calls, stats: r.stats, detail: r.detail, docs: await docs.select(), notes: rows, md: rows.map((n) => fs.readFileSync(n.file, 'utf8')), holds: await holds.select(), log: log.lines }, dir)
            }
            const r = await sameAsSync(run)
            assert.deepEqual(r.calls.map(([seat]) => seat), ['main', 'summarizeRepair:x', 'summarizeFaith:f1', 'summarizeFaith:f2', 'summarizeFaith:f3'])
            assert.deepEqual([r.detail.stdRepaired, r.detail.faithChecked, r.notes.length, r.md[0].includes('- 夏普值 0.71')], [1, 1, 1, true])
        })

        it('重標:AI 重判', async () => {
            const run = async (wrap, tag) => {
                const dir = `${TMP}/${tag}/retag`
                const rows = ['甲', '乙'].map((t, i) => {
                    const file = `${dir}/n${i}.md`
                    writeMd(file, { title: t, category: '舊類', concepts: ['概念一', '概念二'] }, `# ${t}\n\n## 核心知識\n\n- 要點`)
                    return { id: `n${i}`, file, title: t, category: '舊類', concepts: ['概念一', '概念二'], summary: '重點' }
                })
                const notes = memStore(rows)
                const { calls, callAI } = stubAi(() => rows.map((x, i) => ({ index: i + 1, category: '方法' })))
                const roundOf = (o) => {
                    const vocab = resolveSummarizeVocab({ claimTypes: VOCAB.claimTypes, evidenceLevels: VOCAB.evidenceLevels, ...o })
                    return stageRetag({ callAI }).run(bagCtx({ stores: { notes }, clock, settings: resolveSummarizeSettings({ ai: { parallel: 1 } }), dirs: { state: `${dir}/state` }, vocab, domains: { retag: wrap(createRetagDomain({ vocab })) } }))
                }
                await roundOf({ categories: ['舊類', ...VOCAB.categories] })
                const r = await roundOf({ categories: VOCAB.categories, categoryRetire: ['舊類'] })
                return norm({ calls, detail: r.detail, notes: await notes.select(), md: rows.map((x) => fs.readFileSync(x.file, 'utf8')) }, dir)
            }
            const r = await sameAsSync(run)
            assert.deepEqual([r.calls.length, r.detail.aiJudged, r.notes.map((n) => n.category)], [1, 2, ['方法', '方法']])
        })
    })

    describe('D2 判定小組(runPanelPage)', () => {
        const LOCAL = [{ index: 1, key: 'a' }, { index: 2, key: 'b' }]
        const base = { local: LOCAL, shufflePrefix: 't', seats: { first: { use: 'F' }, second: { use: 'S' }, third: { use: 'T' } }, votesOf: (d) => new Map(Object.entries(d).map(([k, v]) => [Number(k), v])) }
        const text = (xs) => xs.map((x) => `${x.index}.${x.key}`).join('|')

        it('兩席之提示詞皆組好才呼叫;三席所收皆為字串;結果與同步者相同', async () => {
            const run = async (buildPrompt) => {
                const seen = []
                const call = async (stage, seat, prompt) => {
                    seen.push(['call', stage, seat.use, prompt])
                    return { ok: true, providerId: `p-${seat.use}`, data: { first: { 1: '是', 2: '是' }, second: { 1: '是', 2: '否' }, third: { 2: '否' } }[stage] }
                }
                const r = await runPanelPage({ ...base, call, buildPrompt: (xs) => buildPrompt(xs, seen) })
                return { seen, r: [r.calls, r.stopped, [...r.decisions]] }
            }
            const a = await run((xs, seen) => {
                seen.push(['build', xs.length])
                return text(xs)
            })
            const b = await run(async (xs, seen) => {
                seen.push(['build', xs.length])
                await new Promise((resolve) => setTimeout(resolve, 1))
                return text(xs)
            })
            assert.deepEqual(a.seen.map((x) => x.slice(0, 2)), [['build', 2], ['build', 2], ['call', 'first'], ['call', 'second'], ['build', 1], ['call', 'third']])
            assert.deepEqual(b, a)
        })

        it('組字被拒絕(第一份、第二份、第三席之份)→ 原樣拒絕;前兩份任一組不成即不呼叫任何席位', async () => {
            for (const [nth, called] of [[1, []], [2, []], [3, ['first', 'second']]]) {
                const seen = []
                let n = 0
                const call = async (stage, seat) => {
                    seen.push(stage)
                    return { ok: true, providerId: `p-${seat.use}`, data: stage === 'first' ? { 1: '是', 2: '是' } : { 1: '是', 2: '否' } }
                }
                await assert.rejects(runPanelPage({
                    ...base,
                    call,
                    buildPrompt: async (xs) => {
                        if (++n === nth) throw new Error(`第 ${nth} 份組不成`)
                        return text(xs)
                    }
                }), new RegExp(`^Error: 第 ${nth} 份組不成$`))
                assert.deepEqual(seen, called)
            }
        })
    })

    describe('D3／D4 預篩確認席之時間判定與組字失敗(與同步者同)', () => {

        /** 一篇待確認之文件;第 nth 次組提示詞(1 主呼叫、2 第二席、3 第三席)執行 effect */
        async function runConfirm(isAsync, nth, effect) {
            let left = 60 * MIN
            const docs = memStore([{ id: 'x', status: 'raw', title: 'X', text: 'x', collectedAt: '2026-06-01' }])
            let n = 0
            const build = (batch) => {
                if (++n === nth) {
                    effect((ms) => {
                        left = ms
                    })
                }
                return `標題：${batch[0].title}（第 ${n} 次組提示詞）`
            }
            const domain = { ...createTriageDomain({ vocab: VOCAB }), buildPrompt: isAsync ? async (b) => build(b) : build }
            const { calls, callAI } = stubAi((seat) => [{ index: 1, relevant: seat === 'triageConfirm:cf', reason: '與知識庫無關之內容' }])
            const settings = resolveSummarizeSettings({ summarize: { triage: { enabled: true, ai: { use: 't', timeoutMs: 5 * MIN } }, standards: { triageConfirm: { enabled: true, ai: { first: { use: 'cf', timeoutMs: 5 * MIN }, third: { use: 'cf3', timeoutMs: 5 * MIN } } } } } })
            const out = await stageTriage({ domain, docsPerBatch: 1, parallel: 1, rounds: 1, callAI, reserveMs: 10 * MIN })
                .run(bagCtx({ stores: { docs, notes: memStore(), frontier: memStore() }, clock, settings }, recLog(), { remainingMs: () => left, expired: () => left <= 0 }))
                .then((r) => ({ detail: r.detail }), (e) => ({ error: e.message }))
            const x = await docs.get('x')
            return { ...out, calls, doc: [x.status, x.triage, x.triageConfirmTries ?? 0] }
        }

        it('組第二席、第三席之提示詞時時間流逝至不足一次呼叫 → 該席不送出、不計次、不記次;留待下輪', async () => {
            const spend = (setLeft) => setLeft(10 * MIN + 1000) // 扣保留後剩 1 秒
            for (const [nth, seats] of [[2, ['main']], [3, ['main', 'triageConfirm:cf']], [0, ['main', 'triageConfirm:cf', 'triageConfirm:cf3']]]) {
                const a = await runConfirm(false, nth, spend)
                const b = await runConfirm(true, nth, spend)
                assert.deepEqual(b, a, `第 ${nth} 次`)
                assert.deepEqual([a.calls.map(([seat]) => seat), a.detail.confirmCalls, a.doc[2]], [seats, seats.length - 1, 0], `第 ${nth} 次`)
                if (nth) assert.deepEqual([a.detail.deferred, a.doc], [true, ['raw', 'reject-pending', 0]])
            }
        })

        it('忠實性覆核:組兩席之提示詞時時間流逝至不足較長一席之呼叫 → 兩席皆不送出(同進退)、本批不套用、不記次;足夠 → 照送;開始時即不足者不組提示詞', async () => {
            // [時間於何時流逝, 流逝後之剩餘, 組提示詞之次數, 送出之席位]
            for (const [when, left1, built, sent] of [['build', 16 * MIN, 2, []], ['build', 18 * MIN, 2, ['f1', 'f2']], ['main', 16 * MIN, 0, []]]) {
                for (const isAsync of [true, false]) {
                    let left = 60 * MIN
                    const docs = memStore([{ id: 'd1', status: 'raw', title: '動量研究', text: '動量於美股有效。', url: 'https://example.com/d1', sourceName: 's', sourceTier: 1, collectedAt: NOW }])
                    const notes = memStore()
                    const base = createSummarizeDomain({ vocab: VOCAB })
                    let builds = 0
                    const build = (o) => {
                        builds++
                        if (when === 'build') left = left1
                        return base.buildFaithCheckPrompt(o)
                    }
                    const { calls, callAI } = stubAi((seat) => {
                        if (seat !== 'main') return { checks: [{ index: 1, verdict: 'faithful', reason: '與原文相符' }] }
                        if (when === 'main') left = left1
                        return [{ index: 1, relevant: true, title: '動量', summary: '動量於美股有效', key_points: ['動量於美股有效'], concepts: ['動量', '因子'], category: '方法', claim_type: '實證研究', evidence_level: '中' }]
                    })
                    const settings = resolveSummarizeSettings({ summarize: { ai: { use: 'x', timeoutMs: 2 * MIN }, triage: { enabled: false }, standards: { faithCheck: { enabled: true, ai: { first: { use: 'f1', timeoutMs: 5 * MIN }, second: { use: 'f2', timeoutMs: 7 * MIN } } } } } })
                    const r = await stageSummarize({ domain: { ...base, buildFaithCheckPrompt: isAsync ? async (o) => build(o) : build }, docsPerBatch: 1, parallel: 1, rounds: 1, callAI, reserveMs: 10 * MIN })
                        .run(bagCtx({ stores: { docs, notes, holds: memStore(), frontier: memStore() }, clock, settings, dirs: { notes: `${TMP}/pair-${when}-${left1}-${isAsync}` } }, recLog(), { remainingMs: () => left, expired: () => left <= 0 }))
                    const d = await docs.get('d1')
                    const tag = `${when} 後剩 ${left1 / MIN} 分、${isAsync ? 'Promise' : '同步'}`
                    assert.deepEqual([builds, calls.map(([seat]) => seat).slice(1)], [built, sent.map((s) => `summarizeFaith:${s}`)], tag)
                    assert.deepEqual([r.detail.faithCalls, (await notes.select()).length, d.status, d.summarizeTries ?? 0, d.faithTries ?? 0], sent.length ? [2, 1, 'noted', 0, 0] : [0, 0, 'raw', 0, 0], tag)
                }
            }
        })

        it('組第二席之提示詞失敗(拋出／被拒絕)→ 不呼叫確認席,錯誤原樣拋出;文件留待下輪', async () => {
            const boom = () => {
                throw new Error('組不成')
            }
            const a = await runConfirm(false, 2, boom)
            const b = await runConfirm(true, 2, boom)
            assert.deepEqual([a.error, a.calls.map(([seat]) => seat), a.doc], ['組不成', ['main'], ['raw', 'reject-pending', 0]])
            assert.deepEqual(b, a)
        })
    })
})
