import { advanceAndComplete } from "./completeBattleReports.ts"
import { TICKS_PER_YEAR, TICKS_PER_SEASON } from "../core/index.ts"
import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { createGameRuntime } from "./createGameRuntime.ts"
import { issueCommand, runQuery } from "../core/index.ts"
import { cultivationAdd, cultivationBreakthrough, cultivationStateQuery } from "../modules/cultivation/index.ts"
import { lifeEventsStateQuery } from "../modules/life-events/index.ts"
import { techniquesLearn, techniquesActivate } from "../modules/techniques/index.ts"
import { testEvent, testPool } from "../testing/lifeEventFixtures.ts"
import { toGameState, toRuntimeRestore } from "./gameStateProjection.ts"

describe("完整 Runtime 人生事件装配", () => {
  it("季度事件固定种子金标：完整事件字段、顺序与 RNG 驱动结果可复现", () => {
    const runtime = createGameRuntime({ seed: 314159 })
    const result = advanceAndComplete(runtime, 300 * TICKS_PER_YEAR)
    expect(result.executedTicks).toBe(2416)
    expect(result.interrupted).toBe(true)
    expect(result.events).toHaveLength(7651)
    expect(createHash("sha256").update(JSON.stringify(result.events)).digest("hex")).toBe("d1f97c44e218f246f4450922052a11ec47ea6be81480a49fdee3c99e7abc99c4")
    expect(result.snapshot.cultivation).toEqual({ stage: "金丹", phase: "中期", exp: 26999 })
    expect(result.snapshot.resources).toEqual({ 气血: 0, 灵石: 178, 声望: 100, 真气: 1400 })
    expect(result.snapshot.techniques.activeTechniqueId).toBe("赤炎吐纳法")
    expect(result.snapshot.inventory?.equipped.weapon).toBe("百炼环首刀")
    expect(result.snapshot.techniques.equippedArtIds).toEqual(["断金劈", "炎弹连珠"])
    expect(result.snapshot.eventHistory.occurrences["血仇追杀"]).toEqual({ count: 1, lastTriggeredSeason: 604 })
    expect(result.snapshot.player.character?.life.death).toEqual({ cause: "战败", age: 153, atYear: 151 })
    const rejected = advanceAndComplete(runtime, 2 * TICKS_PER_YEAR)
    expect(rejected.snapshot).toEqual(result.snapshot)
    expect(rejected.events).toHaveLength(1)
    expect(rejected.events[0]).toMatchObject({ type: "command.rejected", code: "GAME_ALREADY_ENDED" })
  })

  it("完整恢复包含历史、Flags、资源、功法、修为和 RNG；续跑逐事件与原局一致", () => {
    const original = createGameRuntime({ seed: 314159 })
    advanceAndComplete(original, 30 * TICKS_PER_YEAR)
    const saved = original.getSnapshot()
    const restored = createGameRuntime({ restore: toRuntimeRestore(toGameState(saved)) })
    expect(restored.getSnapshot()).toEqual(saved)
    for (let i = 0; i < 1000; i++) {
      expect(advanceAndComplete(restored, 1 * TICKS_PER_YEAR)).toEqual(advanceAndComplete(original, 1 * TICKS_PER_YEAR))
      expect(restored.dispatch(issueCommand(cultivationBreakthrough, undefined))).toEqual(original.dispatch(issueCommand(cultivationBreakthrough, undefined)))
      if (original.getSnapshot().player.character?.life.status === "dead") break
    }
    expect(restored.getSnapshot().player.character?.life.status).toBe("dead")
  })

  it("同 Tick 的功法、修为、资源和 Flags 效果即时解锁后续 draw；死亡截断效果及池", () => {
    const pools = [testPool("连锁", 0, [
      testEvent("准备", { maxOccurrences: 1, effects: [
        { type: "technique.learn", techniqueId: "青木引气诀" },
        { type: "resource.change", resource: "灵石", amount: 20 },
        { type: "flag.set", key: "已准备" },
        { type: "cultivation.add", amount: 10 },
      ] }),
      testEvent("结算", { conditions: [
        { type: "flag.exists", key: "已准备" },
        { type: "event.occurred", eventId: "准备" },
        { type: "technique.active" },
        { type: "resource.at_least", resource: "灵石", value: 20 },
        { type: "cultivation.at_least", value: 1 },
      ], effects: [
        { type: "flag.unset", key: "已准备" },
        { type: "character.die", cause: "寿尽" },
        { type: "resource.change", resource: "灵石", amount: 999 },
      ] }),
    ], { draws: 2 }), testPool("后池", 1, [testEvent("不应发生")])]
    const runtime = createGameRuntime({ seed: 42, pools })
    const outcome = advanceAndComplete(runtime, 10 * TICKS_PER_YEAR)
    expect(outcome.executedTicks).toBe(TICKS_PER_SEASON)
    expect(outcome.events.map(e => e.type)).toEqual([
      "time.season_advanced", "life_event.triggered", "technique.learned", "resource.changed", "flag.set", "cultivation.gained",
      "life_event.triggered", "flag.unset", "character.died",
    ])
    expect(outcome.snapshot.flags["已准备"]).toBe(false)
    expect(outcome.snapshot.resources.灵石).toBe(20)
    expect(outcome.snapshot.eventHistory.occurrences["不应发生"]).toBeUndefined()
    const gain = outcome.events.find(e => e.type === "cultivation.gained")
    expect(gain).toMatchObject({ type: "cultivation.gained", baseAmount: 10 })
    expect(gain?.multiplierBps).not.toBe(10000)
    expect(runtime.query(runQuery(cultivationStateQuery, undefined))).toEqual(outcome.snapshot.cultivation)
    expect(runtime.query(runQuery(lifeEventsStateQuery, undefined))).toEqual(outcome.snapshot.eventHistory)
  })

  it("整批推进和逐年推进具有相同事件流、完整快照与随机终点", () => {
    const batch = createGameRuntime({ seed: 77 })
    const yearly = createGameRuntime({ seed: 77 })
    const expected = advanceAndComplete(batch, 25 * TICKS_PER_YEAR)
    const actual = Array.from({ length: 25 }, () => advanceAndComplete(yearly, 1 * TICKS_PER_YEAR).events).flat()
    expect(actual).toEqual(expected.events)
    expect(yearly.getSnapshot()).toEqual(expected.snapshot)
  })
})


