import { testEvent, testPool } from "../testing/lifeEventFixtures.ts"
import { describe, expect, it } from "vitest"
import { createGameRuntime } from "./createGameRuntime.ts"
import { toGameState, toRuntimeRestore } from "./gameStateProjection.ts"
import { TICKS_PER_YEAR, TICKS_PER_SEASON } from "../core/index.ts"
import { fixedLife } from "../testing/lifeFixtures.ts"

describe("季度事件与年度年龄", () => {
  it("前三 Tick 只推进日历，第 4 Tick 结算事件与收益；满年才增龄", () => {
    const runtime = createGameRuntime({ seed: 42, pools: [testPool("季度", 0, [testEvent("季俸", {
      effects: [{ type: "resource.change", resource: "灵石", amount: 2 }],
    })])] })
    const before = runtime.getSnapshot()
    const initialAge = before.player.character!.age
    const partial = runtime.advanceTicks(TICKS_PER_SEASON - 1)
    expect(partial.events).toEqual([])
    expect(partial.snapshot.time).toEqual({ ticks: 3, year: 0, season: 1, tickOfSeason: 3 })
    expect({ ...partial.snapshot, time: before.time }).toEqual(before)
    const season = runtime.advanceTicks(1)
    expect(season.events).toEqual([
      { type: "time.season_advanced", from: 0, to: 1 },
      { type: "life_event.triggered", eventId: "季俸" },
      { type: "resource.changed", characterId: "player", resource: "灵石", before: 0, requestedDelta: 2, appliedDelta: 2, after: 2 },
    ])
    expect(season.snapshot.player.character?.age).toBe(initialAge)
    runtime.advanceTicks(TICKS_PER_YEAR - TICKS_PER_SEASON - 1)
    expect(runtime.getSnapshot().player.character?.age).toBe(initialAge)
    const annual = runtime.advanceTicks(1)
    expect(annual.events.map(event => event.type)).toEqual([
      "time.advanced", "time.season_advanced", "life_event.triggered", "resource.changed",
    ])
    expect(annual.snapshot.player.character?.age).toBe(initialAge + 1)
    expect(annual.snapshot.time).toEqual({ ticks: 16, year: 1, season: 1, tickOfSeason: 0 })
    expect(annual.snapshot.resources.灵石).toBe(8)
    expect(annual.snapshot.eventHistory.occurrences["季俸"]).toEqual({ count: 4, lastTriggeredSeason: 4 })
  })

  it("冷却 3 按季计算，跨年与恢复后仍在第 3 个季准时解锁", () => {
    const pools = [testPool("冷却", 0, [testEvent("来访", { cooldown: 3 })])]
    const runtime = createGameRuntime({ seed: 42, pools })
    runtime.advanceTicks(10 * TICKS_PER_SEASON)
    expect(runtime.getSnapshot().eventHistory.occurrences["来访"]).toEqual({ count: 4, lastTriggeredSeason: 10 })
    runtime.advanceTicks(2 * TICKS_PER_SEASON + 3)
    const saved = runtime.getSnapshot()
    expect(saved.time.year).toBe(3)
    expect(saved.eventHistory.occurrences["来访"]?.count).toBe(4)
    const restored = createGameRuntime({ pools, restore: toRuntimeRestore(toGameState(saved)) })
    const next = runtime.advanceTicks(1)
    expect(restored.advanceTicks(1)).toEqual(next)
    expect(next.snapshot.eventHistory.occurrences["来访"]).toEqual({ count: 5, lastTriggeredSeason: 13 })
  })

  it("季中恢复后逐 Tick 续跑与整批推进保持相同事件、所有状态及 RNG", () => {
    const original = createGameRuntime({ seed: 314159 })
    original.advanceTicks(2 * TICKS_PER_YEAR + 7)
    const saved = original.getSnapshot()
    const restored = createGameRuntime({ restore: toRuntimeRestore(toGameState(saved)) })
    expect(restored.getSnapshot()).toEqual(saved)
    const expected = original.advanceTicks(3 * TICKS_PER_YEAR + 2)
    const events = Array.from({ length: 3 * TICKS_PER_YEAR + 2 }, () => restored.advanceTicks(1).events).flat()
    expect(events).toEqual(expected.events)
    expect(restored.getSnapshot()).toEqual(expected.snapshot)
  })

  it("寿终前一 Tick 仍在世；死亡当 Tick 中断余量并封锁后续推进", () => {
    const runtime = createGameRuntime({ seed: 42, life: fixedLife(1) })
    runtime.advanceTicks(TICKS_PER_YEAR - 1)
    expect(runtime.getSnapshot().player.character?.life.status).toBe("alive")
    const death = runtime.advanceTicks(5)
    expect(death.executedTicks).toBe(1)
    expect(death.interrupted).toBe(true)
    expect(death.snapshot.player.character?.life.death).toEqual({ cause: "寿尽", age: 1, atYear: 1 })
    expect(death.snapshot.time.ticks).toBe(TICKS_PER_YEAR)
    const blocked = runtime.advanceTicks(1)
    expect(blocked.executedTicks).toBe(0)
    expect(blocked.snapshot).toEqual(death.snapshot)
    expect(blocked.events).toEqual([expect.objectContaining({ type: "command.rejected", code: "GAME_ALREADY_ENDED" })])
  })
})
