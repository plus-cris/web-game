import { describe, expect, it } from "vitest"
import { LIFE_EVENT_POOLS } from "../../data/module/life-events/index.ts"
import { RuntimeGame } from "../../app/RuntimeGame.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { testOutcome } from "../../testing/lifeEventFixtures.ts"
import type { LifeEventDefinition, LifeEventOutcome } from "./LifeEventDefinition.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { validateLifeEventPools } from "./validateLifeEventPools.ts"

/** 校验器错误消息的固定锚：事件落在 id=test_pool / order=1 的单事件池 */
function poolWith(event: LifeEventDefinition): readonly LifeEventPoolDefinition[] {
  return [{
    id: "test_pool",
    order: 1,
    conditions: [],
    selection: { draws: 1 },
    events: [event],
  }]
}

/** 同上：id=test_event 固定，错误消息断言依赖该 ID */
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
      testOutcome("qualified", [{ type: "age.at_least", value: 10 }]),
      testOutcome("fallback", []),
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
      testOutcome("same", [{ type: "age.at_least", value: 10 }]),
      testOutcome("same", []),
    ])))).toEqual([
      'pool "test_pool" event "test_event": Outcome ID "same" 重复',
    ])
  })

  it("必须恰好有一个 conditions: [] fallback", () => {
    expect(validateLifeEventPools(poolWith(branchedEvent([
      testOutcome("first", [{ type: "age.at_least", value: 10 }]),
      testOutcome("second", [{ type: "age.at_least", value: 20 }]),
    ])))).toEqual([
      'pool "test_pool" event "test_event": 必须且只能有一个无条件 fallback，实际 0 个',
    ])

    expect(validateLifeEventPools(poolWith(branchedEvent([
      testOutcome("first", []),
      testOutcome("second", []),
    ])))).toEqual([
      'pool "test_pool" event "test_event": 非 fallback Outcome "first" 的 conditions 不得为空',
      'pool "test_pool" event "test_event": 必须且只能有一个无条件 fallback，实际 2 个',
    ])
  })

  it("唯一 fallback 必须位于 outcomes 最后一项", () => {
    expect(validateLifeEventPools(poolWith(branchedEvent([
      testOutcome("fallback", []),
      testOutcome("qualified", [{ type: "age.at_least", value: 10 }]),
    ])))).toEqual([
      'pool "test_pool" event "test_event": 非 fallback Outcome "fallback" 的 conditions 不得为空',
      'pool "test_pool" event "test_event": fallback "fallback" 必须位于 outcomes 最后一项',
    ])
  })

  it("错误按 pool/event/outcome 声明顺序稳定汇总", () => {
    const pools = poolWith(branchedEvent([
      testOutcome("duplicate", []),
      testOutcome("duplicate", []),
    ]))
    expect(validateLifeEventPools(pools)).toEqual([
      'pool "test_pool" event "test_event": Outcome ID "duplicate" 重复',
      'pool "test_pool" event "test_event": 非 fallback Outcome "duplicate" 的 conditions 不得为空',
      'pool "test_pool" event "test_event": 必须且只能有一个无条件 fallback，实际 2 个',
    ])
  })
})

describe("RuntimeGame 内容构造期校验", () => {
  it("非法 LifeEvent Pools 在构造时抛出包含全部错误的 RangeError", () => {
    const pools = poolWith(branchedEvent([
      testOutcome("duplicate", []),
      testOutcome("duplicate", []),
    ]))
    const initial = createTestGameState()

    expect(() => new RuntimeGame(initial, pools)).toThrowError(new RangeError(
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

describe("validateLifeEventPools 宗门/试炼塔/炼器/灵兽扩展约束", () => {
  it("合法的 sect / pagoda 条件与 forging / sect / sanctuary 效果均通过校验", () => {
    expect(validateLifeEventPools(poolWith({
      id: "valid_ext",
      conditions: [
        { type: "sect.joined" },
        { type: "sect.is", sectId: "太虚剑宗" },
        { type: "pagoda.at_least", floor: 3 },
      ],
      weight: 1,
      effects: [
        { type: "forging.add_currency", currencyId: "点灵石", amount: 1 },
        { type: "sect.add_contribution", amount: 25 },
        { type: "sanctuary.unlock_beast", beastId: "青鸾灵雀" },
      ],
    }))).toEqual([])
  })

  it("非法的 sectId、floor、currencyId、贡献值与 beastId 均被拒绝", () => {
    expect(validateLifeEventPools(poolWith({
      id: "bad_ext",
      conditions: [
        { type: "sect.is", sectId: "   " },
        { type: "pagoda.at_least", floor: -1 },
      ],
      weight: 1,
      effects: [
        { type: "forging.add_currency", currencyId: "假通货", amount: 1 },
        { type: "forging.add_currency", currencyId: "天工玉", amount: 0 },
        { type: "sect.add_contribution", amount: -5 },
        { type: "sanctuary.unlock_beast", beastId: "" },
      ],
    }))).toEqual([
      'pool "test_pool" event "bad_ext": sect.is 的 sectId 必须为非空字符串',
      'pool "test_pool" event "bad_ext": pagoda.at_least 的 floor 必须为非负安全整数，收到 -1',
      'pool "test_pool" event "bad_ext": forging.add_currency 参数非法（currencyId=假通货, amount=1）',
      'pool "test_pool" event "bad_ext": forging.add_currency 参数非法（currencyId=天工玉, amount=0）',
      'pool "test_pool" event "bad_ext": sect.add_contribution 的 amount 必须为正安全整数，收到 -5',
      'pool "test_pool" event "bad_ext": sanctuary.unlock_beast 的 beastId 必须为非空字符串，收到 ',
    ])
  })
})
