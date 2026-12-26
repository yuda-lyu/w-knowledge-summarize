// unit-summarize-interrupt-retag.test.mjs — 中斷後重跑:重標於每一個磁碟或集合動作失敗後,由其後各輪續行至工作清空,即與一次做完相同
// 規則(出自 stages/retagStage 檔頭【中斷後重跑】;I1～I3 同 unit-summarize-interrupt):
//   I1 結果(md、記錄、待判、分類法狀態檔)與一次做完者相同(時刻、輪次除外);重標之篇數各輪相加與一次做完者相同,不漏計亦不重計
//   I2 使用者於兩次執行之間、或作業等待期間所改之檔不被覆寫
//   I3 一次做完者不留下標記
// 執行:自套件根 node <mocha> test/unit-summarize-interrupt-retag.test.mjs(暫存 test/_tmp/summarize-interrupt-retag-<pid>,測完即刪;AI 為替身)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCENES, scanScene } from './tools/faultScenes.mjs'

const TMP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), `_tmp/summarize-interrupt-retag-${process.pid}`).replace(/\\/g, '/')

describe('unit-summarize-interrupt-retag', function() {

    this.timeout(600_000)

    before(() => fs.mkdirSync(TMP, { recursive: true }))
    after(() => fs.rmSync(TMP, { recursive: true, force: true }))

    it('重標:逐格掃描(每一個動作 × 拋錯、中止、等待期間改檔 × 兩次之間有無改檔)', async () => {
        // I1、I2、I3
        const r = await scanScene(SCENES.find((x) => x.name === '重標'), TMP)
        assert.ok(r.actions.length >= 120, `動作過少(情境或注入失效):${r.actions.length}`)
        assert.ok(r.cells >= r.actions.length * 4, `格數:${r.cells}`)
        assert.deepEqual(r.bad.map((b) => `k=${b.k} ${b.mode}${b.edited ? '＋改檔' : ''} [${b.fired}] ${b.why}`), [])
    })
})
