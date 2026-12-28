import { TICKS_PER_YEAR, TICKS_PER_SEASON, calendarFromTicks } from "../../core/index.ts"
import { createLifeState } from "./index.ts"
import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/index.ts"
import { runQuery } from "../../core/index.ts"
import { ClockModule, advanceTicksCommand, timeAdvanced } from "../../core/index.ts"
import { issueCommand } from "../../core/index.ts"
import { emitEvent } from "../../core/index.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import {
  CharacterModule,
  characterAgeQuery,
  characterInitialize,
  characterInnateQuery,
} from "./index.ts"

function 建装配(): { bus: CoreBus; character: CharacterModule } {
  const bus = new CoreBus()
  const character = new CharacterModule()
  character.register(bus)
  bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan: 80 }))
  return { bus, character }
}

describe("CharacterModule", () => {
  it("initialize 开局一次写入 id/innate/age=0；重复初始化显式抛错", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan: 80 }))
    expect(character.getState()?.id).toBe("player")
    expect(character.getState()?.age).toBe(0)
    expect(() =>
      bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan: 80 })),
    ).toThrow(RangeError)
  })

  it("未初始化时查询显式失败（不返回伪数据）", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    expect(() => bus.executeQuery(runQuery(characterAgeQuery, undefined))).toThrow(RangeError)
  })

  it("订阅 time.advanced 落地 age，按事件增量更新（行为兼容锚点）", () => {
    const { bus, character } = 建装配()
    bus.publishEvent(emitEvent(timeAdvanced, { from: 0, to: 1 }))
    expect(character.getState()?.age).toBe(1)
  })

  it("支持跨年增量（from 3 → to 7 时 age +4，与旧语义一致）", () => {
    const { bus, character } = 建装配()
    bus.publishEvent(emitEvent(timeAdvanced, { from: 3, to: 7 }))
    expect(character.getState()?.age).toBe(4)
  })

  it("与 Clock 端到端：advance_ticks 后 age === year（跨 Owner 拆分等价性）", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan: 80 }))
    const clock = new ClockModule()
    clock.register(bus)
    const outcome = bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 12 * TICKS_PER_YEAR }))
    expect(outcome.executedTicks).toBe(12 * TICKS_PER_YEAR)
    expect(character.getState()?.age).toBe(12)
    expect(calendarFromTicks(clock.getState().ticks).year).toBe(12)
  })

  it("订阅顺序：Character 先注册时，后注册的订阅者读到当年最新 age", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan: 80 }))
    let observed = -1
    bus.subscribe(timeAdvanced, () => {
      observed = bus.executeQuery(runQuery(characterAgeQuery, undefined)).age
    })
    const clock = new ClockModule()
    clock.register(bus)
    bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 1 * TICKS_PER_YEAR }))
    expect(observed).toBe(1)
  })

  it("查询只读：重复查询不推进 age、innate 引用即状态内对象", () => {
    const { bus, character } = 建装配()
    const first = bus.executeQuery(runQuery(characterAgeQuery, undefined))
    const second = bus.executeQuery(runQuery(characterAgeQuery, undefined))
    expect(first).toEqual(second)
    expect(bus.executeQuery(runQuery(characterInnateQuery, undefined))).toBe(
      character.getState()?.innate,
    )
    bus.publishEvent(emitEvent(timeAdvanced, { from: 0, to: 1 }))
    expect(bus.executeQuery(runQuery(characterAgeQuery, undefined))).toEqual({ age: 1 })
  })

  it("restore 回填存档状态（跳过 initialize）", () => {
    const innate = createTestInnateProfile()
    const character = new CharacterModule()
    character.restore({ id: "player", age: 33, innate, life: createLifeState(80) })
    expect(character.getState()).toEqual({ id: "player", age: 33, innate, life: createLifeState(80) })
  })

  it("初始化和年龄推进不额外发布角色事件", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan: 80 }))
    const clock = new ClockModule()
    clock.register(bus)
    const { events } = bus.withEventTrace(() =>
      bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 2 * TICKS_PER_YEAR })),
    )
    expect(events.map((event) => event.type)).toEqual(
      Array.from({ length: 2 * TICKS_PER_YEAR }, (_, index) => (index + 1) % TICKS_PER_YEAR === 0
        ? ["core.tick_started", "time.advanced", "time.season_advanced", "core.tick_completed"]
        : (index + 1) % TICKS_PER_SEASON === 0
          ? ["core.tick_started", "time.season_advanced", "core.tick_completed"]
          : ["core.tick_started", "core.tick_completed"]).flat(),
    )
  })
})
