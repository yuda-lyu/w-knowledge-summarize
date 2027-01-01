// timeZoneProbe.mjs — 供 unit-summarize-time-zone 以子行程(env.TZ)執行:同一組輸入跑本套件之時刻判定,結果以 JSON 印出一行;
//   只寫給定之暫存資料夾(處置帳之讀取案),存量處置與同步以空計畫、預期於入口即拋;不呼叫 AI、不連網
//   用法:node test/tools/timeZoneProbe.mjs <暫存資料夾>

import fs from 'node:fs'
import { memStore } from './captureForTest.mjs'
import { notesByProvenance } from '../../src/ops/notesByProvenance.mjs'
import { noteHoldDeadlineOf } from '../../src/stores/noteHolds.mjs'
import { applyNoteStockFix, readNoteStockLedger } from '../../src/standards/stockFix.mjs'
import { syncNotes } from '../../src/ops/syncNotes.mjs'

const dir = `${process.argv[2]}/tz-${process.pid}`
fs.mkdirSync(dir, { recursive: true })
/** 呼叫之結果:回傳值,或「throw:<類別>:<訊息至格式說明之前>」 */
const outcome = async (fn) => {
    try {
        return await fn()
    }
    catch (e) {
        return `throw:${e.name}:${String(e.message).replaceAll(`${dir}/`, '').split(/: YYYY|（/)[0]}`
    }
}
// 處置帳:帶時差之列(含 Z)與手改之不帶時差舊列
const ledger = `${dir}/stock-fix.jsonl`
fs.writeFileSync(ledger, `${[['a', '2026-11-01T00:30:00+08:00'], ['b', '2026-10-31T17:00:00Z'], ['c-no-offset', '2026-11-01T00:00:00']]
    .map(([id, at]) => JSON.stringify({ at, object: 'note', id, stds: ['SS3'] })).join('\n')}\n`, 'utf8')
const idsSince = (since, more) => outcome(() => readNoteStockLedger(ledger, { since, ...more }).map((r) => r.id))
const P = (at) => ({ v: 1, stamp: null, stage: 'summarize', seat: null, provider: null, pkg: 'w-x@1.0.0', at })
// 已存之 at:帶時差者(含午夜前後、美東夏令跨日點),與手改之不帶時差舊值
const rows = [
    ['a-midnight-before', '2026-10-31T23:59:00+08:00'],
    ['b-midnight-after', '2026-11-01T00:01:00+08:00'],
    ['c-dst', '2026-03-08T02:30:00-05:00'],
    ['d-utc', '2026-11-01T00:00:00Z'],
    ['e-no-offset', '2026-11-01T00:00:00'],
    ['f-no-offset-dst', '2026-03-08T02:30:00'],
    ['g-date-only', '2026-11-01'],
].map(([id, at]) => ({ id, produced: P(at) }))
const deps = { stores: { notes: memStore(rows) } }
const slugs = (cond) => outcome(async () => (await notesByProvenance(deps, cond)).map((x) => x.slug))

const now = new Date(Date.UTC(2026, 0, 15, 12))
const jul = new Date(Date.UTC(2026, 6, 15, 12))
const out = {
    offset: [now.getTimezoneOffset(), jul.getTimezoneOffset()],
    result: {
        sinceTz: await slugs({ since: '2026-11-01T00:00:00+08:00' }),
        untilTz: await slugs({ until: '2026-10-31T16:00:00Z' }),
        sinceDst: await slugs({ since: '2026-03-08T07:30:00Z', until: '2026-03-08T08:00:00Z' }),
        sinceNoOffset: await slugs({ since: '2026-11-01T00:00:00' }),
        untilDateOnly: await slugs({ until: '2026-11-01' }),
        deadline: await outcome(() => noteHoldDeadlineOf('2026-11-01T00:01:00+08:00')),
        deadlineNoOffset: await outcome(() => noteHoldDeadlineOf('2026-11-01T00:01:00')),
        applyNoOffset: await outcome(async () => {
            await applyNoteStockFix({ stores: { notes: memStore([]) }, dirs: { state: `${dir}/state` } }, { items: [], unfixable: [] }, { at: '2026-11-01T00:01:00' })
            return 'resolved'
        }),
        ledgerSince: await idsSince('2026-10-31T16:45:00Z'),
        ledgerSinceAllowBad: await idsSince('2026-10-31T16:45:00Z', { allowBad: true }),
        ledgerSinceNoOffset: await idsSince('2026-11-01T00:00:00'),
        syncNoOffset: await outcome(async () => {
            await syncNotes({ stores: { notes: memStore([]) }, dirs: { state: `${dir}/state` }, clock: { iso8: () => '2026-11-01T00:01:00' } })
            return 'resolved'
        }),
    },
}
console.log(JSON.stringify(out))
