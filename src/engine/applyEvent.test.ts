import { describe, expect, it } from "vitest"
import { applyEvent } from "./applyEvent.ts"
import { createInitialState } from "./GameState.ts"
import { resolveEffect } from "./effects/EffectResolver.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"

function stateAtYear(year: number) {
  return { ...createInitialState(1), time: { year } }
}

describe("applyEvent", () => {
  it("time.advanced 同时推进 year 与 age，不动其他字段", () => {
    const state = { ...createInitialState(1), time: { year: 10 }, player: { id: "player", age: 10, cultivation: { stage: "fanren", phase: null, exp: 5 } } }
    const next = applyEvent(state, { type: "time.advanced", from: 10, to: 11 })
    expect(next.time.year).toBe(11)
    expect(next.player.age).toBe(11)
    expect(next.player.cultivation.exp).toBe(5)
  })

  it("cultivation.gained 累加修为 exp 且不修改传入的 state", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: { stage: "fanren", phase: null, exp: 15 } } }
    const next = applyEvent(state, { type: "cultivation.gained", characterId: "player", amount: 10 })
    expect(next.player.cultivation.exp).toBe(25)
    // 输入不被修改：stage / phase / 原对象保持原样
    expect(state.player.cultivation.exp).toBe(15)
    expect(next.player.cultivation).not.toBe(state.player.cultivation)
  })

  it("phase_advanced 只更新 stage/phase，exp 完整保留", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: { stage: "lianqi", phase: "chuqi", exp: 350 } } }
    const next = applyEvent(state, {
      type: "cultivation.phase_advanced",
      characterId: "player",
      stage: "lianqi",
      fromPhase: "chuqi",
      toPhase: "zhongqi",
      exp: 350,
    })
    expect(next.player.cultivation).toEqual({ stage: "lianqi", phase: "zhongqi", exp: 350 })
  })

  it("stage_advanced 只更新 stage/phase，exp 完整保留", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: { stage: "fanren", phase: null, exp: 120 } } }
    const next = applyEvent(state, {
      type: "cultivation.stage_advanced",
      characterId: "player",
      fromStage: "fanren",
      toStage: "lianqi",
      toPhase: "chuqi",
      exp: 120,
    })
    expect(next.player.cultivation).toEqual({ stage: "lianqi", phase: "chuqi", exp: 120 })
  })

  it("breakthrough_attempted / breakthrough_failed 是纯事实记录，返回原引用", () => {
    const state = createInitialState(1)
    expect(
      applyEvent(state, {
        type: "cultivation.breakthrough_attempted",
        characterId: "player",
        fromStage: "fanren",
        fromPhase: null,
        toStage: "lianqi",
        toPhase: "chuqi",
        kind: "stage",
        exp: 100,
        requiredExp: 100,
      }),
    ).toBe(state)
    expect(
      applyEvent(state, {
        type: "cultivation.breakthrough_failed",
        characterId: "player",
        fromStage: "fanren",
        fromPhase: null,
        toStage: "lianqi",
        toPhase: "chuqi",
        exp: 100,
      }),
    ).toBe(state)
  })

  it("Test 1：life_event.triggered 记录历史 count / lastTriggeredAt 并随触发累加", () => {
    const before = stateAtYear(12)
    const first = applyEvent(before, { type: "life_event.triggered", eventId: "meet_old_taoist" })
    expect(first.eventHistory.occurrences["meet_old_taoist"]).toEqual({
      count: 1,
      lastTriggeredAt: 12,
    })

    const second = applyEvent(
      { ...first, time: { year: 15 } },
      { type: "life_event.triggered", eventId: "meet_old_taoist" },
    )
    expect(second.eventHistory.occurrences["meet_old_taoist"]).toEqual({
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

  it("command.rejected 仍是纯记录，返回原引用", () => {
    const state = createInitialState(1)
    expect(
      applyEvent(state, { type: "command.rejected", command: { type: "time.advance", amount: -1 }, reason: "x" }),
    ).toBe(state)
  })

  it("Test 8：flag.set 走 Effect → DomainEvent → applyEvent 链路落地为 true", () => {
    const state = stateAtYear(10)
    const [domainEvent] = resolveEffect(state, { type: "flag.set", key: "has_method" })
    expect(domainEvent).toEqual({ type: "flag.set", key: "has_method" })

    const next = applyEvent(state, domainEvent ?? { type: "flag.set", key: "has_method" })
    expect(next.flags["has_method"]).toBe(true)
    expect(state.flags["has_method"]).toBeUndefined() // 原状态未被修改
  })

  it("Test 9：flag.unset 落地为 false，flag.exists 随之翻转", () => {
    const state = { ...stateAtYear(10), flags: { has_method: true } }
    const [domainEvent] = resolveEffect(state, { type: "flag.unset", key: "has_method" })
    const next = applyEvent(state, domainEvent ?? { type: "flag.unset", key: "has_method" })

    expect(next.flags["has_method"]).toBe(false)
    // flag.exists → false；flag.not_exists → true
    expect(next.flags["has_method"] === true).toBe(false)
    expect(next.flags["has_method"] !== true).toBe(true)
  })

  it("immutable：不修改传入的 state（冻结入参，含 eventHistory / flags 路径）", () => {
    const state = deepFreeze(
      { ...createInitialState(1), time: { year: 10 }, player: { id: "player", age: 10, cultivation: { stage: "fanren", phase: null, exp: 0 } } },
    )
    expect(() => applyEvent(state, { type: "time.advanced", from: 10, to: 11 })).not.toThrow()
    expect(() => applyEvent(state, { type: "cultivation.gained", characterId: "player", amount: 10 })).not.toThrow()
    expect(() => applyEvent(state, { type: "life_event.triggered", eventId: "e" })).not.toThrow()
    expect(() => applyEvent(state, { type: "flag.set", key: "k" })).not.toThrow()
    expect(() => applyEvent(state, { type: "flag.unset", key: "k" })).not.toThrow()
    expect(() => applyEvent(state, { type: "cultivation.phase_advanced", characterId: "player", stage: "lianqi", fromPhase: "chuqi", toPhase: "zhongqi", exp: 0 })).not.toThrow()
    expect(() => applyEvent(state, { type: "cultivation.stage_advanced", characterId: "player", fromStage: "fanren", toStage: "lianqi", toPhase: "chuqi", exp: 0 })).not.toThrow()
    expect(state.eventHistory.occurrences["e"]).toBeUndefined()
    expect(state.flags["k"]).toBeUndefined()
  })
})
