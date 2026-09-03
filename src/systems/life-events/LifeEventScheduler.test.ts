import { describe, expect, it } from "vitest"
import { selectOne, isLifeEventEligible } from "./LifeEventScheduler.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { createInitialState } from "../../engine/GameState.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"

/** 固定序列的桩 RNG，附带消耗计数用于断言随机消耗模式 */
class StubRng implements RandomSource {
  constructor(private readonly values: number[]) {}
  private index = 0
  next(): number {
    const value = this.values[this.index]
    this.index++
    return value ?? 0
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }
  chance(probability: number): boolean {
    return this.next() < probability
  }
  get consumed(): number {
    return this.index
  }
}

function stateAtAge(age: number) {
  return {
    ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
    time: { year: age },
    player: {
      id: "player",
      age,
      innate: createTestInnateProfile(),
      acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } },
      cultivation: { stage: "凡人", phase: null, exp: 0 },
      life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null },
    },
  }
}

const pool: LifeEventPoolDefinition = {
  id: "test_pool",
  order: 10,
  conditions: [],
  selection: { draws: 1 },
  events: [
    {
      id: "潜心修炼",
      conditions: [{ type: "age.at_least", value: 10 }],
      weight: 80,
      effects: [{ type: "cultivation.add", amount: 10 }],
    },
    {
      id: "偶有所悟",
      conditions: [{ type: "age.at_least", value: 10 }],
      weight: 20,
      effects: [{ type: "cultivation.add", amount: 20 }],
    },
    {
      id: "child_event",
      conditions: [{ type: "age.at_least", value: 4 }],
      weight: 50,
      effects: [],
    },
  ],
}

describe("selectOne", () => {
  it("条件不满足的事件不进入候选池", () => {
    // age=5 时只有 child_event（age>=4）满足
    const picked = selectOne(stateAtAge(5), pool, new Set(), new StubRng([0.99]))
    expect(picked?.id).toBe("child_event")
  })

  it("无候选事件时返回 null 且不消耗随机数", () => {
    const rng = new StubRng([0.5])
    expect(selectOne(stateAtAge(1), pool, new Set(), rng)).toBeNull()
    expect(rng.consumed).toBe(0)
  })

  it("按 weight 比例选择（80/20 边界两侧）", () => {
    const twoEventPool: LifeEventPoolDefinition = { ...pool, events: pool.events.slice(0, 2) }
    expect(selectOne(stateAtAge(10), twoEventPool, new Set(), new StubRng([0.79]))?.id).toBe("潜心修炼")
    expect(selectOne(stateAtAge(10), twoEventPool, new Set(), new StubRng([0.80]))?.id).toBe("偶有所悟")
    expect(selectOne(stateAtAge(10), twoEventPool, new Set(), new StubRng([0.99]))?.id).toBe("偶有所悟")
  })

  it("weight <= 0 的事件永远不会被选中", () => {
    const withZero: LifeEventPoolDefinition = {
      ...pool,
      events: [
        ...pool.events.slice(0, 2),
        { id: "zero_weight", conditions: [], weight: 0, effects: [] },
      ],
    }
    // 若 zero_weight 参与候选，roll=0.999 会落到它的区间（total=150）
    const picked = selectOne(stateAtAge(10), withZero, new Set(), new StubRng([0.999]))
    expect(picked?.id).toBe("偶有所悟")
  })

  it("replacement=false（默认）时排除 excludedEventIds", () => {
    // roll=0 若未排除必中 潜心修炼；排除后 total=70，落点在 偶有所悟
    const picked = selectOne(stateAtAge(10), pool, new Set(["潜心修炼"]), new StubRng([0.0]))
    expect(picked?.id).toBe("偶有所悟")
  })

  it("replacement=true 时忽略 excludedEventIds", () => {
    const replacementPool: LifeEventPoolDefinition = {
      ...pool,
      selection: { draws: 2, replacement: true },
    }
    const picked = selectOne(stateAtAge(10), replacementPool, new Set(["潜心修炼"]), new StubRng([0.1]))
    expect(picked?.id).toBe("潜心修炼")
  })

  it("每次调用只消耗一次随机数（排除表恒定）", () => {
    const rng = new StubRng([0.5])
    selectOne(stateAtAge(10), pool, new Set(), rng)
    expect(rng.consumed).toBe(1)
  })

  it("不修改传入的 GameState 与 Pool（冻结入参，含 history / flags 读取路径）", () => {
    const frozenState = deepFreeze({
      ...stateAtAge(10),
      eventHistory: { occurrences: { 潜心修炼: { count: 1, lastTriggeredAt: 8 } } },
      flags: { lucky: true },
    })
    const frozenPool = deepFreeze(pool)
    expect(() => selectOne(frozenState, frozenPool, new Set(), new StubRng([0.5]))).not.toThrow()
    expect(frozenState.player.age).toBe(10)
    expect(frozenState.eventHistory.occurrences["潜心修炼"]?.count).toBe(1)
    expect(frozenPool.events).toHaveLength(3)
  })
})

