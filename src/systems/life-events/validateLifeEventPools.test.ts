import { describe, expect, it } from "vitest"
import { LIFE_EVENT_POOLS } from "../../data/life-events.ts"
import { createInitialState } from "../../engine/GameState.ts"
import { GameEngine } from "../../engine/GameEngine.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import type { LifeEventDefinition, LifeEventOutcome } from "./LifeEventDefinition.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { validateLifeEventPools } from "./validateLifeEventPools.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"

function outcome(
  id: string,
  conditions: LifeEventOutcome["conditions"],
): LifeEventOutcome {
  return { id, conditions, effects: [] }
}

function poolWith(event: LifeEventDefinition): readonly LifeEventPoolDefinition[] {
  return [{
    id: "test_pool",
    order: 1,
    conditions: [],
    selection: { draws: 1 },
    events: [event],
  }]
}

function branchedEvent(outcomes: readonly LifeEventOutcome[]): LifeEventDefinition {
  return { id: "test_event", conditions: [], weight: 1, outcomes }
}

describe("validateLifeEventPools", () => {
  it("合法直接事件与合法分支事件均通过，生产数据表无错误", () => {
    expect(validateLifeEventPools(poolWith({
      id: "direct",
      conditions: [],
      weight: 1,
      effects: [],
    }))).toEqual([])
    expect(validateLifeEventPools(poolWith(branchedEvent([
      outcome("qualified", [{ type: "age.at_least", value: 10 }]),
      outcome("fallback", []),
    ])))).toEqual([])
    expect(validateLifeEventPools(LIFE_EVENT_POOLS)).toEqual([])
  })

  it("分支事件 outcomes 不得为空", () => {
    expect(validateLifeEventPools(poolWith(branchedEvent([])))).toEqual([
      'pool "test_pool" event "test_event": outcomes 必须非空',
      'pool "test_pool" event "test_event": 必须且只能有一个无条件 fallback，实际 0 个',
    ])
  })

  it("Outcome ID 在所属 LifeEvent 内必须唯一", () => {
    expect(validateLifeEventPools(poolWith(branchedEvent([
      outcome("same", [{ type: "age.at_least", value: 10 }]),
      outcome("same", []),
    ])))).toEqual([
      'pool "test_pool" event "test_event": Outcome ID "same" 重复',
    ])
  })

  it("必须恰好有一个 conditions: [] fallback", () => {
    expect(validateLifeEventPools(poolWith(branchedEvent([
      outcome("first", [{ type: "age.at_least", value: 10 }]),
      outcome("second", [{ type: "age.at_least", value: 20 }]),
    ])))).toEqual([
      'pool "test_pool" event "test_event": 必须且只能有一个无条件 fallback，实际 0 个',
    ])

    expect(validateLifeEventPools(poolWith(branchedEvent([
      outcome("first", []),
      outcome("second", []),
    ])))).toEqual([
      'pool "test_pool" event "test_event": 非 fallback Outcome "first" 的 conditions 不得为空',
      'pool "test_pool" event "test_event": 必须且只能有一个无条件 fallback，实际 2 个',
    ])
  })

  it("唯一 fallback 必须位于 outcomes 最后一项", () => {
    expect(validateLifeEventPools(poolWith(branchedEvent([
      outcome("fallback", []),
      outcome("qualified", [{ type: "age.at_least", value: 10 }]),
    ])))).toEqual([
      'pool "test_pool" event "test_event": 非 fallback Outcome "fallback" 的 conditions 不得为空',
      'pool "test_pool" event "test_event": fallback "fallback" 必须位于 outcomes 最后一项',
    ])
  })

  it("错误按 pool/event/outcome 声明顺序稳定汇总", () => {
    const pools = poolWith(branchedEvent([
      outcome("duplicate", []),
      outcome("duplicate", []),
    ]))
    expect(validateLifeEventPools(pools)).toEqual([
      'pool "test_pool" event "test_event": Outcome ID "duplicate" 重复',
      'pool "test_pool" event "test_event": 非 fallback Outcome "duplicate" 的 conditions 不得为空',
      'pool "test_pool" event "test_event": 必须且只能有一个无条件 fallback，实际 2 个',
    ])
  })
})

describe("GameEngine 内容构造期校验", () => {
  it("非法 LifeEvent Pools 在构造时抛出包含全部错误的 RangeError", () => {
    const pools = poolWith(branchedEvent([
      outcome("duplicate", []),
      outcome("duplicate", []),
    ]))
    const initial = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })

    expect(() => new GameEngine(initial, pools)).toThrowError(new RangeError(
      '人生事件配置非法：pool "test_pool" event "test_event": Outcome ID "duplicate" 重复；' +
      'pool "test_pool" event "test_event": 非 fallback Outcome "duplicate" 的 conditions 不得为空；' +
      'pool "test_pool" event "test_event": 必须且只能有一个无条件 fallback，实际 2 个',
    ))
  })
})

describe("validateLifeEventPools cultivation.add 基础值（v0.14）", () => {
  it("直接 effects 与 Outcome 分支的 cultivation.add amount 都必须是正安全整数", () => {
    for (const amount of [0, -3, 2.5, Number.NaN, 2 ** 53]) {
      // 直接 effects 事件
      expect(validateLifeEventPools(poolWith({
        id: "direct",
        conditions: [],
        weight: 1,
        effects: [{ type: "cultivation.add", amount }],
      }))).toEqual([
        `pool "test_pool" event "direct": cultivation.add 的 amount 必须为正安全整数，收到 ${amount}`,
      ])

      // Outcome 分支事件
      expect(validateLifeEventPools(poolWith({
        id: "branched",
        conditions: [],
        weight: 1,
        outcomes: [
          {
            id: "branch",
            conditions: [{ type: "age.at_least", value: 10 }],
            effects: [{ type: "cultivation.add", amount }],
          },
          { id: "fallback", conditions: [], effects: [] },
        ],
      }))).toEqual([
        `pool "test_pool" event "branched": cultivation.add 的 amount 必须为正安全整数，收到 ${amount}`,
      ])
    }
  })

  it("正整数基础值合法，且生产数据表全量通过", () => {
    expect(validateLifeEventPools(poolWith({
      id: "direct",
      conditions: [],
      weight: 1,
      effects: [
        { type: "cultivation.add", amount: 1 },
        { type: "cultivation.add", amount: 45 },
      ],
    }))).toEqual([])
    expect(validateLifeEventPools(LIFE_EVENT_POOLS)).toEqual([])
  })
})
