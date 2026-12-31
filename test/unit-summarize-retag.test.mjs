// unit-summarize-retag.test.mjs — 分類得要能擴充;分類器之調整與擴充要觸發既有知識之調整:重標子階段(stages/retagStage)與分類法之維運
//   (ops/taxonomyOps);分類法之純函數(版本、差異、連續改版、可採類別、狀態檔)另見 unit-summarize-stores
// 規則(出自兩檔檔頭與 JSDoc):
//   ①首次只記錄;改名 → 機械改 record(tagChangedAt)與 md;新增類別之 categoryRaw 恰為該類別者機械改(零 AI)、落點與關鍵詞相符者 AI 重判
//     (可維持原類別;非落點者之平移不採);退役類別 → AI 只能改選清單內者(2 次未成即略過並 WARN;有 holds 集合者登錄待判 SS9,使用者要求
//     重試 → 重排、類別回清單或筆記不在 → 結案);未宣告之移除 → 守門 WARN、資料不動;md 改寫失敗 → 記 mdStale、下輪修補
//   ②ctx 旗標 notesTagChanged＝本輪重標篇數之累計(同一管線之下游據以知本輪有重標);無重標之輪不設
//   ③時間:扣掉保留(opt.reserveMs:非負毫秒數或 (ctx) => 毫秒數;預設 0)後剩不到 5 分即延後(同步與守門照做、資料不動);每次 AI 呼叫以
//     「剩餘−保留」封頂;保留不合法即拋;停用即整段不跑
//   ④維運:狀態預覽唯讀(不寫狀態檔)、排入重判(類別不在清單即拋、不重複排入)、類別提案依篇數彙整
// 移植原實作之 unit-summarize-retag(145、164、201、219、251、267、280)各案(斷言不變;設定改本套件之 resolveSummarizeSettings、詞彙改
//   resolveSummarizeVocab;原 145 以關聯段之總覽子階段斷言旗標,改為斷言 ctx 上之旗標值〔不 import 他工作〕;原 267 之保留時間取自他工作之
//   設定,改由 opt.reserveMs 注入同一值〔900,000〕,斷言不變);③之保留時間各案為新增。
// 執行:自套件根 node <mocha> test/unit-summarize-retag.test.mjs(暫存 test/_tmp/summarize-retag-<pid>,測完即刪;AI 以替身)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { memStore, requestRetry } from './tools/captureForTest.mjs'
import { recLog } from './tools/stageKit.mjs'
import { readMd, writeMd } from '../src/core/md/md.mjs'
import { holdKey } from '../src/core/capturePackage.mjs'
import { resolveSummarizeSettings } from '../src/core/summarizeSettings.mjs'
import { resolveSummarizeVocab } from '../src/core/vocab/summarizeVocab.mjs'
import { createSummarizeDomain } from '../src/domain/noteDomain.mjs'
import { createRetagDomain } from '../src/domain/retagDomain.mjs'
import { buildNote } from '../src/stores/noteBuild.mjs'
import { TAXONOMY_STATE_FILE, taxonomyOf, jobScope, inAddScope } from '../src/stores/taxonomy.mjs'
import { RETAG_HOLD_NEXT, putRetagHold, settleRetagHolds } from '../src/stores/noteHolds.mjs'
import { stageRetag } from '../src/stages/retagStage.mjs'
import { taxonomyStatus, requeueCategory, categoryProposals, proposalsOf } from '../src/ops/taxonomyOps.mjs'

const TMP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), `_tmp/summarize-retag-${process.pid}`).replace(/\\/g, '/')
const NOW = '2026-10-04T10:00:00+08:00'
const clock = { iso8: () => NOW }
const BASE = { categories: ['方法', '風險', '其他'], claimTypes: ['實證研究', '觀點評論'], evidenceLevels: ['高', '中', '低'] }
// 設定:併發 1(ai.parallel);重標各鍵(summarize.retag)沿用預設
const SETTINGS = resolveSummarizeSettings({ ai: { parallel: 1 } })

/** 以正式組裝(buildNote)寫出筆記 md 並入庫 */
function seedRetagNotes(dir, vocab, specs) {
    const domain = createSummarizeDomain({ vocab })
    const rows = specs.map((s, i) => {
        const k = { title: s.title, key_points: s.points || [`知識${i}`], concepts: s.concepts || ['概念'], summary: s.summary || `重點${i}`, category: s.category, claim_type: s.claimType || '實證研究', evidence_level: s.evidenceLevel || '中' }
        const n = buildNote({ k, doc: { id: `d${i}`, url: `https://example.com/${i}`, sourceName: 's' }, domain, notesDir: dir, nowIso: NOW })
        writeMd(n.file, n.front, n.body)
        return n.record
    })
    return memStore(rows)
}
/** 執行一輪重標(ctx 帶 bag;holds 給了才開待判集合,now 為本輪時刻;deps 為另加之每輪依賴) */
async function runRetag({ notes, vocab, dir, callAI, remainingMs = () => Infinity, opt = {}, holds = null, now = NOW, deps = {}, stamp }) {
    const bag = new Map()
    const logger = recLog()
    const ctx = {
        ...(stamp !== undefined ? { stamp } : {}), // 輪次 stamp(段內之 ctx.stamp;未給＝輪次外)
        deps: { stores: { notes, ...(holds ? { holds } : {}) }, settings: SETTINGS, dirs: { state: `${dir}/state` }, clock: now === NOW ? clock : { iso8: () => now }, ai: {}, domains: { retag: createRetagDomain({ vocab }) }, vocab: resolveSummarizeVocab(vocab), ...deps },
        log: logger,
        get: (k, f) => (bag.has(k) ? bag.get(k) : f),
        set: (k, v) => bag.set(k, v),
        remainingMs,
        expired: () => false,
    }
    const r = await stageRetag({ callAI, ...opt }).run(ctx)
    return { r, logger, bag, ctx }
}