describe("isLifeEventEligible（maxOccurrences / cooldown）", () => {
  function stateWithHistory(
    year: number,
    occurrences: Record<string, { count: number; lastTriggeredAt: number }>,
  ) {
    return {
      ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
      time: { year },
      player: {
        id: "player",
        age: 20,
        innate: createTestInnateProfile(),
        acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } },
        cultivation: { stage: "凡人", phase: null, exp: 0 },
        life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null },
      },
      eventHistory: { occurrences },
    }
  }

  it("Test 2：maxOccurrences=1 ⇒ 触发一次后永久退出候选池", () => {
    const event = { id: "云游老道", conditions: [], weight: 50, effects: [], maxOccurrences: 1 }
    expect(isLifeEventEligible(stateWithHistory(10, {}), event, new StubRng([]))).toBe(true)
    expect(
      isLifeEventEligible(
        stateWithHistory(12, { 云游老道: { count: 1, lastTriggeredAt: 12 } }),
        event,
        new StubRng([]),
      ),
    ).toBe(false)
    // selectOne 层面同样不可再选中
    const poolOnce: LifeEventPoolDefinition = {
      id: "encounter",
      order: 10,
      conditions: [],
      selection: { draws: 1 },
      events: [event],
    }
    expect(
      selectOne(
        stateWithHistory(12, { 云游老道: { count: 1, lastTriggeredAt: 12 } }),
        poolOnce,
        new Set(),
        new StubRng([0.0]),
      ),
    ).toBeNull()
  })

  it("Test 3：maxOccurrences=3 ⇒ count 达 3 后不可再触发", () => {
    const event = { id: "sect_mission", conditions: [], weight: 50, effects: [], maxOccurrences: 3 }
    expect(isLifeEventEligible(stateWithHistory(10, { sect_mission: { count: 2, lastTriggeredAt: 9 } }), event, new StubRng([]))).toBe(true)
    expect(isLifeEventEligible(stateWithHistory(10, { sect_mission: { count: 3, lastTriggeredAt: 9 } }), event, new StubRng([]))).toBe(false)
    expect(isLifeEventEligible(stateWithHistory(10, { sect_mission: { count: 4, lastTriggeredAt: 9 } }), event, new StubRng([]))).toBe(false)
  })

  it("maxOccurrences<=0 视为内容错误 ⇒ 永不 eligible", () => {
    const event = { id: "broken", conditions: [], weight: 50, effects: [], maxOccurrences: 0 }
    expect(isLifeEventEligible(stateWithHistory(10, {}), event, new StubRng([]))).toBe(false)
    const negative = { ...event, maxOccurrences: -2 }
    expect(isLifeEventEligible(stateWithHistory(10, {}), negative, new StubRng([]))).toBe(false)
  })

  it("Test 4：cooldown=3，year 10 触发 ⇒ 11/12 不 eligible，13 eligible", () => {
    const event = { id: "偶有所悟", conditions: [], weight: 20, effects: [], cooldown: 3 }
    const history = { 偶有所悟: { count: 1, lastTriggeredAt: 10 } }
    expect(isLifeEventEligible(stateWithHistory(11, history), event, new StubRng([]))).toBe(false)
    expect(isLifeEventEligible(stateWithHistory(12, history), event, new StubRng([]))).toBe(false)
    expect(isLifeEventEligible(stateWithHistory(13, history), event, new StubRng([]))).toBe(true)
    expect(isLifeEventEligible(stateWithHistory(30, history), event, new StubRng([]))).toBe(true)
  })

  it("cooldown 不限制首次触发；cooldown<=0 等价无冷却", () => {
    const event = { id: "insight", conditions: [], weight: 20, effects: [], cooldown: 3 }
    expect(isLifeEventEligible(stateWithHistory(10, {}), event, new StubRng([]))).toBe(true)

    const zeroCooldown = { ...event, cooldown: 0 }
    const recent = { insight: { count: 1, lastTriggeredAt: 10 } }
    expect(isLifeEventEligible(stateWithHistory(10, recent), zeroCooldown, new StubRng([]))).toBe(true)
  })
})

