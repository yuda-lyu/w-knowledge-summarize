// unit-summarize-interrupt.test.mjs — 中斷後重跑:存量套用、存量回退、筆記同步於每一個磁碟或集合動作失敗後,以正常環境再執行一次即與一次做完相同
// 規則(出自 standards/stockFix 檔頭【中斷後重跑】、ops/syncNotes 檔頭、stores/noteFile 檔頭【比對後才寫】):
//   I1 第 k 個動作拋錯、或行程於第 k 個動作之前中止者,再執行一次之後:各篇 md、筆記記錄、處置帳之有效列、待判、狀態檔,以及交給呼叫端之通知,皆與一次做完者相同
//      (時刻、序號、輪次除外)
//   I2 使用者於兩次執行之間、或作業等待期間所改之檔不被覆寫
//   I3 一次做完者不留下標記檔、待續檔
// 重標另見 unit-summarize-interrupt-retag(分檔:逐格執行較久)。情境與判準見 test/tools/faultScenes;注入之作法見抓取套件之 test/tools/faultKit
// 執行:自套件根 node <mocha> test/unit-summarize-interrupt.test.mjs(暫存 test/_tmp/summarize-interrupt-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deepStore, withFault, KilledError } from './tools/captureForTest.mjs'
import { SCENES, scanScene } from './tools/faultScenes.mjs'

const TMP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), `_tmp/summarize-interrupt-${process.pid}`).replace(/\\/g, '/')

describe('unit-summarize-interrupt', function() {

    this.timeout(600_000)

    before(() => fs.mkdirSync(TMP, { recursive: true }))
    after(() => fs.rmSync(TMP, { recursive: true, force: true }))

    describe('注入工具之鑑別力', () => {

        it('withFault:只計根目錄下之磁碟動作與集合動作;throw 只壞該動作、kill 自該動作起全部不生效、edit 於集合動作之前執行回呼;結束即還原 node:fs', async () => {
            const dir = `${TMP}/kit`
            fs.mkdirSync(dir, { recursive: true })
            const keep = fs.writeFileSync
            const job = async ({ notes }) => {
                try {
                    fs.writeFileSync(`${dir}/a`, '1')
                }
                catch {
                    // 作業自行攔下
                }
                await notes.patch('n', { v: 1 })
                fs.writeFileSync(`${dir}/b`, '1')
            }
            const run = async (o) => {
                fs.rmSync(dir, { recursive: true, force: true })
                fs.mkdirSync(dir, { recursive: true })
                const notes = deepStore([{ id: 'n' }])
                const r = await withFault({ root: dir, stores: { notes }, ...o }, job)
                return [r.log.length, r.fired, r.killed, fs.readdirSync(dir), (await notes.get('n')).v ?? null, r.error?.constructor.name ?? '']
            }
            const all = await run({})
            assert.deepEqual(all, [3, '', false, ['a', 'b'], 1, ''])
            assert.deepEqual(await run({ mode: 'throw', at: 1 }), [3, 'writeFileSync a', false, ['b'], 1, ''])
            assert.deepEqual(await run({ mode: 'kill', at: 1 }), [1, 'writeFileSync a', true, [], null, KilledError.name])
            assert.deepEqual((await run({ mode: 'edit', at: 2, onEdit: () => keep(`${dir}/c`, '') })).slice(1, 5), ['notes.patch n', false, ['a', 'b', 'c'], 1])
            assert.equal(fs.writeFileSync, keep)
        })

        it('scanScene:植入三種缺陷(記錄未補、改動被覆寫、通知遺失)皆列出;無缺陷者 0 格', async () => {
            // 作業:md 由「舊」改「新」,記錄 v 由 0 改 1;依 md 是否已改判斷是否已做過
            const sceneOf = (flaw) => ({
                name: `示意（${flaw || '無缺陷'}）`,
                setup: async (dir) => {
                    fs.mkdirSync(`${dir}/notes`, { recursive: true })
                    fs.mkdirSync(`${dir}/state`)
                    fs.writeFileSync(`${dir}/notes/n.md`, '舊')
                    return { dir, base: { notes: deepStore([{ id: 'n', v: 0 }]) } }
                },
                run: async (w, { notes }) => {
                    const file = `${w.dir}/notes/n.md`
                    const text = fs.readFileSync(file, 'utf8')
                    const rec = await notes.get('n')
                    const todo = flaw === '記錄未補' ? text.startsWith('舊') : rec.v === 0
                    if (flaw === '通知遺失' ? !text.startsWith('舊') && rec.v === 0 : false) {
                        await notes.patch('n', { v: 1 })
                        return { done: [] }
                    }
                    if (!todo) return { done: flaw === '通知遺失' ? [] : ['n'] }
                    const now = flaw === '改動被覆寫' ? text : fs.readFileSync(file, 'utf8')
                    if (now.startsWith('舊')) fs.writeFileSync(file, now.replace('舊', '新'))
                    await notes.patch('n', { v: 1 })
                    return { done: ['n'] }
                },
                noticeOf: (r) => r.done,
                errorsOf: () => [],
            })
            const got = {}
            for (const flaw of ['', '記錄未補', '改動被覆寫', '通知遺失']) got[flaw] = (await scanScene(sceneOf(flaw), `${TMP}/flaw${Object.keys(got).length}`)).bad.map((b) => `${b.mode}${b.edited ? '＋改檔' : ''}@${b.fired}:${b.why.split('：')[0]}`)
            assert.deepEqual(got[''], [])
            assert.ok(got['記錄未補'].some((x) => /^(throw|kill)@notes\.patch n:結果不同/.test(x)), got['記錄未補'].join('\n'))
            assert.ok(got['改動被覆寫'].some((x) => /^edit＋改檔@notes\.get n:改動被覆寫/.test(x)), got['改動被覆寫'].join('\n'))
            assert.ok(got['通知遺失'].some((x) => /^(throw|kill)@notes\.patch n:通知不同/.test(x)), got['通知遺失'].join('\n'))
        })
    })

    describe('逐格掃描(每一個動作 × 拋錯、中止、等待期間改檔 × 兩次之間有無改檔)', () => {

        for (const scene of SCENES.filter((x) => x.name !== '重標')) {
            it(`${scene.name}:再執行一次即與一次做完相同,使用者之改動不被覆寫`, async () => {
                // I1、I2、I3
                const r = await scanScene(scene, `${TMP}/${SCENES.indexOf(scene)}`)
                assert.ok(r.actions.length >= 60, `動作過少(情境或注入失效):${r.actions.length}`)
                assert.ok(r.cells >= r.actions.length * 4, `格數:${r.cells}`)
                assert.deepEqual(r.bad.map((b) => `k=${b.k} ${b.mode}${b.edited ? '＋改檔' : ''} [${b.fired}] ${b.why}`), [])
            })
        }
    })
})
