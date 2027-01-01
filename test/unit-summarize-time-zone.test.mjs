// unit-summarize-time-zone.test.mjs — 時刻判定與主機時區無關:同一組輸入於 UTC、台北、紐約之子行程(env.TZ)結果相同
// 規格(抓取套件之時刻字串規則;跨套件之產出鏈 §6):時刻字串須帶 Z 或 ±hh:mm,省略偏移或只給日期者依主機時區解讀會得不同結果,故不合即拋;
//   已存之不帶時差舊值走「無法解析」之處置(依產出鏈選件有時刻條件時不符),不依主機時區猜
// 子行程為 test/tools/timeZoneProbe.mjs;偏移須確已生效(時區名無效時 node 靜默當 UTC)
// 執行:自套件根 node <mocha> test/unit-summarize-time-zone.test.mjs(暫存 test/_tmp/summarize-time-zone-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TMP = path.resolve(HERE, `_tmp/summarize-time-zone-${process.pid}`).replace(/\\/g, '/')
const PROBE = path.resolve(HERE, 'tools/timeZoneProbe.mjs')
/** 時區 → [1 月, 7 月] 之 getTimezoneOffset(分;紐約有夏令時間) */
const ZONES = { 'Etc/UTC': [0, 0], 'Asia/Taipei': [-480, -480], 'America/New_York': [300, 240] }

describe('unit-summarize-time-zone', function() {

    before(() => fs.mkdirSync(TMP, { recursive: true }))
    after(() => fs.rmSync(TMP, { recursive: true, force: true }))

    it('UTC、台北、紐約三個行程時區下結果逐項相同:帶時差之時刻以時刻比較,省略偏移之參數一律拒,不帶時差之舊值不依時區猜', function() {
        const got = {}
        for (const [tz, offset] of Object.entries(ZONES)) {
            const r = spawnSync(process.execPath, [PROBE, TMP], { env: { ...process.env, TZ: tz }, encoding: 'utf8', windowsHide: true, timeout: 60000 })
            assert.equal(r.status, 0, `${tz}:${r.stderr}`)
            const out = JSON.parse(r.stdout.trim().split('\n').pop())
            assert.deepEqual(out.offset, offset, `${tz} 之偏移須確已生效`)
            got[tz] = out.result
        }
        const want = {
            // 起點 2026-11-01T00:00+08:00＝10-31T16:00Z:a(15:59Z)在前,b、d 在後;c 為 3 月
            sinceTz: ['b-midnight-after', 'd-utc'],
            untilTz: ['a-midnight-before', 'c-dst'],
            sinceDst: ['c-dst'], // c＝07:30Z(夏令跨日點之固定偏移寫法);不帶時差之 f 不符
            sinceNoOffset: 'throw:Error:notesByProvenance 之 cond.since 須為可解析之時刻字串且帶時差',
            untilDateOnly: 'throw:Error:notesByProvenance 之 cond.until 須為可解析之時刻字串且帶時差',
            deadline: '2026-11-30T16:01:00.000Z',
            deadlineNoOffset: 'throw:RangeError:invalid nowIso: must be a time string with timezone',
            applyNoOffset: 'throw:Error:invalid opt.at: must be a time string with timezone',
            // 處置帳:起點 16:45Z;a＝16:30Z 在前、b＝17:00Z 在後;不帶時差之舊列無從判定先後——即拋並指名該列,明給 allowBad 者略過該列
            ledgerSince: 'throw:Error:處置帳 stock-fix.jsonl 有 1 列之時刻無法解析',
            ledgerSinceAllowBad: ['b'],
            ledgerSinceNoOffset: 'throw:Error:invalid opt.since: must be a time string with timezone',
            syncNoOffset: 'throw:Error:invalid deps.clock.iso8(): must be a time string with timezone',
        }
        for (const tz of Object.keys(ZONES)) assert.deepEqual(got[tz], want, tz)
    })
})
