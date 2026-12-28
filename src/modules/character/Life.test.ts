import { describe, expect, it } from "vitest"
import { CoreBus, emitEvent, issueCommand, runQuery, timeAdvanced } from "../../core/index.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import {
  CharacterModule, characterInitialize, characterDie, characterDied,
  characterLifeQuery, characterEndgameBlockerQuery, createCharacterState,
} from "./index.ts"

function setup() {
  const bus = new CoreBus()
  const character = new CharacterModule()
  character.register(bus)
  return { bus, character }
}
function initialize(bus: CoreBus, naturalLifespan = 80) {
  bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan }))
}

describe("Character 生命状态 Owner（迁入原 Life 回归）", () => {
  it("一次初始化保存角色及生命状态，重复初始化和非法寿元拒绝", () => {
    const { bus, character } = setup()
    initialize(bus)
    expect(character.getState()?.life).toEqual({ status: "alive", naturalLifespan: 80, lifespanLimit: 80, death: null })
    expect(() => initialize(bus)).toThrow(RangeError)
    const fresh = setup()
    for (const bad of [0, -3, 2.5, Number.NaN]) {
      expect(() => initialize(fresh.bus, bad)).toThrow(RangeError)
      expect(fresh.character.getState()).toBeNull()
    }
  })

  it("死亡使用 Owner 当前年龄和身份，事件交付前状态已落地，事实键序不变", () => {
    const { bus, character } = setup()
    initialize(bus)
    bus.publishEvent(emitEvent(timeAdvanced, { from: 0, to: 76 }))
    const before = character.getState()
    bus.subscribe(characterDied, () => expect(character.getState()?.life.status).toBe("dead"))
    const { events } = bus.withEventTrace(() => bus.dispatchCommand(issueCommand(characterDie, { cause: "寿尽", atYear: 76 })))
    expect(events.map((event) => event.type)).toEqual(["character.died"])
    expect(JSON.stringify(events[0]?.payload)).toBe('{"characterId":"player","cause":"寿尽","age":76,"atYear":76}')
    expect(character.getState()?.life.death).toEqual({ cause: "寿尽", age: 76, atYear: 76 })
    expect(character.getState()?.innate).toBe(before?.innate)
    expect(character.getState()?.age).toBe(before?.age)
    expect(() => bus.dispatchCommand(issueCommand(characterDie, { cause: "寿尽", atYear: 77 }))).toThrow(RangeError)
  })

  it("死亡落地与生产存档适配一致", () => {
    const { bus, character } = setup()
    initialize(bus)
    bus.publishEvent(emitEvent(timeAdvanced, { from: 0, to: 64 }))
    bus.dispatchCommand(issueCommand(characterDie, { cause: "寿尽", atYear: 64 }))
    expect(character.getState()?.life).toEqual({ status: "dead", naturalLifespan: 80, lifespanLimit: 80, death: { cause: "寿尽", age: 64, atYear: 64 } })
  })

  it("未初始化时生命查询、终局查询和死亡命令显式失败", () => {
    const { bus } = setup()
    expect(() => bus.executeQuery(runQuery(characterLifeQuery, undefined))).toThrow(RangeError)
    expect(() => bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined))).toThrow(RangeError)
    expect(() => bus.dispatchCommand(issueCommand(characterDie, { cause: "寿尽", atYear: 1 }))).toThrow(RangeError)
  })

  it("恢复死亡角色，隔离输入及查询嵌套引用，终局描述保持一致", () => {
    const { bus, character } = setup()
    const death = { cause: "寿尽" as const, age: 76, atYear: 76 }
    const life = { status: "dead" as const, naturalLifespan: 80, lifespanLimit: 80, death }
    character.restore({ ...createCharacterState(createTestInnateProfile(), 80), age: 76, life })
    death.age = 999
    life.lifespanLimit = 999
    expect(character.getState()?.life.death?.age).toBe(76)
    const result = bus.executeQuery(runQuery(characterLifeQuery, undefined))
    expect(result.lifespanLimit).toBe(80)
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.death)).toBe(true)
    expect(Reflect.set(result, "status", "alive")).toBe(false)
    expect(result.status).toBe("dead")
    expect(bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined))).toEqual({
      code: "GAME_ALREADY_ENDED", reason: "角色已于第 76 年死亡（寿尽），本局已结束",
    })
  })

  it("非法恢复和非法死亡年份不改变已保存角色", () => {
    const { bus, character } = setup()
    initialize(bus)
    const state = character.getState()!
    expect(() => character.restore({ ...state, life: { ...state.life, status: "dead" } })).toThrow(RangeError)
    expect(() => character.restore({ ...state, life: { ...state.life, lifespanLimit: 0 } })).toThrow(RangeError)
    expect(() => bus.dispatchCommand(issueCommand(characterDie, { cause: "寿尽", atYear: -1 }))).toThrow(RangeError)
    expect(character.getState()).toBe(state)
  })

  it("年龄达到寿元后 Character 仍等待 LifeEvents 判定，不自行死亡", () => {
    const { bus, character } = setup()
    initialize(bus, 3)
    bus.publishEvent(emitEvent(timeAdvanced, { from: 0, to: 3 }))
    expect(character.getState()?.life.status).toBe("alive")
    expect(bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined))).toBeNull()
  })

  it("初始化支持指定非零 initialAge，随时间递增且拒绝非法值", () => {
    const { bus, character } = setup()
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan: 80, initialAge: 12 }))
    expect(character.getState()?.age).toBe(12)
    bus.publishEvent(emitEvent(timeAdvanced, { from: 0, to: 3 }))
    expect(character.getState()?.age).toBe(15)
    const fresh = setup()
    for (const badAge of [-1, 1.5, Number.NaN]) {
      expect(() => fresh.bus.dispatchCommand(issueCommand(characterInitialize, {
        innate: createTestInnateProfile(), naturalLifespan: 80, initialAge: badAge,
      }))).toThrow(RangeError)
      expect(fresh.character.getState()).toBeNull()
    }
  })
})
