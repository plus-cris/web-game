import { TICKS_PER_YEAR, TICKS_PER_SEASON } from "../core/index.ts"
import { describe, expect, it } from "vitest"
import { RuntimeGame } from "./RuntimeGame.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"
import { LIFE_EVENT_POOLS } from "../data/module/life-events/index.ts"
import { CULTIVATION_CONFIG } from "../data/module/cultivation/index.ts"
import { createTestGameState } from "../testing/gameStateFixtures.ts"
import { triggeredIds } from "../testing/lifeEventFixtures.ts"
import { createNeutralModifiers } from "../testing/modifierFixtures.ts"
import type { DomainEvent } from "./GameEvent.ts"
import type { Effect } from "../modules/life-events/index.ts"
import type { LifeEventPoolDefinition } from "../modules/life-events/index.ts"

function initialStateAtAge10(
  seed: number,
  flags: Record<string, boolean> = {},
  hasTechnique = false,
) {
  return createTestGameState({
    seed,
    year: 10,
    player: {
      // hasTechnique：预置厚土培元功为主修（v0.15 起功法状态是解锁真相源，flag 不再复用）
      techniques: hasTechnique
        ? { knownTechniqueIds: ["厚土培元功"], activeTechniqueId: "厚土培元功" }
        : undefined,
    },
    flags,
  })
}

/** 按 time.season_advanced 切分成每季的事件段 */
function splitByTick(events: readonly DomainEvent[]): DomainEvent[][] {
  const ticks: DomainEvent[][] = []
  for (const event of events) {
    if (event.type === "time.season_advanced") {
      ticks.push([])
    } else {
      ticks[ticks.length - 1]?.push(event)
    }
  }
  return ticks
}

function effectsOf(eventId: string, outcomeId?: string): readonly Effect[] {
  // 显式循环而非 flatMap：内容表事件形状异构（可选字段不同）时 flatMap 推断会退化
  for (const pool of LIFE_EVENT_POOLS) {
    for (const definition of pool.events) {
      if (definition.id === eventId) {
        if (outcomeId === undefined) return definition.effects ?? []
        return "outcomes" in definition ? definition.outcomes?.find(outcome => outcome.id === outcomeId)?.effects ?? [] : []
      }
    }
  }
  return []
}

const ALL_CONTENT_EVENT_IDS = LIFE_EVENT_POOLS.flatMap((pool) =>
  pool.events.map((definition) => definition.id),
)

const POOL_ORDER_OF_EVENT = new Map(
  LIFE_EVENT_POOLS.flatMap((pool) =>
    pool.events.map((definition) => [definition.id, pool.order] as const),
  ),
)