describe("Scheduler 层 RNG 消耗契约（v0.6）", () => {
  /** 带 attribute.at_least 的基准事件：任何进入 conditions 阶段的检查都会烧 RNG */
  const smartEvent: LifeEventDefinition = {
    id: "smart_event",
    conditions: [
      { type: "attribute.at_least", attribute: "intelligence", value: 5, disturbanceRate: 0.15 },
    ],
    weight: 50,
    effects: [],
  }

  const randomPool: LifeEventPoolDefinition = {
    id: "random_pool",
    order: 10,
    conditions: [],
    selection: { draws: 1 },
    events: [smartEvent],
  }

  function stateWithHistory(
    year: number,
    occurrences: Record<string, { count: number; lastTriggeredAt: number }>,
  ) {
    return {
      ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
      time: { year },
      player: {
        id: "player",
        age: 20,
        innate: createTestInnateProfile(),
        acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } },
        cultivation: { stage: "凡人", phase: null, exp: 0 },
        life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null },
      },
      eventHistory: { occurrences },
    }
  }

  it("weight <= 0：不执行随机条件，不消耗 RNG（即使排最前）", () => {
    const pool: LifeEventPoolDefinition = {
      ...randomPool,
      events: [
        {
          id: "zero_first",
          conditions: [
            { type: "attribute.at_least", attribute: "intelligence", value: 5, disturbanceRate: 0.15 },
          ],
          weight: 0,
          effects: [],
        },
        smartEvent,
      ],
    }
    const rng = new StubRng([0.0])
    // 只有第二个事件进入随机判定（1 次），weightedPick 再消耗 1 次
    const picked = selectOne(stateWithHistory(20, {}), pool, new Set(), rng)
    expect(picked?.id).toBe("smart_event")
    expect(rng.consumed).toBe(2)
  })

  it("replacement=false 时 excluded 事件：不执行随机条件，不消耗 RNG", () => {
    const rng = new StubRng([0.0])
    const picked = selectOne(
      stateWithHistory(20, {}),
      randomPool,
      new Set(["smart_event"]),
      rng,
    )
    expect(picked).toBeNull()
    expect(rng.consumed).toBe(0)
  })

  it("maxOccurrences 已满：不执行随机条件，不消耗 RNG", () => {
    const rng = new StubRng([0.0])
    const picked = selectOne(
      stateWithHistory(20, { smart_event: { count: 5, lastTriggeredAt: 19 } }),
      { ...randomPool, events: [{ ...smartEvent, maxOccurrences: 3 }] },
      new Set(),
      rng,
    )
    expect(picked).toBeNull()
    expect(rng.consumed).toBe(0)
  })

  it("cooldown 未结束：不执行随机条件，不消耗 RNG", () => {
    const rng = new StubRng([0.0])
    const picked = selectOne(
      stateWithHistory(20, { smart_event: { count: 1, lastTriggeredAt: 19 } }),
      { ...randomPool, events: [{ ...smartEvent, cooldown: 3 }] },
      new Set(),
      rng,
    )
    expect(picked).toBeNull()
    expect(rng.consumed).toBe(0)
  })

  it("随机条件通过后仍按 weight 走 weightedPick（属性不修正权重）", () => {
    // roll=0.5 ⇒ disturbance=0 ⇒ effective = 原始 intelligence；fixture 默认 10 >= 5 通过
    const rng = new StubRng([0.5, 0.99])
    const picked = selectOne(stateWithHistory(20, {}), randomPool, new Set(), rng)
    expect(picked?.id).toBe("smart_event")
    // 1 次属性判定 + 1 次 weightedPick
    expect(rng.consumed).toBe(2)
  })

  it("候选池为空时 selectOne 不额外消耗 RNG", () => {
    const rng = new StubRng([])
    expect(
      selectOne(stateWithHistory(20, {}), { ...randomPool, events: [] }, new Set(), rng),
    ).toBeNull()
    expect(rng.consumed).toBe(0)
  })
})
