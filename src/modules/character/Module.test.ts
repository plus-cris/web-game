import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/bus/CoreBus.ts"
import { runQuery } from "../../core/contracts/query.ts"
import { ClockModule, advanceTicksCommand, timeAdvanced } from "../../core/clock/index.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { emitEvent } from "../../core/contracts/event.ts"
import { applyEvent } from "../../testing/legacy/applyEvent.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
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
  bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile() }))
  return { bus, character }
}

describe("CharacterModule", () => {
  it("initialize 开局一次写入 id/innate/age=0；重复初始化显式抛错", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile() }))
    expect(character.getState()?.id).toBe("player")
    expect(character.getState()?.age).toBe(0)
    expect(() =>
      bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile() })),
    ).toThrow(RangeError)
  })

  it("未初始化时查询显式失败（不返回伪数据）", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    expect(() => bus.executeQuery(runQuery(characterAgeQuery, undefined))).toThrow(RangeError)
  })

  it("订阅 time.advanced 落地 age，增量与旧 applyEvent 一致（行为兼容锚点）", () => {
    const { bus, character } = 建装配()
    const legacy = createTestGameState()
    bus.publishEvent(emitEvent(timeAdvanced, { from: 0, to: 1 }))
    const legacyNext = applyEvent(legacy, { type: "time.advanced", from: 0, to: 1 })
    expect(character.getState()?.age).toBe(legacyNext.player.age)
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
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile() }))
    const clock = new ClockModule()
    clock.register(bus)
    const outcome = bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 12 }))
    expect(outcome.executedTicks).toBe(12)
    expect(character.getState()?.age).toBe(12)
    expect(clock.getState().year).toBe(12)
  })

  it("订阅顺序：Character 先注册时，后注册的订阅者读到当年最新 age", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile() }))
    let observed = -1
    bus.subscribe(timeAdvanced, () => {
      observed = bus.executeQuery(runQuery(characterAgeQuery, undefined)).age
    })
    const clock = new ClockModule()
    clock.register(bus)
    bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 1 }))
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
    character.restore({ id: "player", age: 33, innate })
    expect(character.getState()).toEqual({ id: "player", age: 33, innate })
  })

  it("Character 自身零事件发布（纯订阅者，事件流不被污染）", () => {
    const bus = new CoreBus()
    const character = new CharacterModule()
    character.register(bus)
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile() }))
    const clock = new ClockModule()
    clock.register(bus)
    const { events } = bus.withEventTrace(() =>
      bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 2 })),
    )
    expect(events.map((event) => event.type)).toEqual([
      "core.tick_started",
      "time.advanced",
      "core.tick_completed",
      "core.tick_started",
      "time.advanced",
      "core.tick_completed",
    ])
  })
})