it("主修切换零 Tick / 零 RNG，下一次修为结算立即使用新主修倍率", () => {
  const runtime = createGameRuntime({ seed: 314159 })
  for (const techniqueId of ["青木引气诀", "赤炎吐纳法"]) runtime.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId }))
  const first = runtime.dispatch(issueCommand(cultivationAdd, { baseAmount: 20 })).events.find(e => e.type === "cultivation.gained")
  const before = runtime.getSnapshot()
  const changed = runtime.dispatch(issueCommand(techniquesActivate, { techniqueId: "赤炎吐纳法" }))
  expect(changed.events).toEqual([{ type: "technique.activated", previousTechniqueId: "青木引气诀", techniqueId: "赤炎吐纳法" }])
  expect(changed.snapshot.rng).toEqual(before.rng)
  expect(changed.snapshot.time).toEqual(before.time)
  expect(changed.snapshot.eventHistory).toEqual(before.eventHistory)
  const second = runtime.dispatch(issueCommand(cultivationAdd, { baseAmount: 20 })).events.find(e => e.type === "cultivation.gained")
  expect(first).toBeDefined()
  expect(second).toBeDefined()
  expect(second?.multiplierBps).not.toBe(first?.multiplierBps)
  advanceAndComplete(runtime, 300 * TICKS_PER_YEAR)
  const dead = runtime.getSnapshot()
  expect(() => runtime.dispatch(issueCommand(techniquesActivate, { techniqueId: "青木引气诀" }))).toThrow("本局已结束")
  expect(runtime.getSnapshot()).toEqual(dead)
})

it("额外中断谓词返回 false 也不能越过死亡 Tick", () => {
  const runtime = createGameRuntime({ seed: 314159, interrupted: () => false })
  const outcome = advanceAndComplete(runtime, 300 * TICKS_PER_YEAR)
  expect(outcome.executedTicks).toBe(2416)
  expect(outcome.interrupted).toBe(true)
  expect(outcome.snapshot.player.character?.age).toBe(153)
  expect(outcome.events.at(-1)).toMatchObject({ type: "character.died", cause: "战败", atYear: 151 })
})
