import { TICKS_PER_YEAR, TICKS_PER_SEASON } from "../core/index.ts"
import { describe, expect, it } from "vitest"
import { RuntimeGame } from "./RuntimeGame.ts"
import type { CultivationRuntimeOptions } from "./RuntimeGame.ts"
import { settleCultivationGain } from "../modules/cultivation/index.ts"
import type { DomainEvent } from "./GameEvent.ts"
import { LIFE_EVENT_POOLS } from "../data/module/life-events/index.ts"
import type { LifeEventPoolDefinition } from "../modules/life-events/index.ts"
import { CULTIVATION_CONFIG } from "../data/module/cultivation/index.ts"
import { deriveGlobalModifiers } from "../modules/cultivation/index.ts"
import { createTestGameState } from "../testing/gameStateFixtures.ts"
import { createNeutralModifiers, createFlatMultiplierModifiers } from "../testing/modifierFixtures.ts"
import { testEvent, testPool } from "../testing/lifeEventFixtures.ts"

/** 塞入主修功法的 state 派生基准（v0.15：有功法才走亲和/世界/加成通道） */
function stateWithTechnique(activeTechniqueId: string) {
  return createTestGameState({
    seed: 11,
    player: {
      techniques: { knownTechniqueIds: [activeTechniqueId], activeTechniqueId },
    },
  })
}

/** 注入指定倍率的引擎选项（小上下文单事件池走不到生产内容，直接用生产池） */
function runtimeWithMultiplier(multiplierBps: number): CultivationRuntimeOptions {
  return { config: CULTIVATION_CONFIG, modifiers: createFlatMultiplierModifiers(multiplierBps) }
}

describe("RuntimeGame 修为获取倍率（v0.14）", () => {
  it("默认派生生效：无功法段中性 10000，学功法后段按功法派生（土命格 13830）", () => {
    const engine = new RuntimeGame(createTestGameState({ seed: 11 }), LIFE_EVENT_POOLS)
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 40 * TICKS_PER_YEAR })

    const learnedAt = events.findIndex((event) => event.type === "technique.learned")
    expect(learnedAt).toBeGreaterThan(-1)
    // 测试命格主灵根土 + 中性世界 ⇒ 云游老道传授 厚土培元功 并自动主修
    const learned = events[learnedAt]
    expect(learned).toMatchObject({
      techniqueId: "厚土培元功",
      becameActive: true,
    })

    const gained = events.filter(
      (event): event is Extract<DomainEvent, { type: "cultivation.gained" }> =>
        event.type === "cultivation.gained",
    )
    expect(gained.length).toBeGreaterThan(0)
    let seenLearned = false
    for (const [index, event] of events.entries()) {
      if (index === learnedAt) {
        seenLearned = true
      }
      if (event.type !== "cultivation.gained") {
        continue
      }
      // 学功法前严格 10000（无功法中性，不读主灵根）；学功法后 = 派生口径
      const expected = seenLearned
        ? deriveGlobalModifiers(stateWithTechnique("厚土培元功")).cultivationGain.multiplierBps
        : 10000
      expect(event.multiplierBps).toBe(expected)
      expect(event.amount).toBe(
        settleCultivationGain({
          baseAmount: event.baseAmount,
          multiplierBps: event.multiplierBps,
        }).amount,
      )
    }
    // 终值 = 事件流 amount 之和（落地只累加结算结果）
    const total = gained.reduce((sum, event) => sum + event.amount, 0)
    expect(state.player.cultivation.exp).toBe(total)
  })

  it("注入倍率 11320：基础 20 的修为事件结算为 23（引擎端到端）", () => {
    const pools: readonly LifeEventPoolDefinition[] = [
      testPool("传法", 10, [
        testEvent("老道传法", { effects: [{ type: "cultivation.add", amount: 20 }] }),
      ]),
    ]
    const engine = new RuntimeGame(createTestGameState({ seed: 3 }), pools, runtimeWithMultiplier(11320))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON })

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
    const engine = new RuntimeGame(createTestGameState({ seed: 77 }), LIFE_EVENT_POOLS, runtimeWithMultiplier(17800))
    const { events } = engine.dispatch({ type: "time.advance", amount: 60 * TICKS_PER_YEAR })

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
      testPool("传法", 10, [
        testEvent("潜心修炼", { effects: [{ type: "cultivation.add", amount: 14 }] }),
      ]),
    ]
    const engine = new RuntimeGame(
      createTestGameState({ seed: 3 }),
      pools,
      {
        config: CULTIVATION_CONFIG,
        modifiers: { cultivationGain: createNeutralModifiers().cultivationGain },
      },
    )
    const { state } = engine.dispatch({ type: "time.advance", amount: 2 * TICKS_PER_SEASON })

    expect(state.player.cultivation.exp).toBe(28)
  })

  it("GameState 不持久化派生倍率：终态序列化不含 multiplier / speedCap 字段", () => {
    const engine = new RuntimeGame(createTestGameState({ seed: 5 }), LIFE_EVENT_POOLS)
    const { state } = engine.dispatch({ type: "time.advance", amount: 30 * TICKS_PER_YEAR })

    const serialized = JSON.stringify(state)
    expect(serialized).not.toContain("multiplierBps")
    expect(serialized).not.toContain("speedCapBps")
    expect(serialized).not.toContain("cultivationGain")
  })

  it("同 seed + 同命令序列 ⇒ 修为倍率参与后仍完全确定", () => {
    const run = () =>
      new RuntimeGame(createTestGameState({ seed: 20260902 }), LIFE_EVENT_POOLS).dispatch({
        type: "time.advance",
        amount: 40 * TICKS_PER_YEAR,
      })
    const a = run()
    const b = run()

    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events))
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state))
    expect(a.state.player.cultivation.exp).toBe(b.state.player.cultivation.exp)
  })
})