describe('unit-summarize-retag', function() {

    before(() => fs.mkdirSync(TMP, { recursive: true }))
    after(() => fs.rmSync(TMP, { recursive: true, force: true }))

    describe('重標子階段(stageRetag)', () => {
        it('首輪只記錄;類別改名 → 機械改 record(tagChangedAt)與 md、ctx 旗標;內容類型改名 → md 品質章同步;旗標＝本輪重標篇數(無重標之輪不設)', async () => {
            const dir = `${TMP}/rename`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }, { title: '乙', category: '風險', claimType: '觀點評論' }])
            const r0 = await runRetag({ notes, vocab: BASE, dir })
            assert.deepEqual([r0.r.detail.initialized, r0.r.detail.changed, fs.existsSync(`${dir}/state/taxonomy.json`)], [true, 0, true])
            const v2 = { categories: ['方法論', '風險', '其他'], claimTypes: ['實證研究', '評論'], evidenceLevels: BASE.evidenceLevels, categoryRenames: { 方法: '方法論' }, claimTypeRenames: { 觀點評論: '評論' } }
            const r1 = await runRetag({ notes, vocab: v2, dir, callAI: async () => assert.fail('改名不呼叫 AI') })
            assert.deepEqual([r1.r.detail.mechChanged, r1.r.detail.jobsDone, r1.r.detail.jobsPending, r1.bag.get('notesTagChanged')], [2, 2, 0, 2], JSON.stringify(r1.r.detail))
            const by = Object.fromEntries((await notes.select()).map((n) => [n.title, n]))
            const [a, b] = [by['甲'], by['乙']]
            assert.deepEqual([a.category, a.tagChangedAt, b.claimType, b.category], ['方法論', NOW, '評論', '風險'])
            assert.equal(readMd(a.file).front.category, '方法論')
            const mb = readMd(b.file)
            assert.deepEqual([mb.front.claim_type, /- 內容類型：評論\n/.test(mb.body)], ['評論', true])
            // ctx 旗標(同一管線之下游據以知本輪有重標):本輪有重標 → 累計篇數;首輪(只記錄)→ 不設
            assert.deepEqual([r1.ctx.get('notesTagChanged', 0), r0.ctx.get('notesTagChanged', 0)], [2, 0])
        })

        it('新增類別:categoryRaw 恰為該類別者機械改(不進 AI);落點類別與關鍵詞相符者 AI 重判(可維持原類別);非落點者之平移不採;判過不重判', async () => {
            const dir = `${TMP}/add`
            const notes = seedRetagNotes(dir, BASE, [
                { title: '落點甲', category: '其他' },
                { title: '回撤控制乙', category: '方法' },
                { title: '無關丙', category: '方法' },
                { title: '提案丁', category: '其他' },
                { title: '回撤平移戊', category: '方法' },
                { title: '落點己', category: '其他' },
            ])
            await notes.patch((await notes.select({ title: '提案丁' }))[0].id, { categoryRaw: '風控' })
            await runRetag({ notes, vocab: BASE, dir })
            const v2 = { ...BASE, categories: [...BASE.categories, '風控'], categoryHints: { 風控: ['回撤'] } }
            const prompts = []
            // 乙 → 新類別;甲 → 維持落點;戊(非落點)→ 另一既有類別「風險」(平移,不採);己(落點)→ 既有類別「方法」(可)
            const answer = { 回撤控制乙: '風控', 落點甲: '其他', 回撤平移戊: '風險', 落點己: '方法' }
            const callAI = async (p) => {
                prompts.push(p)
                const titles = [...p.matchAll(/^\d+\. 【(.+?)】/gm)].map((m) => m[1])
                return { ok: true, data: titles.map((t, i) => ({ index: i + 1, category: answer[t] || '方法' })) }
            }
            const r1 = await runRetag({ notes, vocab: v2, dir, callAI })
            assert.equal(prompts.length, 1)
            assert.match(prompts[0], /本次分類清單新增了「風控」（相關關鍵詞：回撤）/)
            assert.match(prompts[0], /原類別為「其他」者，依分類清單擇一最合適之類別；原類別為清單中其他類別者，只在「風控」與原類別之間擇一/)
            assert.ok(['落點甲', '回撤控制乙', '回撤平移戊', '落點己'].every((t) => prompts[0].includes(t)) && !prompts[0].includes('提案丁') && !prompts[0].includes('無關丙'), prompts[0])
            assert.ok(prompts[0].includes('核心知識：'), 'prompt 帶核心知識前三條(讀 md)')
            const by = Object.fromEntries((await notes.select()).map((n) => [n.title, n]))
            assert.deepEqual([by['提案丁'].category, by['提案丁'].categoryRaw, by['回撤控制乙'].category, by['落點甲'].category, by['落點甲'].tagChangedAt], ['風控', null, '風控', '其他', undefined])
            assert.deepEqual([by['回撤平移戊'].category, by['回撤平移戊'].tagChangedAt, readMd(by['回撤平移戊'].file).front.category], ['方法', undefined, '方法'], '非落點者之平移不採')
            assert.equal(by['落點己'].category, '方法', '落點者可改歸既有類別')
            assert.deepEqual([r1.r.detail.mechChanged, r1.r.detail.aiJudged, r1.r.detail.aiChanged, r1.r.detail.aiKept, r1.r.detail.aiLateral, r1.r.detail.jobsDone], [1, 4, 2, 2, 1, 1], JSON.stringify(r1.r.detail))
            assert.ok(r1.logger.lines.some((l) => /本輪重標 3 篇（機械 1、AI 改 2／判 4；平移不採 1）/.test(l)), r1.logger.lines.join('\n'))
            const r2 = await runRetag({ notes, vocab: v2, dir, callAI: async () => assert.fail('已完成之工作不再呼叫 AI') })
            assert.equal(r2.r.detail.jobsPending, 0)
        })

        it('退役類別:AI 只能改選清單內者(清單外之回覆不採用、2 次未成即略過並 WARN);未宣告之移除 → 守門 WARN(含篇數)、資料不動', async () => {
            const dir = `${TMP}/retire`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '風險' }, { title: '乙', category: '風險' }])
            await runRetag({ notes, vocab: BASE, dir })
            const guard = await runRetag({ notes, vocab: { ...BASE, categories: ['方法', '其他'] }, dir })
            assert.ok(guard.logger.lines.some((l) => /^WARN 分類法守門：類別「風險」已自清單移除而未宣告去向（請於 vocab\.categoryRenames 或 categoryRetire 宣告），2 篇筆記維持原值不動/.test(l)), guard.logger.lines.join('\n'))
            assert.equal((await notes.select({ category: '風險' })).length, 2)
            const v3 = { ...BASE, categories: ['方法', '其他'], categoryRetire: ['風險'] }
            // 甲 → 清單內「方法」;乙 → 一律回清單外之「風險」(不採用):同輪下一輪次重試,失敗 2 次即略過
            const callAI = async (p) => ({ ok: true, data: [...p.matchAll(/^\d+\. 【(.+?)】/gm)].map((m, i) => ({ index: i + 1, category: m[1] === '甲' ? '方法' : '風險' })) })
            const r1 = await runRetag({ notes, vocab: v3, dir, callAI })
            assert.deepEqual([r1.r.detail.aiChanged, r1.r.detail.missed, r1.r.detail.jobsPending], [1, 2, 0], JSON.stringify(r1.r.detail))
            // 退役類別之略過＝留在清單外(無 holds 集合時只 WARN;有者登錄待判,見下一案)
            assert.ok(r1.logger.lines.some((l) => /^WARN 分類法：筆記 .+ 重判 2 次未成（模型未涵蓋或回覆不在清單），本工作略過之（仍在已退役之類別「風險」）/.test(l)), r1.logger.lines.join('\n'))
            const by = Object.fromEntries((await notes.select()).map((n) => [n.title, n.category]))
            assert.deepEqual(by, { 甲: '方法', 乙: '風險' }, '清單外之回覆不採用')
        })

        it('退役類別逾次未成 → 登錄待判 SS9(使用者;只 WARN 會使之無處可追);使用者 retry → 重排該類別之重判;類別回清單或筆記不在 → 自動結案', async () => {
            const dir = `${TMP}/retire-hold`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '風險' }, { title: '乙', category: '風險' }])
            const holds = memStore([])
            await runRetag({ notes, vocab: BASE, dir, holds })
            const v3 = { ...BASE, categories: ['方法', '其他'], categoryRetire: ['風險'] }
            const answer = (catOf) => async (p) => ({ ok: true, data: [...p.matchAll(/^\d+\. 【(.+?)】/gm)].map((m, i) => ({ index: i + 1, category: catOf(m[1]) })) })
            const r1 = await runRetag({ notes, vocab: v3, dir, holds, callAI: answer((t) => (t === '甲' ? '方法' : '風險')) })
            const yi = (await notes.select()).find((n) => n.title === '乙')
            const key = holdKey('note', yi.id, 'SS9')
            const h = await holds.get(key)
            assert.deepEqual([h.status, h.owner, h.std, h.ctx.category, h.next, r1.r.detail.holdsAdded], ['open', 'user', 'SS9', '風險', RETAG_HOLD_NEXT, 1])
            assert.match(h.reason, /^退役類別「風險」之重判 2 次未成（模型未涵蓋或回覆不在清單）：〈乙〉仍在已退役之類別$/)
            assert.ok(r1.logger.lines.some((l) => /^WARN 分類法：筆記 .+ 重判 2 次未成（模型未涵蓋或回覆不在清單），本工作略過之（仍在已退役之類別「風險」，已登錄待判 SS9）/.test(l)), r1.logger.lines.join('\n'))
            // 未要求重試:不重判、待判仍在
            const r2 = await runRetag({ notes, vocab: v3, dir, holds, now: '2026-10-04T11:00:00+08:00', callAI: async () => assert.fail('未要求重試不呼叫 AI') })
            assert.deepEqual([r2.r.detail.jobsRetried, (await holds.get(key)).status], [0, 'open'])
            // 使用者 retry → 本輪重排退役類別之重判(範圍只剩乙)而改到清單內;下一輪自動結案
            await requestRetry(holds, key, { at: '2026-10-04T11:30:00+08:00' })
            const r3 = await runRetag({ notes, vocab: v3, dir, holds, now: '2026-10-04T12:00:00+08:00', callAI: answer(() => '其他') })
            assert.deepEqual([r3.r.detail.jobsRetried, r3.r.detail.aiChanged, (await notes.get(yi.id)).category], [1, 1, '其他'], JSON.stringify(r3.r.detail))
            assert.ok(r3.logger.lines.some((l) => /^INFO 分類法：使用者要求重試，重排退役類別「風險」之重判（工作 rejudge:retire:風險）/.test(l)), r3.logger.lines.join('\n'))
            const r4 = await runRetag({ notes, vocab: v3, dir, holds, now: '2026-10-04T13:00:00+08:00' })
            const done = await holds.get(key)
            assert.deepEqual([r4.r.detail.holdsResolved, done.status, done.how], [1, 'resolved', '類別已在清單內（其他）'])
            // 筆記已不在 → 結案(純函數)
            const h2 = memStore([])
            await putRetagHold(h2, { id: 'gone', title: '丙' }, { category: '風險', why: 'x', fails: 2, nowIso: NOW })
            assert.deepEqual(await settleRetagHolds(h2, new Map(), ['方法'], { nowIso: NOW }), { resolved: 1, open: 0, retry: [] })
            assert.equal((await h2.get(holdKey('note', 'gone', 'SS9'))).how, '筆記已不存在')
        })

        it('md 改寫失敗:record 已改、記 mdStale、WARN;下輪依 record 現值修補', async () => {
            const dir = `${TMP}/stale`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }])
            await runRetag({ notes, vocab: BASE, dir })
            const [n] = await notes.select()
            fs.renameSync(n.file, `${n.file}.bak`) // md 暫時不在
            const v2 = { ...BASE, categories: ['方法論', '風險', '其他'], categoryRenames: { 方法: '方法論' } }
            const r1 = await runRetag({ notes, vocab: v2, dir })
            assert.deepEqual([(await notes.get(n.id)).category, r1.r.detail.mdFailed], ['方法論', 1])
            assert.ok(r1.logger.lines.some((l) => /^WARN 分類法：筆記 .+ 之 md 改寫失敗/.test(l)))
            fs.renameSync(`${n.file}.bak`, n.file)
            const r2 = await runRetag({ notes, vocab: v2, dir })
            assert.equal(r2.r.detail.mdRepaired, 1)
            assert.equal(readMd(n.file).front.category, '方法論')
        })

        it('md 修補:前次執行留下之意向(帶時刻)而 md 已寫成者不重寫、不計篇數,未寫成者補寫;沒有時刻者(前次改寫失敗)恆補寫', async () => {
            const dir = `${TMP}/stale-done`
            const file = `${dir}/state/${TAXONOMY_STATE_FILE}`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }])
            await runRetag({ notes, vocab: BASE, dir })
            const [n] = await notes.select()
            const old = new Date('2026-10-01T00:00:00Z')
            const turn = async (row, category) => {
                const md = readMd(n.file)
                writeMd(n.file, { ...md.front, category }, md.body)
                fs.utimesSync(n.file, old, old)
                fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), mdStale: [{ id: n.id, field: 'category', ...row }] }))
                const { r } = await runRetag({ notes, vocab: BASE, dir })
                return [r.detail.mdRepaired, fs.statSync(n.file).mtimeMs === old.getTime(), readMd(n.file).front.category, JSON.parse(fs.readFileSync(file, 'utf8')).mdStale]
            }
            const intent = { at: '2026-10-01T10:00:00+08:00', to: '方法' }
            assert.deepEqual(await turn(intent, '方法'), [0, true, '方法', []])
            assert.deepEqual(await turn(intent, '風險'), [1, false, '方法', []])
            assert.deepEqual(await turn({}, '方法'), [1, false, '方法', []])
        })

        it('退路之 domain:未給 deps.domains.retag → 以已解析之 deps.vocab 現建(優先);無則取 deps.data.vocab 中本套件所讀之鍵(他段之鍵不入工廠)', async () => {
            const dir = `${TMP}/fallback`
            const notes = seedRetagNotes(dir, BASE, [{ title: '落點甲', category: '其他' }])
            const v2 = { ...BASE, categories: ['方法', '風險', '風控', '其他'] }
            // 共用一份詞彙表之安裝方:原給之詞彙含他段之鍵(如關聯型別、他段之 guide)
            const shared = (v) => ({ ...v, relationTypes: ['相關'], guide: { relate: { vagueReason: 'x' } } })
            const ctxOf = (deps) => ({ deps: { stores: { notes }, settings: SETTINGS, dirs: { state: `${dir}/state` }, clock, ai: {}, ...deps }, log: recLog(), get: (k, f) => f, set: () => {} })
            await stageRetag().run(ctxOf({ data: { vocab: shared(BASE) } })) // 首次只記錄(取 data.vocab 之本套件之鍵)
            const prompts = []
            const callAI = async (p) => {
                prompts.push(p)
                return { ok: true, data: [{ index: 1, category: '風控' }] }
            }
            const r = await stageRetag({ callAI }).run(ctxOf({ data: { vocab: shared(v2) } }))
            assert.deepEqual([r.detail.jobsAdded, r.detail.aiChanged], [1, 1])
            assert.match(prompts[0], /^你是知識庫的分類器。[\s\S]*分類清單：方法、風險、風控、其他\n本次分類清單新增了「風控」/)
            // deps.vocab(已解析)優先於 data.vocab
            const r2 = await stageRetag().run(ctxOf({ vocab: resolveSummarizeVocab({ ...v2, categories: ['方法', '風險', '風控', '新類', '其他'] }), data: { vocab: shared(v2) } }))
            assert.equal(r2.detail.jobsAdded, 1, '以 deps.vocab 之分類法同步(新類)')
        })

        it('時間守門:剩餘 < 保留＋5 分 → 延後(同步與守門照做、資料不動);停用即整段不跑', async () => {
            const dir = `${TMP}/time`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }])
            await runRetag({ notes, vocab: BASE, dir })
            const v2 = { ...BASE, categories: ['方法論', '風險', '其他'], categoryRenames: { 方法: '方法論' } }
            const r = await runRetag({ notes, vocab: v2, dir, remainingMs: () => 900_000 + 299_000, opt: { reserveMs: 900_000 } })
            assert.deepEqual([r.r.detail.deferred, r.r.detail.jobsPending, (await notes.select())[0].category], [true, 1, '方法'])
            const off = await stageRetag({ enabled: false }).run({ deps: {}, log: recLog() })
            assert.equal(off.detail.disabled, true)
        })
    })

    describe('送給模型之材料(核心知識取 sectionItemsOf;與下游所讀同一份)', () => {

        const FENCE = '```'
        /** 手寫之筆記本文(kp:核心知識章之各列;head:該章之標題行;before:該章之前另加之章) */
        const bodyOf = (kp, { head = '## 核心知識', before = [] } = {}) => ['# 標題', '', '## 一句話重點', '', '重點', '', ...before, head, '', ...kp, '', '## 來源', '', '- 原文標題：甲', ''].join('\n')

        /**
         * 各筆記以退役類別之重判送出一輪,取提示詞中各篇之「核心知識」行(無此行為 null)
         * @param {String} name 輸入暫存夾名
         * @param {Array} bodies 輸入 md 本文陣列
         * @returns {Promise} 回傳 Promise,resolve 回傳各篇之核心知識行(去行首字樣)
         */
        const pointsSent = async (name, bodies) => {
            const dir = `${TMP}/${name}`
            const notes = memStore(bodies.map((body, i) => {
                const file = `${dir}/n${i}.md`
                fs.mkdirSync(dir, { recursive: true })
                fs.writeFileSync(file, /\r\n/.test(body) ? `---\r\ntitle: "第${i}篇"\r\n---\r\n\r\n${body}` : `---\ntitle: "第${i}篇"\n---\n\n${body}`, 'utf8')
                return { id: `n${i}`, title: `第${i}篇`, summary: '重點', concepts: ['概念'], category: '風險', claimType: '實證研究', evidenceLevel: '中', file }
            }))
            await runRetag({ notes, vocab: BASE, dir })
            const sent = {}
            const callAI = async (p) => {
                for (const block of p.split(/^(?=\d+\. 【)/m).slice(1)) sent[/【(.+?)】/.exec(block)[1]] = /^ {3}核心知識：(.*)$/m.exec(block)?.[1] ?? null
                return { ok: true, data: [...p.matchAll(/^\d+\. 【/gm)].map((_, i) => ({ index: i + 1, category: '方法' })) }
            }
            const r = await runRetag({ notes, vocab: { ...BASE, categories: ['方法', '其他'], categoryRetire: ['風險'] }, dir, callAI })
            assert.equal(r.r.detail.aiChanged, bodies.length, '前提:各篇皆送出')
            return bodies.map((_, i) => sent[`第${i}篇`])
        }

        it('讀法與改前不同之各種寫法:CRLF、行尾空白、多個空白、空項、縮排、Tab 與全形空格、分隔線、「* 」列點、標題寫法、程式碼區塊、空標題與縮排之小章', async () => {
            const cases = [
                ['CRLF 檔', bodyOf(['- 甲', '- 乙']).replace(/\n/g, '\r\n'), '甲；乙'],
                ['行尾半形空白', bodyOf(['- 甲 ', '- 乙  ']), '甲；乙'],
                ['行尾全形空格', bodyOf(['- 甲　', '- 乙']), '甲；乙'],
                ['「-」後多個空白', bodyOf(['-   甲', '- 乙']), '甲；乙'],
                ['空項', bodyOf(['- 甲', '- ', '- 乙', '- 丙']), '甲；乙；丙'],
                ['縮排之項', bodyOf(['- 甲', '  - 甲一', '- 乙']), '甲；甲一；乙'],
                ['「-」後為 Tab', bodyOf(['-\t甲', '- 乙']), '甲；乙'],
                ['「-」後為全形空格', bodyOf(['-　甲', '- 乙']), '甲；乙'],
                ['分隔線 * * *', bodyOf(['- 甲', '* * *', '- 乙']), '甲；* *；乙'],
                ['「* 」列點', bodyOf(['* 甲', '* 乙']), '甲；乙'],
                ['標題縮排', bodyOf(['- 甲', '- 乙'], { head: '  ## 核心知識' }), '甲；乙'],
                ['標題以 ## 結尾', bodyOf(['- 甲', '- 乙'], { head: '## 核心知識 ##' }), '甲；乙'],
                ['## 後為 Tab', bodyOf(['- 甲', '- 乙'], { head: '##\t核心知識' }), '甲；乙'],
                ['## 後多個空白', bodyOf(['- 甲', '- 乙'], { head: '##  核心知識' }), '甲；乙'],
                ['標題行尾全形空格', bodyOf(['- 甲', '- 乙'], { head: '## 核心知識　' }), '甲；乙'],
                ['程式碼區塊內有清單列', bodyOf(['- 甲', '', FENCE, '- 例', FENCE, '', '- 乙']), '甲；乙'],
                ['圍欄與清單記號同一行(反引號)', bodyOf([`- ${FENCE}`, '  x', `  ${FENCE}`, '- 乙']), '乙'],
                ['圍欄與清單記號同一行(波浪)', bodyOf(['- ~~~甲', '- 乙']), '乙'],
                ['程式碼區塊內有 ## 行', bodyOf(['- 甲', '', FENCE, '## 例', FENCE, '', '- 乙']), '甲；乙'],
                ['真章之前之程式碼區塊內有「## 核心知識」', bodyOf(['- 真'], { before: ['## 範例', '', FENCE, '## 核心知識', '- 假', FENCE, ''] }), '真'],
                ['章內有空標題 ##', bodyOf(['- 甲', '', '##', '', '- 乙']), '甲'],
                ['章內有縮排之小章', bodyOf(['- 甲', '', '  ## 小章', '', '- 乙']), '甲'],
                ['章內有 ## 後為 Tab 之小章', bodyOf(['- 甲', '', '##\t小章', '', '- 乙']), '甲'],
            ]
            const got = await pointsSent('points-diff', cases.map((x) => x[1]))
            for (const [i, [name, , want]] of cases.entries()) assert.equal(got[i], want, name)
        })

        it('對照:一般清單(只取前 3 項)、章內有一級標題、行內程式碼起首之項——逐字不變;無核心知識章者無此行', async () => {
            const cases = [
                ['一般', bodyOf(['- 甲', '- 乙', '- 丙', '- 丁']), '甲；乙；丙'],
                ['章內有一級標題', bodyOf(['- 甲', '', '# 小標', '', '- 乙']), '甲；乙'],
                ['行內程式碼起首', bodyOf([`- ${FENCE}x${FENCE} 甲`, '- 乙']), `${FENCE}x${FENCE} 甲；乙`],
                ['無此章', '# 標題\n\n## 一句話重點\n\n重點\n', null],
            ]
            const got = await pointsSent('points-same', cases.map((x) => x[1]))
            for (const [i, [name, , want]] of cases.entries()) assert.equal(got[i], want, name)
        })

        it('新筆記(正式組裝)之標題、一句話重點、要點為寫入之單行值:標題含換行、摘要含連續空白與值首之 #、要點含全形空格與換行', async () => {
            const dir = `${TMP}/points-new`
            const notes = seedRetagNotes(dir, BASE, [{ title: '恆星\n分類', summary: '## 依光譜型\n\n  分類', points: ['主序星　之定義', '紅巨星\n- 之演化'], category: '風險' }])
            await runRetag({ notes, vocab: BASE, dir })
            const prompts = []
            const callAI = async (p) => {
                prompts.push(p)
                return { ok: true, data: [{ index: 1, category: '方法' }] }
            }
            await runRetag({ notes, vocab: { ...BASE, categories: ['方法', '其他'], categoryRetire: ['風險'] }, dir, callAI })
            assert.equal(prompts.length, 1)
            assert.ok(prompts[0].endsWith('\n1. 【恆星 分類】（原類別：風險）\n   一句話重點：依光譜型 分類\n   核心知識：主序星 之定義；紅巨星 - 之演化'), prompts[0].slice(-200))
        })

        it('改寫 md 之分類欄位(rewriteFieldOf)照字面寫入:新名含 $1、$& 者不當成取代樣式', async () => {
            const dir = `${TMP}/dollar`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法', claimType: '觀點評論', evidenceLevel: '低' }])
            await runRetag({ notes, vocab: BASE, dir })
            await runRetag({ notes, vocab: { ...BASE, claimTypes: ['實證研究', 'A$1B'], claimTypeRenames: { 觀點評論: 'A$1B' }, evidenceLevels: ['高', '中', 'C$&D'], evidenceLevelRenames: { 低: 'C$&D' } }, dir })
            const n = (await notes.select())[0]
            const md = readMd(n.file)
            assert.deepEqual([n.claimType, n.evidenceLevel, md.front.claim_type, md.front.evidence_level], ['A$1B', 'C$&D', 'A$1B', 'C$&D'])
            assert.deepEqual(md.body.split('\n').filter((l) => /內容類型|證據等級/.test(l)), ['- 內容類型：A$1B', '- 證據等級：C$&D'])
        })
    })

    describe('保留時間(opt.reserveMs):非負毫秒數或 (ctx) => 毫秒數;預設 0;開工門檻 5 分不變', () => {
        const v2 = { ...BASE, categories: ['方法論', '風險', '其他'], categoryRenames: { 方法: '方法論' } }
        /** 一篇待機械改名之環境(首輪只記錄) */
        const envOf = async (name) => {
            const dir = `${TMP}/reserve-${name}`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }])
            await runRetag({ notes, vocab: BASE, dir })
            return { dir, notes }
        }

        it('數字:剩餘 < 保留＋5 分 → 延後(日誌指保留時間,不指他工作);剩餘恰為保留＋5 分 → 開工', async () => {
            const a = await envOf('num-a')
            const r = await runRetag({ notes: a.notes, vocab: v2, dir: a.dir, remainingMs: () => 600_000 + 299_999, opt: { reserveMs: 600_000 } })
            assert.deepEqual([r.r.detail.deferred, r.r.detail.jobsPending, (await a.notes.select())[0].category], [true, 1, '方法'])
            assert.ok(r.logger.lines.includes('INFO 分類法：本輪剩餘時間不足（< 保留時間＋5 分），重標延後（待處理工作 1）'), r.logger.lines.join('\n'))
            const b = await envOf('num-b')
            const r2 = await runRetag({ notes: b.notes, vocab: v2, dir: b.dir, remainingMs: () => 600_000 + 300_000, opt: { reserveMs: 600_000 } })
            assert.deepEqual([r2.r.detail.deferred, r2.r.detail.mechChanged, (await b.notes.select())[0].category], [false, 1, '方法論'])
        })

        it('未給(或 null)＝0:只以 5 分為門檻;剩餘 4 分 59 秒 → 延後、5 分 → 開工', async () => {
            for (const [name, opt] of [['undef', {}], ['null', { reserveMs: null }]]) {
                const a = await envOf(`d-${name}-a`)
                const r = await runRetag({ notes: a.notes, vocab: v2, dir: a.dir, remainingMs: () => 299_000, opt })
                assert.equal(r.r.detail.deferred, true, name)
                const b = await envOf(`d-${name}-b`)
                const r2 = await runRetag({ notes: b.notes, vocab: v2, dir: b.dir, remainingMs: () => 300_000, opt })
                assert.deepEqual([r2.r.detail.deferred, r2.r.detail.mechChanged], [false, 1], name)
            }
        })

        it('函數:每輪以本輪之 ctx 求值;AI 呼叫之 budgetMs＝剩餘−保留', async () => {
            const dir = `${TMP}/reserve-fn`
            const notes = seedRetagNotes(dir, BASE, [{ title: '落點甲', category: '其他' }])
            await runRetag({ notes, vocab: BASE, dir })
            const seen = []
            const reserveMs = (ctx) => {
                seen.push(ctx)
                return 2_000_000
            }
            const budgets = []
            const callAI = async (p, c, o) => {
                budgets.push(o.budgetMs)
                return { ok: true, data: [{ index: 1, category: '風控' }] }
            }
            const r = await runRetag({ notes, vocab: { ...BASE, categories: ['方法', '風險', '風控', '其他'] }, dir, remainingMs: () => 5_000_000, callAI, opt: { reserveMs } })
            assert.equal(seen.length, 1)
            assert.equal(seen[0], r.ctx, '以本輪之 ctx 求值')
            assert.deepEqual([budgets, r.r.detail.aiChanged], [[3_000_000], 1])
            // 函數之值使剩餘不足 → 延後
            const b = await envOf('fn-defer')
            const r2 = await runRetag({ notes: b.notes, vocab: v2, dir: b.dir, remainingMs: () => 1_000_000, opt: { reserveMs: () => 800_000 } })
            assert.equal(r2.r.detail.deferred, true)
        })

        it('不合法:非非負有限數亦非函數 → 建構即拋;函數回傳不合法 → 該輪拋出', async () => {
            for (const bad of [-1, Number.NaN, Infinity, true, {}]) {
                assert.throws(() => stageRetag({ reserveMs: bad }), /invalid stageRetag 之 opt\.reserveMs: must be a non-negative number \(milliseconds\)/, String(bad))
            }
            assert.doesNotThrow(() => stageRetag({ reserveMs: 0 }))
            const a = await envOf('bad-fn')
            await assert.rejects(() => runRetag({ notes: a.notes, vocab: v2, dir: a.dir, opt: { reserveMs: () => -5 } }), /invalid stageRetag 之 opt\.reserveMs function result: must be a non-negative number \(milliseconds\)/)
        })

        it('每輪依賴之保留(ctx.deps.reserveMs;組裝者給一次,自組之管線亦適用):opt 未給(或 null)時取之(數字或函數);opt 明給者優先(含 0);不合法 → 該輪拋出', async () => {
            const a = await envOf('deps-a')
            const r = await runRetag({ notes: a.notes, vocab: v2, dir: a.dir, remainingMs: () => 600_000 + 299_999, deps: { reserveMs: 600_000 } })
            assert.deepEqual([r.r.detail.deferred, (await a.notes.select())[0].category], [true, '方法'])
            const b = await envOf('deps-b')
            const r2 = await runRetag({ notes: b.notes, vocab: v2, dir: b.dir, remainingMs: () => 600_000 + 300_000, opt: { reserveMs: null }, deps: { reserveMs: (ctx) => (ctx.deps ? 600_000 : -1) } })
            assert.deepEqual([r2.r.detail.deferred, r2.r.detail.mechChanged], [false, 1])
            const c = await envOf('deps-c')
            const r3 = await runRetag({ notes: c.notes, vocab: v2, dir: c.dir, remainingMs: () => 300_000, opt: { reserveMs: 0 }, deps: { reserveMs: 36_000_000 } })
            assert.deepEqual([r3.r.detail.deferred, r3.r.detail.mechChanged], [false, 1], 'opt 之 0 優先於依賴')
            const d = await envOf('deps-bad')
            await assert.rejects(() => runRetag({ notes: d.notes, vocab: v2, dir: d.dir, deps: { reserveMs: -1 } }), /invalid stageRetag 之 deps\.reserveMs: must be a non-negative number \(milliseconds\)/)
        })
    })

    // 扣保留之 AI 呼叫一律經抓取套件之 reservedAiCallOf(跨套件之扣保留 AI 呼叫之單一包裝):進門門檻 5 分(同開工門檻)、鏈內續派門檻
    //   min(5 分, 重標席 minAttemptMs ?? 60 秒)(改前鏈內亦以 5 分判:主席等滿逾時後遞補一律被中止);本輪 AI 名額(aiLeft)用盡併入呼叫端之中止;
    //   覆寫之 callAI 收到之 callOpt 鍵不變(不含 spec、startMs、minAttemptMs)。時間以可控之 ctx 時鐘同步(先以足夠時間進門,再於呼叫中推進時鐘後呼叫
    //   callOpt.shouldStop()),不用真實等待
    describe('扣保留之 AI 呼叫(抓取套件 reservedAiCallOf):進門 5 分、鏈內續派門檻 min(5 分, 席位 minAttemptMs ?? 60 秒)、本輪名額併入呼叫端之中止', () => {
        const KEEP = 600_000
        const ADD = { ...BASE, categories: [...BASE.categories, '風控'] }
        const settingsOf = (seat, parallel = 1) => resolveSummarizeSettings({ ai: { parallel }, summarize: { retag: { ai: seat } } })
        /** n 篇落點類別(其他)之筆記,首輪只記錄;新增類別後皆入 AI 重判 */
        const envOf = async (name, n) => {
            const dir = `${TMP}/reserved-${name}`
            const notes = seedRetagNotes(dir, BASE, Array.from({ length: n }, (_, i) => ({ title: `落點${i}`, category: '其他' })))
            await runRetag({ notes, vocab: BASE, dir })
            return { dir, notes }
        }
        /** 可控之 ctx 時鐘:剩餘毫秒數由測試直接設定 */
        const ctl = (ms) => {
            let left = ms
            return {
                remainingMs: () => left,
                get: () => left,
                set: (v) => {
                    left = v
                },
            }
        }
        const titlesIn = (p) => [...p.matchAll(/^\d+\. 【(.+?)】/gm)].map((m) => m[1])
        const answer = (p) => ({ ok: true, data: titlesIn(p).map((t, i) => ({ index: i + 1, category: '風控' })) })

        it('鏈內:扣保留後剩餘＝續派門檻時 shouldStop 為 false、少 1 毫秒為 true——席位無 minAttemptMs → 60 秒、minAttemptMs 20 秒 → 20 秒、minAttemptMs 400 秒 → 以進門門檻 5 分為上限;budgetMs＝剩餘−保留;callOpt 鍵不變', async () => {
            for (const [name, seat, step] of [['none', { use: 'x:r' }, 60_000], ['min20', { use: 'x:r', minAttemptMs: 20_000 }, 20_000], ['min400', { use: 'x:r', minAttemptMs: 400_000 }, 300_000]]) {
                const e = await envOf(`chain-${name}`, 1)
                const ck = ctl(KEEP + 400_000)
                const seen = []
                const callAI = async (p, c, co) => {
                    const saved = ck.get()
                    ck.set(KEEP + step)
                    const at = co.shouldStop()
                    ck.set(KEEP + step - 1)
                    const below = co.shouldStop()
                    ck.set(saved)
                    seen.push({ keys: Object.keys(co).sort(), budgetMs: co.budgetMs, probe: [at, below] })
                    return answer(p)
                }
                const r = await runRetag({ notes: e.notes, vocab: ADD, dir: e.dir, remainingMs: ck.remainingMs, callAI, opt: { reserveMs: KEEP }, deps: { settings: settingsOf(seat) } })
                assert.equal(seen.length, 1, name)
                assert.deepEqual(seen[0].keys, ['acceptTruncated', 'budgetMs', 'shouldStop'], `${name}:callOpt 鍵不變`)
                assert.equal(seen[0].budgetMs, 400_000, `${name}:budgetMs＝剩餘−保留`)
                assert.deepEqual(seen[0].probe, [false, true], `${name}:續派門檻 ${step}`)
                assert.equal(r.r.detail.aiChanged, 1, name)
            }
        })

        it('保留為 0(未給):進門仍為 5 分、鏈內續派門檻同為 min(5 分, 席位 minAttemptMs ?? 60 秒)＝60 秒(改前鏈內亦以 5 分判)', async () => {
            const e = await envOf('chain-keep0', 1)
            const ck = ctl(400_000)
            const seen = []
            const callAI = async (p, c, co) => {
                const saved = ck.get()
                ck.set(60_000)
                const at = co.shouldStop()
                ck.set(60_000 - 1)
                const below = co.shouldStop()
                ck.set(saved)
                seen.push({ budgetMs: co.budgetMs, probe: [at, below] })
                return answer(p)
            }
            const r = await runRetag({ notes: e.notes, vocab: ADD, dir: e.dir, remainingMs: ck.remainingMs, callAI, deps: { settings: settingsOf({ use: 'x:r' }) } })
            assert.deepEqual(seen, [{ budgetMs: 400_000, probe: [false, true] }])
            assert.equal(r.r.detail.aiChanged, 1)
        })

        it('內建調度層之路徑(未覆寫 callAI):callJson 收到 spec(重標席)、budgetMs(扣保留後剩餘,有限)、以續派門檻判之 shouldStop、acceptTruncated', async () => {
            const e = await envOf('builtin', 1)
            const ck = ctl(KEEP + 400_000)
            const seat = { use: 'x:r', minAttemptMs: 20_000 }
            const settings = settingsOf(seat)
            const seen = []
            const ai = {
                callJson: (p, c, o) => {
                    const saved = ck.get()
                    ck.set(KEEP + 20_000)
                    const at = o.shouldStop()
                    ck.set(KEEP + 20_000 - 1)
                    const below = o.shouldStop()
                    ck.set(saved)
                    seen.push({ spec: o.spec, keys: Object.keys(o).sort(), budgetMs: o.budgetMs, probe: [at, below], check: [c(answer(p).data) === true, c([]) === true] })
                    return Promise.resolve(answer(p))
                },
            }
            const r = await runRetag({ notes: e.notes, vocab: ADD, dir: e.dir, remainingMs: ck.remainingMs, opt: { reserveMs: KEEP }, deps: { settings, ai } })
            assert.equal(seen.length, 1)
            assert.deepEqual(seen[0].spec, settings.summarize.retag.ai, 'spec 為重標席')
            assert.deepEqual(seen[0].keys, ['acceptTruncated', 'budgetMs', 'shouldStop', 'spec'])
            assert.deepEqual([seen[0].budgetMs, seen[0].probe, seen[0].check], [400_000, [false, true], [true, false]])
            assert.equal(r.r.detail.aiChanged, 1)
        })

        it('本輪名額(perRun)用盡併入呼叫端之中止:名額未盡時於呼叫中 shouldStop 為 false;名額用盡後(時間仍足)為 true', async () => {
            const e = await envOf('aileft', 1)
            const ck = ctl(KEEP + 400_000)
            const cos = []
            const during = []
            const callAI = async (p, c, co) => {
                cos.push(co)
                during.push(co.shouldStop())
                return answer(p)
            }
            const r = await runRetag({ notes: e.notes, vocab: ADD, dir: e.dir, remainingMs: ck.remainingMs, callAI, opt: { reserveMs: KEEP, perRun: 1 } })
            assert.deepEqual([during, r.r.detail.aiJudged], [[false], 1])
            assert.equal(cos[0].shouldStop(), true, '名額用盡(時間仍足)→ 中止')
        })

        it('進門逐次以 5 分判:同一輪兩批並行,第一批送出後扣保留後剩餘恰 5 分 → 第二批照送;少 1 毫秒 → 第二批不送出(該篇未判、不記失敗、工作待下輪)', async () => {
            for (const [spend, sent] of [[100_000, 2], [100_001, 1]]) {
                const e = await envOf(`enter-${sent}`, 2)
                const ck = ctl(KEEP + 400_000)
                const titles = []
                const callAI = async (p, c, co) => {
                    titles.push(...titlesIn(p))
                    ck.set(ck.get() - spend) // 送出即耗時(同步推進)
                    return answer(p)
                }
                const r = await runRetag({ notes: e.notes, vocab: ADD, dir: e.dir, remainingMs: ck.remainingMs, callAI, opt: { reserveMs: KEEP, batch: 1 }, deps: { settings: settingsOf({ use: 'x:r' }, 2) } })
                assert.equal(titles.length, sent, `第一批耗 ${spend} 毫秒`)
                const cats = (await e.notes.select()).map((n) => n.category).sort()
                if (sent === 2) assert.deepEqual(cats, ['風控', '風控'])
                else {
                    assert.deepEqual([cats, r.r.detail.aiJudged, r.r.detail.failedBatches], [['其他', '風控'], 1, 0], '未送出者未判、不記失敗')
                    const st = JSON.parse(fs.readFileSync(`${e.dir}/state/taxonomy.json`, 'utf8'))
                    assert.deepEqual(st.jobs.map((j) => Object.keys(j.fails || {}).length), [0], '工作待下輪、無失敗計數')
                }
            }
        })
    })

    describe('類別名恰為一般物件之成員名', () => {

        it('類別取名 constructor、toString、__proto__ 而未給關鍵詞者:新增類別之提示詞與重判範圍照常(視為沒有關鍵詞),不拋;給了關鍵詞者照用', () => {
            const names = ['constructor', 'toString', '__proto__', 'hasOwnProperty']
            const vocab = resolveSummarizeVocab({ categories: ['恆星', ...names, '其他'], fallbackCategory: '其他', categoryHints: { 恆星: ['主序'] } })
            const domain = createRetagDomain({ vocab })
            const cur = taxonomyOf(vocab)
            for (const category of names) {
                const p = domain.buildPrompt([{ title: '甲', category: '其他' }], { focus: { reason: 'add', category } })
                assert.ok(p.includes(`本次分類清單新增了「${category}」：`), category)
                assert.deepEqual([inAddScope({ category: '恆星', title: '主序星' }, category, cur), inAddScope({ category: '其他', title: '甲' }, category, cur)], [false, true], category)
            }
            assert.ok(domain.buildPrompt([{ title: '甲', category: '其他' }], { focus: { reason: 'add', category: '恆星' } }).includes('新增了「恆星」（相關關鍵詞：主序）'))
            assert.equal(inAddScope({ category: 'toString', title: '主序星' }, '恆星', cur), true)
        })
    })

    describe('維運(ops/taxonomyOps)', () => {
        it('status 唯讀預覽(不寫狀態檔);requeue 排入現行類別之重判(類別不在清單即拋);proposals 依篇數彙整 categoryRaw', async () => {
            const dir = `${TMP}/ops`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '其他' }, { title: '乙', category: '其他' }, { title: '丙', category: '方法' }])
            for (const n of await notes.select({ category: '其他' })) await notes.patch(n.id, { categoryRaw: n.title === '甲' ? '風控' : '另案' })
            await notes.patch((await notes.select({ title: '丙' }))[0].id, { categoryRaw: '風控' })
            const dirs = { state: `${dir}/state` }
            const vocab = resolveSummarizeVocab(BASE)
            const s = await taxonomyStatus({ stores: { notes }, dirs, vocab }, { nowIso: NOW })
            assert.deepEqual([s.initialized, s.jobs.length, fs.existsSync(`${dirs.state}/taxonomy.json`)], [true, 0, false])
            assert.throws(() => requeueCategory({ dirs, vocab }, '不存在'), /不在現行分類清單/)
            assert.deepEqual(requeueCategory({ dirs, vocab }, '其他', { nowIso: NOW }), { added: true, id: 'rejudge:requeue:其他' })
            assert.equal(requeueCategory({ dirs, vocab }, '其他', { nowIso: NOW }).added, false, '不重複排入')
            const s2 = await taxonomyStatus({ stores: { notes }, dirs, vocab }, { nowIso: NOW })
            assert.deepEqual(s2.jobs.map((j) => [j.id, j.ai]), [['rejudge:requeue:其他', 2]])
            const p = await categoryProposals({ notes })
            assert.deepEqual(p.map((x) => [x.raw, x.count]), [['風控', 2], ['另案', 1]])
            assert.deepEqual(jobScope({ kind: 'rejudge', reason: 'add', category: '風控', judged: [] }, await notes.select(), taxonomyOf({ ...vocab, categories: [...vocab.categories, '風控'] })).mechanical.length, 2)
        })

        it('狀態檔與重標子階段同一份(<state>/TAXONOMY_STATE_FILE);deps 不全即拋;proposalsOf 之 top／samples', async () => {
            const dir = `${TMP}/ops2`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }])
            const dirs = { state: `${dir}/state` }
            const vocab = resolveSummarizeVocab(BASE)
            requeueCategory({ dirs, vocab }, '方法', { nowIso: NOW })
            assert.ok(fs.existsSync(path.join(dirs.state, TAXONOMY_STATE_FILE)))
            // 子階段讀同一份狀態檔:維運排入之工作即本輪之待處理工作
            const r = await runRetag({ notes, vocab: BASE, dir, callAI: async (p) => ({ ok: true, data: [...p.matchAll(/^\d+\. 【(.+?)】/gm)].map((m, i) => ({ index: i + 1, category: '方法' })) }) })
            assert.deepEqual([r.r.detail.initialized, r.r.detail.aiJudged, r.r.detail.jobsDone], [false, 1, 1])
            await assert.rejects(() => taxonomyStatus({ stores: { notes } }), /taxonomyStatus 需要 \{ stores, dirs, vocab \}/)
            assert.throws(() => requeueCategory({ dirs }, '方法'), /requeueCategory 需要 \{ dirs, vocab \}/)
            const rows = [{ categoryRaw: '乙', title: '1' }, { categoryRaw: '甲', title: '2' }, { categoryRaw: '甲', title: '3' }, { categoryRaw: ' ', title: '4' }]
            assert.deepEqual(proposalsOf(rows, { top: 1, samples: 1 }), [{ raw: '甲', count: 2, samples: ['2'] }])
            assert.deepEqual(proposalsOf('x'), [])
            // 同篇數者依碼元序(不隨執行環境之地區設定而異);top 截取者亦依此序
            const tie = ['統計', 'b', '其他', 'B', 'a-1', 'a_1'].map((categoryRaw) => ({ categoryRaw }))
            assert.deepEqual([proposalsOf(tie).map((x) => x.raw), proposalsOf(tie, { top: 1 }).map((x) => x.raw)], [['B', 'a-1', 'a_1', 'b', '其他', '統計'], ['B']])
        })
    })

    // ══════════════════════════ 升版:分類法之排序改碼元序 ══════════════════════════
    describe('升版:以排序改碼元序之前之狀態檔為起點', () => {
        /** 改前版本所存之版本雜湊與清單次序(實跑改前程式所得,寫死) */
        const OLD = {
            '預設詞彙': {
                vocab: {},
                version: 'f9f2c7dd9fe1',
                next: '9c964a0ca07e',
                applied: {
                    categories: ['工具與實作', '方法與技術', '其他', '流程與實務', '風險與限制', '原理與概念', '評估與驗證', '資料與指標', '模型與演算法'],
                    claimTypes: ['教學示範', '理論模型', '實務經驗', '實證研究', '廠商內容', '觀點評論'],
                    evidenceLevels: ['中', '低', '高'],
                },
            },
            '中英混排、有改名退役與關鍵詞之宣告': {
                vocab: {
                    categories: ['AI', 'finance', 'Other', 'data_science', 'data-mining', '統計', '其他'],
                    claimTypes: ['實證研究', 'Opinion', 'theory'],
                    evidenceLevels: ['高', '中', '低'],
                    categoryRenames: { machine: 'AI', Banking: 'finance' },
                    categoryRetire: ['misc', 'Legacy'],
                    categoryHints: { finance: ['risk', 'Alpha'], AI: ['neural', 'GPU'] },
                },
                version: 'b0cab0c008f7',
                next: 'a00f245f50ef',
                applied: {
                    categories: ['其他', '統計', 'AI', 'data_science', 'data-mining', 'finance', 'Other'],
                    claimTypes: ['實證研究', 'Opinion', 'theory'],
                    evidenceLevels: ['中', '低', '高'],
                },
            },
        }

        for (const [name, { vocab, version, next, applied }] of Object.entries(OLD)) {
            it(`${name}:狀態檔只多一筆沿革(工作 0、守門 0),AI 呼叫 0、重標工作 0,記錄與 md 不變;其後之輪不再增`, async () => {
                const dir = `${TMP}/upgrade-${version}`
                const file = `${dir}/state/${TAXONOMY_STATE_FILE}`
                const T0 = '2026-10-01T10:00:00+08:00'
                const guard = { field: 'category', name: '未宣告之舊類' }
                const old = { version, applied, jobs: [], pending: [guard], mdStale: [], history: [{ at: T0, version, event: 'init' }], stateVersion: 1 }
                fs.mkdirSync(path.dirname(file), { recursive: true })
                fs.writeFileSync(file, JSON.stringify(old, null, 2))
                const notes = seedRetagNotes(`${dir}/notes`, vocab, applied.categories.map((category, i) => ({ title: `筆記${i}`, category, claimType: applied.claimTypes[i % applied.claimTypes.length], evidenceLevel: '中' })))
                const snap = async () => {
                    const rows = await notes.select()
                    return [JSON.stringify(rows), rows.map((n) => [fs.readFileSync(n.file, 'utf8'), fs.statSync(n.file).mtimeMs])]
                }
                const before = await snap()
                assert.equal(before[1].length, applied.categories.length)
                const run = () => runRetag({ notes, vocab, dir, callAI: async () => assert.fail('升版不得呼叫 AI') })
                const r1 = await run()
                const s1 = JSON.parse(fs.readFileSync(file, 'utf8'))
                assert.deepEqual(s1.history, [...old.history, { at: NOW, from: version, version: next, event: 'change', jobs: 0, pending: 0 }])
                assert.deepEqual([s1.version, s1.jobs, s1.pending, s1.mdStale], [next, [], [guard], []])
                for (const k of Object.keys(applied)) assert.deepEqual([...s1.applied[k]].sort(), [...applied[k]].sort(), `${k} 之成員不變`)
                assert.deepEqual([r1.r.detail.initialized, r1.r.detail.changed, r1.r.detail.aiJudged, r1.r.detail.mechChanged, r1.bag.has('notesTagChanged')], [false, 0, 0, 0, false])
                assert.ok(!r1.logger.lines.some((l) => l.includes('排入重標工作')), r1.logger.lines.join('\n'))
                assert.deepEqual(await snap(), before, '記錄、md 內容與修改時刻')
                await run()
                assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).history, s1.history, '再跑不再增')
                assert.deepEqual(await snap(), before)
            })
        }

        it('升版時有未完之重標工作:工作照留(不重複、不作廢),續辦如常', async () => {
            const { vocab, version, next, applied } = OLD['中英混排、有改名退役與關鍵詞之宣告']
            const dir = `${TMP}/upgrade-jobs`
            const file = `${dir}/state/${TAXONOMY_STATE_FILE}`
            const T0 = '2026-10-01T10:00:00+08:00'
            const job = { kind: 'rejudge', reason: 'requeue', category: 'finance', id: 'rejudge:requeue:finance', createdAt: T0, judged: [], fails: {} }
            fs.mkdirSync(path.dirname(file), { recursive: true })
            fs.writeFileSync(file, JSON.stringify({ version, applied, jobs: [job], pending: [], mdStale: [], history: [], stateVersion: 1 }))
            const notes = seedRetagNotes(`${dir}/notes`, vocab, [{ title: '甲', category: 'finance' }, { title: '乙', category: 'AI' }])
            let n = 0
            const r = await runRetag({
                notes,
                vocab,
                dir,
                callAI: async () => {
                    n++
                    return { ok: true, data: [{ index: 1, category: 'finance' }] }
                }
            })
            const s = JSON.parse(fs.readFileSync(file, 'utf8'))
            assert.deepEqual([n, r.r.detail.aiJudged, r.r.detail.jobsDone, s.jobs, s.version], [1, 1, 1, [], next])
            assert.deepEqual(s.history.map((h) => [h.event, h.jobs, h.job]), [['change', 0, undefined], ['done', undefined, job.id]])
        })
    })

    // ══════════════════════════ 產出鏈(stores/noteProduced;跨套件之產出鏈規格 §3、§4;使用端需求見 Gitea #107)══════════════════════════
    // 重標之 stage 依有無呼叫 AI 分兩值:機械改名與 categoryRaw 採納(不呼叫 AI)為 standards-fix、seat／provider 皆 null;AI 重判為 retag,帶席位(未設重標席即沿用摘要席 summarize.ai)、實際成交條目與 promptFp;
    //   成交條目未知(覆寫之 callAI 未回 providerId)不寫產出鏈;記錄與 md front matter 之純量鍵同時更新;md 修補(依記錄現值)亦同步純量鍵
    describe('產出鏈', () => {
        const STAMP = '20261108200009'
        const V2 = { categories: ['方法論', '風險', '其他'], claimTypes: ['實證研究', '觀點評論'], evidenceLevels: BASE.evidenceLevels, categoryRenames: { 方法: '方法論' } }
        const ADD = { ...BASE, categories: [...BASE.categories, '風控'], categoryHints: { 風控: ['回撤'] } }
        const frontProduced = (file) => Object.fromEntries(Object.entries(readMd(file).front).filter(([k]) => k.startsWith('produced')))

        it('機械改名:produced 之 seat／provider 為 null、stage standards-fix、stamp＝ctx.stamp、無 promptFp、歷史 +1(舊 produced 在前);md 之 produced_provider 移除', async () => {
            const dir = `${TMP}/prov-mech`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }])
            const old = { v: 1, stamp: '20261107100000', stage: 'summarize', seat: 'summarize.ai', provider: 'x:one', promptFp: '5118f8f40bf0dc40', pkg: 'w-knowledge-summarize@1.0.0', at: '2026-11-07T10:00:00+08:00' }
            const [n0] = await notes.select()
            await notes.patch(n0.id, { produced: old, producedHistory: [old], producedHistoryDropped: 0 })
            writeMd(n0.file, { ...readMd(n0.file).front, produced_stamp: old.stamp, produced_stage: 'summarize', produced_provider: 'x:one' }, readMd(n0.file).body)
            await runRetag({ notes, vocab: BASE, dir })
            const r = await runRetag({ notes, vocab: V2, dir, stamp: STAMP, callAI: async () => assert.fail('改名不呼叫 AI') })
            assert.equal(r.r.detail.mechChanged, 1)
            const [n] = await notes.select()
            assert.deepEqual(n.produced, { v: 1, stamp: STAMP, stage: 'standards-fix', seat: null, provider: null, pkg: n.produced.pkg, at: NOW })
            assert.match(n.produced.pkg, /^w-knowledge-summarize@\d+\.\d+\.\d+/)
            assert.deepEqual(n.producedHistory, [old, n.produced])
            assert.deepEqual(frontProduced(n.file), { produced_stamp: STAMP, produced_stage: 'standards-fix' }, '同輪 md 更新、舊 produced_provider 移除')
            assert.equal(readMd(n.file).front.category, '方法論')
        })

        it('輪次外(ctx 無 stamp):stamp 為 null、md 省略 produced_stamp;無產出鏈之舊筆記亦從頭起算(歷史 1 筆、不回填前史)', async () => {
            const dir = `${TMP}/prov-nostamp`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }])
            await runRetag({ notes, vocab: BASE, dir })
            await runRetag({ notes, vocab: V2, dir })
            const [n] = await notes.select()
            assert.deepEqual([n.produced.stamp, n.producedHistory.length, n.producedHistoryDropped], [null, 1, 0])
            assert.deepEqual(frontProduced(n.file), { produced_stage: 'standards-fix' })
        })

        it('AI 重判:seat 為 summarize.ai(重標席未設即沿用摘要席)、provider＝該批呼叫之成交條目(遞補時為遞補者)、promptFp 為 16 碼、stamp＝ctx.stamp;維持原類別者不寫(無改寫即無產出)', async () => {
            const dir = `${TMP}/prov-ai`
            const notes = seedRetagNotes(dir, BASE, [{ title: '回撤控制乙', category: '方法' }, { title: '落點甲', category: '其他' }])
            await runRetag({ notes, vocab: BASE, dir })
            const calls = []
            const callAI = async (p) => {
                calls.push(p)
                return { ok: true, providerId: 'fb:fallback-one', data: [...p.matchAll(/^\d+\. 【(.+?)】/gm)].map((m, i) => ({ index: i + 1, category: m[1] === '回撤控制乙' ? '風控' : '其他' })) }
            }
            const r = await runRetag({ notes, vocab: ADD, dir, stamp: STAMP, callAI })
            assert.deepEqual([r.r.detail.aiChanged, r.r.detail.aiKept, calls.length], [1, 1, 1], JSON.stringify(r.r.detail))
            const by = Object.fromEntries((await notes.select()).map((n) => [n.title, n]))
            const yi = by['回撤控制乙']
            assert.deepEqual([yi.category, yi.produced.stage, yi.produced.seat, yi.produced.provider, yi.produced.stamp], ['風控', 'retag', 'summarize.ai', 'fb:fallback-one', STAMP])
            // 本案之詞彙為未經解析之 plain 物件 → 重標角色之提示詞指紋算不出:省略 promptFp 並記一行 INFO(指紋是附記,不拖垮寫入);指紋有值之案見 unit-flow-summarize-provenance
            assert.equal('promptFp' in yi.produced, false)
            assert.equal(r.logger.lines.filter((l) => /^INFO 分類法：提示詞指紋算不出（retag：/.test(l)).length, 1, r.logger.lines.join('\n'))
            assert.deepEqual(frontProduced(yi.file), { produced_stamp: STAMP, produced_stage: 'retag', produced_provider: 'fb:fallback-one' }, 'md 之 produced_stage 同記錄')
            const jia = by['落點甲']
            assert.deepEqual([jia.produced, jia.producedHistory, Object.keys(frontProduced(jia.file))], [undefined, undefined, []], '維持原類別者不改寫、不寫產出鏈')
        })

        it('AI 重判之成交條目未知(覆寫之 callAI 未回 providerId):類別照改、tagChangedAt 照寫,但不寫產出鏈(寧缺勿假);md 之 front 不動產出鏈鍵', async () => {
            const dir = `${TMP}/prov-ai-unknown`
            const notes = seedRetagNotes(dir, BASE, [{ title: '回撤控制乙', category: '方法' }])
            await runRetag({ notes, vocab: BASE, dir })
            const callAI = async (p) => ({ ok: true, data: [...p.matchAll(/^\d+\. 【(.+?)】/gm)].map((m, i) => ({ index: i + 1, category: '風控' })) })
            await runRetag({ notes, vocab: ADD, dir, stamp: STAMP, callAI })
            const [n] = await notes.select()
            assert.deepEqual([n.category, n.tagChangedAt, 'produced' in n, 'producedHistory' in n], ['風控', NOW, false, false])
            assert.deepEqual(frontProduced(n.file), {})
            assert.equal(readMd(n.file).front.category, '風控')
        })

        it('md 改寫失敗(記錄已改)→ 下輪依記錄現值修補時,front 之 produced_* 純量鍵一併同步(md 為記錄之投影)', async () => {
            const dir = `${TMP}/prov-repair`
            const notes = seedRetagNotes(dir, BASE, [{ title: '甲', category: '方法' }])
            const [n0] = await notes.select()
            await runRetag({ notes, vocab: BASE, dir })
            fs.renameSync(n0.file, `${n0.file}.bak`) // md 暫時不在 → 改寫失敗
            const r1 = await runRetag({ notes, vocab: V2, dir, stamp: STAMP })
            assert.equal(r1.r.detail.mdFailed, 1)
            assert.equal((await notes.get(n0.id)).produced.stage, 'standards-fix', '記錄已寫產出鏈')
            fs.renameSync(`${n0.file}.bak`, n0.file)
            const r2 = await runRetag({ notes, vocab: V2, dir, stamp: '20261108210000' })
            assert.equal(r2.r.detail.mdRepaired, 1)
            const n = await notes.get(n0.id)
            assert.equal(n.producedHistory.length, 1, '修補 md 不追加歷史(只依記錄現值投影)')
            assert.deepEqual(frontProduced(n.file), { produced_stamp: STAMP, produced_stage: 'standards-fix' }, '同步為記錄現值(第一輪之 stamp,非修補輪之 stamp)')
            assert.equal(readMd(n.file).front.category, '方法論')
        })
    })
})
