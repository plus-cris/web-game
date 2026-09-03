import { describe, expect, it } from "vitest"
import { applyEvent } from "./applyEvent.ts"
import { createInitialState } from "./GameState.ts"
import { resolveEffect } from "./effects/EffectResolver.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import { createTestWorld } from "../testing/worldFixtures.ts"
import { createNeutralModifiers } from "../testing/modifierFixtures.ts"
import { RESOURCE_CONFIG } from "../data/resources.ts"

function stateAtYear(year: number) {
  return { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), time: { year } }
}

describe("applyEvent", () => {
  it("life_event.outcome_resolved 是纯事实，不修改状态且返回原引用", () => {
    const state = deepFreeze(createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }))
    const event = {
      type: "life_event.outcome_resolved",
      eventId: "杂役磨砺",
      outcomeId: "坚持磨炼",
    } as const

    expect(applyEvent(state, event)).toBe(state)
    expect(JSON.parse(JSON.stringify(event))).toEqual(event)
  })

  it("time.advanced 同时推进 year 与 age，不动其他字段", () => {
    const state = { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), time: { year: 10 }, player: { id: "player", age: 10, innate: createTestInnateProfile(), acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } }, cultivation: { stage: "凡人", phase: null, exp: 5 }, life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null } } }
    const next = applyEvent(state, { type: "time.advanced", from: 10, to: 11 })
    expect(next.time.year).toBe(11)
    expect(next.player.age).toBe(11)
    expect(next.player.cultivation.exp).toBe(5)
  })

  it("cultivation.gained 只累加 amount（结算事实落地，不二次乘倍率）且不修改传入的 state", () => {
    const state = { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 10, innate: createTestInnateProfile(), acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } }, cultivation: { stage: "凡人", phase: null, exp: 15 }, life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null } } }
    // 字段故意错开：若落地重算（10 × 20000 BPS = 20）会得到 35，正确行为是 15 + 7 = 22
    const next = applyEvent(state, { type: "cultivation.gained", characterId: "player", baseAmount: 10, multiplierBps: 20000, amount: 7 })
    expect(next.player.cultivation.exp).toBe(22)
    // 输入不被修改：stage / phase / 原对象保持原样
    expect(state.player.cultivation.exp).toBe(15)
    expect(next.player.cultivation).not.toBe(state.player.cultivation)
  })

  it("phase_advanced 只更新 stage/phase，exp 完整保留", () => {
    const state = { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 10, innate: createTestInnateProfile(), acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } }, cultivation: { stage: "炼气", phase: "初期", exp: 350 }, life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null } } }
    const next = applyEvent(state, {
      type: "cultivation.phase_advanced",
      characterId: "player",
      stage: "炼气",
      fromPhase: "初期",
      toPhase: "中期",
      exp: 350,
    })
    expect(next.player.cultivation).toEqual({ stage: "炼气", phase: "中期", exp: 350 })
  })

  it("stage_advanced 只更新 stage/phase，exp 完整保留", () => {
    const state = { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 10, innate: createTestInnateProfile(), acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } }, cultivation: { stage: "凡人", phase: null, exp: 120 }, life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null } } }
    const next = applyEvent(state, {
      type: "cultivation.stage_advanced",
      characterId: "player",
      fromStage: "凡人",
      toStage: "炼气",
      toPhase: "初期",
      exp: 120,
    })
    expect(next.player.cultivation).toEqual({ stage: "炼气", phase: "初期", exp: 120 })
  })

  it("breakthrough_attempted / breakthrough_failed 是纯事实记录，返回原引用", () => {
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    expect(
      applyEvent(state, {
        type: "cultivation.breakthrough_attempted",
        characterId: "player",
        fromStage: "凡人",
        fromPhase: null,
        toStage: "炼气",
        toPhase: "初期",
        kind: "stage",
        exp: 100,
        requiredExp: 100,
      }),
    ).toBe(state)
    expect(
      applyEvent(state, {
        type: "cultivation.breakthrough_failed",
        characterId: "player",
        fromStage: "凡人",
        fromPhase: null,
        toStage: "炼气",
        toPhase: "初期",
        exp: 100,
      }),
    ).toBe(state)
  })

  it("Test 1：life_event.triggered 记录历史 count / lastTriggeredAt 并随触发累加", () => {
    const before = stateAtYear(12)
    const first = applyEvent(before, { type: "life_event.triggered", eventId: "云游老道" })
    expect(first.eventHistory.occurrences["云游老道"]).toEqual({
      count: 1,
      lastTriggeredAt: 12,
    })

    const second = applyEvent(
      { ...first, time: { year: 15 } },
      { type: "life_event.triggered", eventId: "云游老道" },
    )
    expect(second.eventHistory.occurrences["云游老道"]).toEqual({
      count: 2,
      lastTriggeredAt: 15,
    })
  })

  it("Test 1b：历史更新不修改原 state（immutable）", () => {
    const before = stateAtYear(12)
    const next = applyEvent(before, { type: "life_event.triggered", eventId: "e" })
    expect(before.eventHistory.occurrences["e"]).toBeUndefined()
    expect(next.eventHistory.occurrences).not.toBe(before.eventHistory.occurrences)
  })

  it("character.died 落地 status=dead 与完整 DeathRecord（字段取自事件，不从 state 重算）", () => {
    const state = stateAtYear(26)
    const next = applyEvent(state, {
      type: "character.died",
      characterId: "player",
      cause: "寿尽",
      age: 26,
      atYear: 26,
    })
    expect(next.player.life.status).toBe("dead")
    expect(next.player.life.death).toEqual({ cause: "寿尽", age: 26, atYear: 26 })
    // 死亡不吞噬其他事实：时间 / 修为 / 历史保持
    expect(next.time.year).toBe(26)
    expect(next.player.cultivation.exp).toBe(0)
    expect(next.eventHistory).toBe(state.eventHistory)
  })

  it("character.died 不修改输入 state（immutable，life 为新对象）", () => {
    const state = deepFreeze(stateAtYear(26))
    expect(() =>
      applyEvent(state, {
        type: "character.died",
        characterId: "player",
        cause: "寿尽",
        age: 26,
        atYear: 26,
      }),
    ).not.toThrow()
    expect(state.player.life.status).toBe("alive")
    expect(state.player.life.death).toBeNull()
  })

  it("resource.changed 只按事件 after 写入，不重算规则（v0.9）", () => {
    const state = stateAtYear(10)
    // 事件声称 after=42——即使与 before+delta 不符也照写：事实优先
    const next = applyEvent(state, {
      type: "resource.changed",
      characterId: "player",
      resource: "灵石",
      before: 7,
      requestedDelta: 35,
      appliedDelta: 35,
      after: 42,
    })
    expect(next.player.acquired.resources["灵石"]).toBe(42)
    expect(state.player.acquired.resources["灵石"]).toBe(0)
    expect(next.player.acquired.resources).not.toBe(state.player.acquired.resources)
    // 其他资源不受影响
    expect(next.player.acquired.resources["气血"]).toBe(100)
  })

  it("resource.changed appliedDelta 0 仍产生新状态对象（值不变引用变）", () => {
    const state = stateAtYear(10)
    const next = applyEvent(state, {
      type: "resource.changed",
      characterId: "player",
      resource: "气血",
      before: 100,
      requestedDelta: -5,
      appliedDelta: 0,
      after: 100,
    })
    expect(next.player.acquired.resources["气血"]).toBe(100)
    expect(next).not.toBe(state)
    expect(next.player.acquired).not.toBe(state.player.acquired)
  })

  it("resource.changed 不修改传入的 state（冻结入参）", () => {
    const state = deepFreeze(stateAtYear(10))
    expect(() =>
      applyEvent(state, {
        type: "resource.changed",
        characterId: "player",
        resource: "声望",
        before: 0,
        requestedDelta: 20,
        appliedDelta: 20,
        after: 20,
      }),
    ).not.toThrow()
    expect(state.player.acquired.resources["声望"]).toBe(0)
  })

  it("command.rejected 仍是纯记录，返回原引用", () => {
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    expect(
      applyEvent(state, { type: "command.rejected", command: { type: "time.advance", amount: -1 }, reason: "x" }),
    ).toBe(state)
  })

  it("Test 8：flag.set 走 Effect → DomainEvent → applyEvent 链路落地为 true", () => {
    const state = stateAtYear(10)
    const [domainEvent] = resolveEffect(state, { type: "flag.set", key: "has_method" }, { resources: RESOURCE_CONFIG, modifiers: createNeutralModifiers() })
    expect(domainEvent).toEqual({ type: "flag.set", key: "has_method" })

    const next = applyEvent(state, domainEvent ?? { type: "flag.set", key: "has_method" })
    expect(next.flags["has_method"]).toBe(true)
    expect(state.flags["has_method"]).toBeUndefined() // 原状态未被修改
  })

  it("Test 9：flag.unset 落地为 false，flag.exists 随之翻转", () => {
    const state = { ...stateAtYear(10), flags: { has_method: true } }
    const [domainEvent] = resolveEffect(state, { type: "flag.unset", key: "has_method" }, { resources: RESOURCE_CONFIG, modifiers: createNeutralModifiers() })
    const next = applyEvent(state, domainEvent ?? { type: "flag.unset", key: "has_method" })

    expect(next.flags["has_method"]).toBe(false)
    // flag.exists → false；flag.not_exists → true
    expect(next.flags["has_method"] === true).toBe(false)
    expect(next.flags["has_method"] !== true).toBe(true)
  })

  it("immutable：不修改传入的 state（冻结入参，含 eventHistory / flags 路径）", () => {
    const state = deepFreeze(
      { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), time: { year: 10 }, player: { id: "player", age: 10, innate: createTestInnateProfile(), acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } }, cultivation: { stage: "凡人", phase: null, exp: 0 }, life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null } } },
    )
    expect(() => applyEvent(state, { type: "time.advanced", from: 10, to: 11 })).not.toThrow()
    expect(() => applyEvent(state, { type: "cultivation.gained", characterId: "player", baseAmount: 10, multiplierBps: 10000, amount: 10 })).not.toThrow()
    expect(() => applyEvent(state, { type: "life_event.triggered", eventId: "e" })).not.toThrow()
    expect(() => applyEvent(state, { type: "flag.set", key: "k" })).not.toThrow()
    expect(() => applyEvent(state, { type: "flag.unset", key: "k" })).not.toThrow()
    expect(() => applyEvent(state, { type: "cultivation.phase_advanced", characterId: "player", stage: "炼气", fromPhase: "初期", toPhase: "中期", exp: 0 })).not.toThrow()
    expect(() => applyEvent(state, { type: "cultivation.stage_advanced", characterId: "player", fromStage: "凡人", toStage: "炼气", toPhase: "初期", exp: 0 })).not.toThrow()
    expect(state.eventHistory.occurrences["e"]).toBeUndefined()
    expect(state.flags["k"]).toBeUndefined()
  })
})
