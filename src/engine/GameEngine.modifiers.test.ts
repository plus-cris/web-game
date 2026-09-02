import { describe, expect, it } from "vitest"
import { GameEngine } from "./GameEngine.ts"
import type { CultivationRuntimeOptions } from "./GameEngine.ts"
import { createInitialState } from "./GameState.ts"
import { settleCultivationGain } from "./cultivation/settleCultivationGain.ts"
import type { DomainEvent } from "./DomainEvent.ts"
import { LIFE_EVENT_POOLS } from "../data/life-events.ts"
import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"
import { CULTIVATION_CONFIG } from "../data/cultivation.ts"
import { deriveGlobalModifiers } from "../systems/cultivation/globalModifiers.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import { createNeutralModifiers } from "../testing/modifierFixtures.ts"
import { createTestWorld } from "../testing/worldFixtures.ts"

function initialState(seed: number) {
  return createInitialState({
    world: createTestWorld(),
    naturalLifespan: 80,
    seed,
    innate: createTestInnateProfile(),
  })
}

/** 注入指定倍率的引擎选项（小上下文单事件池走不到生产内容，直接用生产池） */
function runtimeWithMultiplier(multiplierBps: number): CultivationRuntimeOptions {
  return {
    config: CULTIVATION_CONFIG,
    modifiers: { cultivationGain: { techniqueElement: "土", multiplierBps, speedCapBps: multiplierBps } },
  }
}

describe("GameEngine 修为获取倍率（v0.14）", () => {
  it("默认派生生效：cultivation.gained 的 multiplierBps = deriveGlobalModifiers(state)", () => {
    const engine = new GameEngine(initialState(11), LIFE_EVENT_POOLS)
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 40 })

    const gained = events.filter(
      (event): event is Extract<DomainEvent, { type: "cultivation.gained" }> =>
        event.type === "cultivation.gained",
    )
    expect(gained.length).toBeGreaterThan(0)
    // v0.14 派生源（命格 / 世界）终身不变：每个事件的倍率都与派生结果一致
    const derived = deriveGlobalModifiers(initialState(11))
    for (const event of gained) {
      expect(event.multiplierBps).toBe(derived.cultivationGain.multiplierBps)
      expect(event.amount).toBe(
        settleCultivationGain({
          baseAmount: event.baseAmount,
          multiplierBps: derived.cultivationGain.multiplierBps,
        }).amount,
      )
    }
    // 终值 = 事件流 amount 之和（落地只累加结算结果）
    const total = gained.reduce((sum, event) => sum + event.amount, 0)
    expect(state.player.cultivation.exp).toBe(total)
  })

  it("注入倍率 11320：基础 20 的修为事件结算为 23（引擎端到端）", () => {
    const pools: readonly LifeEventPoolDefinition[] = [
      {
        id: "传法",
        order: 10,
        conditions: [],
        selection: { draws: 1, triggerChance: 1, replacement: false },
        events: [
          { id: "老道传法", conditions: [], weight: 1, effects: [{ type: "cultivation.add", amount: 20 }] },
        ],
      },
    ]
    const engine = new GameEngine(initialState(3), pools, runtimeWithMultiplier(11320))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 1 })

    expect(events).toContainEqual({
      type: "cultivation.gained",
      characterId: "player",
      baseAmount: 20,
      multiplierBps: 11320,
      amount: 23,
    })
    expect(state.player.cultivation.exp).toBe(23)
  })

  it("所有 cultivation.add 来源均经统一结算入口：生产池 60 年全量事件自洽", () => {
    const engine = new GameEngine(initialState(77), LIFE_EVENT_POOLS, runtimeWithMultiplier(17800))
    const { events } = engine.dispatch({ type: "time.advance", amount: 60 })

    const gained = events.filter(
      (event): event is Extract<DomainEvent, { type: "cultivation.gained" }> =>
        event.type === "cultivation.gained",
    )
    expect(gained.length).toBeGreaterThan(0)
    // 覆盖多个来源（打坐 / 奇遇 / 购药 / 指点…）：每条事件都记录同一注入倍率，
    // 且 amount 恰好等于统一结算公式的输出
    const sources = new Set(
      events
        .filter((event): event is Extract<DomainEvent, { type: "life_event.triggered" }> =>
          event.type === "life_event.triggered",
        )
        .map((event) => event.eventId),
    )
    expect(sources.size).toBeGreaterThanOrEqual(3)
    for (const event of gained) {
      expect(event.multiplierBps).toBe(17800)
      expect(event.amount).toBe(
        settleCultivationGain({ baseAmount: event.baseAmount, multiplierBps: 17800 }).amount,
      )
    }
  })

  it("中性注入（×1）：基础修为原样通过，与倍率机制解耦的既有行为基准", () => {
    const pools: readonly LifeEventPoolDefinition[] = [
      {
        id: "传法",
        order: 10,
        conditions: [],
        selection: { draws: 1, triggerChance: 1, replacement: false },
        events: [
          { id: "潜心修炼", conditions: [], weight: 1, effects: [{ type: "cultivation.add", amount: 14 }] },
        ],
      },
    ]
    const engine = new GameEngine(
      initialState(3),
      pools,
      {
        config: CULTIVATION_CONFIG,
        modifiers: { cultivationGain: createNeutralModifiers().cultivationGain },
      },
    )
    const { state } = engine.dispatch({ type: "time.advance", amount: 2 })

    expect(state.player.cultivation.exp).toBe(28)
  })

  it("GameState 不持久化派生倍率：终态序列化不含 multiplier / speedCap 字段", () => {
    const engine = new GameEngine(initialState(5), LIFE_EVENT_POOLS)
    const { state } = engine.dispatch({ type: "time.advance", amount: 30 })

    const serialized = JSON.stringify(state)
    expect(serialized).not.toContain("multiplierBps")
    expect(serialized).not.toContain("speedCapBps")
    expect(serialized).not.toContain("cultivationGain")
  })

  it("同 seed + 同命令序列 ⇒ 修为倍率参与后仍完全确定", () => {
    const run = () =>
      new GameEngine(initialState(20260902), LIFE_EVENT_POOLS).dispatch({
        type: "time.advance",
        amount: 40,
      })
    const a = run()
    const b = run()

    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events))
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state))
    expect(a.state.player.cultivation.exp).toBe(b.state.player.cultivation.exp)
  })
})
