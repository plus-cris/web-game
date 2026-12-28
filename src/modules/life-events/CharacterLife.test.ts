import { TICKS_PER_YEAR, calendarFromTicks } from "../../core/index.ts"
import { describe, expect, it } from "vitest"
import { ClockModule, CoreBus, defineQuery, issueCommand, runQuery, advanceTicksCommand, currentTimeQuery } from "../../core/index.ts"
import { CharacterModule, characterSnapshotQuery, characterEndgameBlockerQuery } from "../character/index.ts"
import { RebirthModule, rebirthCreateCharacter } from "../rebirth/index.ts"
import { RngModule } from "../rng/index.ts"
import { LIFE_EVENT_POOLS } from "../../data/module/life-events/index.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { fixedLife } from "../../testing/lifeFixtures.ts"
import { testEvent, testPool } from "../../testing/lifeEventFixtures.ts"
import { LifeEventsModule, lifeEventsResolveTick } from "./index.ts"
import type { LifeEventExternalContext, LifeEventPoolDefinition } from "./index.ts"

function setup(pools: readonly LifeEventPoolDefinition[]) {
  const bus = new CoreBus()
  const rng = new RngModule({ state: 314159 })
  rng.register(bus)
  const character = new CharacterModule()
  character.register(bus)
  new RebirthModule({ life: fixedLife(3) }).register(bus)
  bus.dispatchCommand(issueCommand(rebirthCreateCharacter, undefined))
  const context = defineQuery<"测试.生命条件", void, LifeEventExternalContext>("测试.生命条件")
  const fixture = createTestGameState()
  bus.registerQuery(context, () => {
    const state = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
    if (state === null) throw new Error("测试角色未初始化")
    return { ...fixture, time: bus.executeQuery(runQuery(currentTimeQuery, undefined)), player: { ...fixture.player, ...state } }
  })
  new LifeEventsModule({ pools, context: runQuery(context, undefined), effectCommand: () => {
    throw new Error("死亡必须直接调用 Character，不能经过通用效果适配")
  } }).register(bus)
  const clock = new ClockModule({
    blocked: () => bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined)),
    interrupted: () => bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined)) !== null,
  })
  clock.register(bus)
  return { bus, character, rng, clock }
}

describe("Rebirth → Character → LifeEvents 生命闭环", () => {
  it("生产寿尽池读取当年年龄，死亡即时落地，剩余 Tick 截断且终局拒绝零 RNG", () => {
    const { bus, character, rng, clock } = setup(LIFE_EVENT_POOLS.filter((pool) => pool.id === "终局"))
    const before = rng.getState()
    bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 2 * TICKS_PER_YEAR }))
    expect(character.getState()?.life.status).toBe("alive")
    expect(rng.getState()).toEqual(before)
    const { result, events } = bus.withEventTrace(() => bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 10 * TICKS_PER_YEAR })))
    expect(result.executedTicks).toBe(1 * TICKS_PER_YEAR)
    expect(result.interrupted).toBe(true)
    expect(calendarFromTicks(clock.getState().ticks).year).toBe(3)
    expect(character.getState()?.life.death).toEqual({ cause: "寿尽", age: 3, atYear: 3 })
    expect(events.filter((event) => !event.type.startsWith("core.")).map((event) => ({ type: event.type, payload: event.payload }))).toEqual([
      ...Array.from({ length: 3 }, (_, i) => ({ type: "time.season_advanced", payload: { from: 8 + i, to: 9 + i } })),
      { type: "time.advanced", payload: { from: 2, to: 3 } },
      { type: "time.season_advanced", payload: { from: 11, to: 12 } },
      { type: "life_event.triggered", payload: { eventId: "寿终正寝" } },
      { type: "character.died", payload: { characterId: "player", cause: "寿尽", age: 3, atYear: 3 } },
    ])
    const after = rng.getState()
    expect(after).not.toEqual(before)
    expect(bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined))).toEqual({ terminated: true })
    expect(bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: -1 })).executedTicks).toBe(0)
    expect(rng.getState()).toEqual(after)
  })

  it("死亡后的同事件效果和后续池均不执行，不依赖事件队列落地生命状态", () => {
    const { bus, character } = setup([
      testPool("前池", 0, [testEvent("死亡事件", { effects: [
        { type: "character.die", cause: "寿尽" }, { type: "flag.set", key: "不应写入" },
      ] })]),
      testPool("后池", 1, [testEvent("不应发生", { effects: [{ type: "flag.set", key: "不应写入" }] })]),
    ])
    const { events } = bus.withEventTrace(() => bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 5 * TICKS_PER_YEAR })))
    expect(character.getState()?.life.death).toEqual({ cause: "寿尽", age: 0, atYear: 0 })
    expect(events.filter((event) => event.type === "life_event.triggered").map((event) => event.payload)).toEqual([{ eventId: "死亡事件" }])
  })
})