describe("RuntimeGame.dispatch(time.advance)", () => {
  it("推进一年 ⇒ year +1、age +1，事件流含逐月通知与年末通知", () => {
    const engine = new RuntimeGame(initialStateAtAge10(1))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 1 * TICKS_PER_YEAR })

    expect(state.time.year).toBe(11)
    expect(state.player.age).toBe(11)
    expect(events[0]).toEqual({ type: "time.season_advanced", from: 40, to: 41 })
    expect(events.filter(event => event.type === "time.advanced")).toEqual([{ type: "time.advanced", from: 10, to: 11 }])
  })

  it("同一 tick 内多个 Pool 各自触发事件（默认内容 daily 每年必触发）", () => {
    const engine = new RuntimeGame(initialStateAtAge10(1))
    const { events } = engine.dispatch({ type: "time.advance", amount: 3 * TICKS_PER_YEAR })

    // v0.3 内容：cultivation 池在事件链完成前为空，daily 池无条件事件 ⇒ 每 tick 至少 1 个
    for (const tick of splitByTick(events)) {
      const ids = triggeredIds(tick)
      expect(ids.length).toBeGreaterThanOrEqual(1)
      for (const id of ids) {
        expect(ALL_CONTENT_EVENT_IDS).toContain(id)
      }
    }
  })

  it("事件顺序保持真实发生顺序：tick 内按 Pool order 排列，triggered 紧跟其 effects", () => {
    const engine = new RuntimeGame(initialStateAtAge10(1))
    const { events } = engine.dispatch({ type: "time.advance", amount: 3 * TICKS_PER_YEAR })

    for (const tick of splitByTick(events)) {
      let lastPoolOrder = Number.NEGATIVE_INFINITY
      let pendingAmounts: number[] = []

      for (const event of tick) {
        if (event.type === "life_event.triggered") {
          const order = POOL_ORDER_OF_EVENT.get(event.eventId)
          expect(order).toBeDefined()
          if (order !== undefined) {
            expect(order).toBeGreaterThanOrEqual(lastPoolOrder)
            lastPoolOrder = order
          }
          pendingAmounts = effectsOf(event.eventId)
            .filter(
              (effect): effect is Extract<Effect, { type: "cultivation.add" }> =>
                effect.type === "cultivation.add",
            )
            .map((effect) => effect.amount)
        } else if (event.type === "life_event.outcome_resolved") {
          pendingAmounts = effectsOf(event.eventId, event.outcomeId)
            .filter((effect): effect is Extract<Effect, { type: "cultivation.add" }> => effect.type === "cultivation.add")
            .map(effect => effect.amount)
        } else if (event.type === "cultivation.gained") {
          // v0.14：数据表声明的是基础值，事件另携带结算后的 amount
          expect(pendingAmounts.shift()).toBe(event.baseAmount)
        }
      }
      expect(pendingAmounts).toHaveLength(0)
    }
  })

  it("事件链端到端：同 tick 内 meet → teaches → basic 三连，后续 tick 链头永久退场", () => {
    const pools: readonly LifeEventPoolDefinition[] = [
      {
        id: "fate",
        order: 10,
        conditions: [],
        selection: { draws: 1 },
        events: [
          {
            id: "云游老道",
            conditions: [{ type: "age.at_least", value: 10 }],
            maxOccurrences: 1,
            weight: 100,
            effects: [{ type: "flag.set", key: "遇见云游老道" }],
          },
        ],
      },
      {
        id: "inheritance",
        order: 20,
        conditions: [],
        selection: { draws: 1 },
        events: [
          {
            id: "老道传法",
            conditions: [
              { type: "event.occurred", eventId: "云游老道" },
              { type: "flag.not_exists", key: "掌握基础修炼法" },
            ],
            maxOccurrences: 1,
            weight: 100,
            effects: [
              { type: "flag.set", key: "掌握基础修炼法" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
        ],
      },
      {
        id: "practice",
        order: 30,
        conditions: [],
        selection: { draws: 1 },
        events: [
          {
            id: "潜心修炼",
            conditions: [{ type: "flag.exists", key: "掌握基础修炼法" }],
            weight: 100,
            effects: [{ type: "cultivation.add", amount: 10 }],
          },
        ],
      },
    ]
    // v0.14：注入中性 ×1 修正——本用例聚焦事件链机制，修为数值不被倍率放大
    const engine = new RuntimeGame(initialStateAtAge10(5), pools, {
      config: CULTIVATION_CONFIG,
      modifiers: { cultivationGain: createNeutralModifiers().cultivationGain },
    })
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 2 * TICKS_PER_SEASON })

    // tick 1：三个 Pool 依次结算，History / flag 在同一 tick 内向后传递
    // tick 2：链头两个事件 maxed，只剩常规修炼
    expect(triggeredIds(events)).toEqual([
      "云游老道",
      "老道传法",
      "潜心修炼",
      "潜心修炼",
    ])
    expect(state.flags).toEqual({ 遇见云游老道: true, 掌握基础修炼法: true })
    expect(state.eventHistory.occurrences["云游老道"]).toEqual({ count: 1, lastTriggeredSeason: 41 })
    expect(state.eventHistory.occurrences["老道传法"]).toEqual({ count: 1, lastTriggeredSeason: 41 })
    expect(state.eventHistory.occurrences["潜心修炼"]).toEqual({ count: 2, lastTriggeredSeason: 42 })
    expect(state.player.cultivation.exp).toBe(40)
  })

  it("amount 非正整数 ⇒ CommandRejected 且状态不变", () => {
    for (const amount of [0, -1, 1.5, Number.NaN]) {
      const engine = new RuntimeGame(initialStateAtAge10(1))
      const { state, events } = engine.dispatch({ type: "time.advance", amount })
      expect(events).toHaveLength(1)
      expect(events[0]?.type).toBe("command.rejected")
      expect(state.time.year).toBe(10)
      expect(state.player.age).toBe(10)
      expect(engine.currentState).toBe(state)
    }
  })

  it("推进三年 ⇒ 12 个完整季度周期，修为经 applyEvent 生效", () => {
    // 预置主修功法：cultivation 池必触发（潜心修炼候选），与 daily 池合计每 tick ≥2
    const engine = new RuntimeGame(initialStateAtAge10(1, {}, true))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 3 * TICKS_PER_YEAR })

    expect(state.time.year).toBe(13)
    expect(state.player.age).toBe(13)

    const ticks = splitByTick(events)
    expect(ticks).toHaveLength(12)
    for (const tick of ticks) {
      expect(triggeredIds(tick).length).toBeGreaterThanOrEqual(2)
    }

    const cultivation = events
      .filter(
        (event): event is Extract<DomainEvent, { type: "cultivation.gained" }> =>
          event.type === "cultivation.gained",
      )
      .reduce((sum, event) => sum + event.amount, 0)
    expect(state.player.cultivation.exp).toBe(cultivation)
  })

  it("连续 dispatch 时 RNG 状态在 GameState 中延续（第二次结果 ≠ 第一次复现）", () => {
    // 同一个引擎连推两年 vs 两个引擎各推一年：随机序列不同，
    // 证明 rng state 随 GameState 走、不依赖引擎实例
    const sequential = new RuntimeGame(initialStateAtAge10(1))
    const first = sequential.dispatch({ type: "time.advance", amount: 1 * TICKS_PER_YEAR })
    const second = sequential.dispatch({ type: "time.advance", amount: 1 * TICKS_PER_YEAR })

    const fresh = new RuntimeGame(first.state)
    const rerun = fresh.dispatch({ type: "time.advance", amount: 1 * TICKS_PER_YEAR })

    expect(second.events).toEqual(rerun.events)
    expect(second.state).toEqual(rerun.state)
    expect(second.state.rng.state).not.toBe(first.state.rng.state)
  })

  it("Test 10：同 initialState + seed + content + commands ⇒ 完全相同的 events 与 final state", () => {
    const runA = new RuntimeGame(initialStateAtAge10(7)).dispatch({ type: "time.advance", amount: 5 * TICKS_PER_YEAR })
    const runB = new RuntimeGame(initialStateAtAge10(7)).dispatch({ type: "time.advance", amount: 5 * TICKS_PER_YEAR })

    expect(runA.events).toEqual(runB.events)
    expect(runA.state).toEqual(runB.state)
  })

  it("Test 11：传入引擎的 GameState 与 Pool 表不被 mutation（冻结入参，含 history / flags）", () => {
    const pools: readonly LifeEventPoolDefinition[] = [
      {
        id: "solo",
        order: 10,
        conditions: [],
        selection: { draws: 2 },
        events: [
          {
            id: "a",
            conditions: [],
            weight: 1,
            maxOccurrences: 1,
            effects: [
              { type: "flag.set", key: "seen" },
              { type: "cultivation.add", amount: 3 },
            ],
          },
          { id: "b", conditions: [], weight: 1, effects: [] },
        ],
      },
    ]
    const frozenState = deepFreeze(initialStateAtAge10(1))
    const frozenPools = deepFreeze(pools)

    const engine = new RuntimeGame(frozenState, frozenPools)
    expect(() => engine.dispatch({ type: "time.advance", amount: 2 * TICKS_PER_SEASON })).not.toThrow()
    expect(frozenState.time.year).toBe(10)
    expect(frozenState.player.cultivation.exp).toBe(0)
    expect(frozenState.eventHistory.occurrences["a"]).toBeUndefined()
    expect(frozenState.flags["seen"]).toBeUndefined()
    expect(frozenPools[0]?.events).toHaveLength(2)
  })
})
