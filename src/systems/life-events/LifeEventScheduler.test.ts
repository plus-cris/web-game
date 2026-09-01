import { describe, expect, it } from "vitest"
import { selectOne, isLifeEventEligible } from "./LifeEventScheduler.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import { createInitialState } from "../../engine/GameState.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"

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
    ...createInitialState({ seed: 1, innate: createTestInnateProfile() }),
    time: { year: age },
    player: {
      id: "player",
      age,
      innate: createTestInnateProfile(),
      cultivation: { stage: "fanren", phase: null, exp: 0 },
      life: { status: "alive" as const, lifespan: 80, death: null },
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
      id: "basic_cultivation",
      conditions: [{ type: "age.at_least", value: 10 }],
      weight: 80,
      effects: [{ type: "cultivation.add", amount: 10 }],
    },
    {
      id: "cultivation_insight",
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
    expect(selectOne(stateAtAge(10), twoEventPool, new Set(), new StubRng([0.79]))?.id).toBe("basic_cultivation")
    expect(selectOne(stateAtAge(10), twoEventPool, new Set(), new StubRng([0.80]))?.id).toBe("cultivation_insight")
    expect(selectOne(stateAtAge(10), twoEventPool, new Set(), new StubRng([0.99]))?.id).toBe("cultivation_insight")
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
    expect(picked?.id).toBe("cultivation_insight")
  })

  it("replacement=false（默认）时排除 excludedEventIds", () => {
    // roll=0 若未排除必中 basic；排除后 total=70，落点在 cultivation_insight
    const picked = selectOne(stateAtAge(10), pool, new Set(["basic_cultivation"]), new StubRng([0.0]))
    expect(picked?.id).toBe("cultivation_insight")
  })

  it("replacement=true 时忽略 excludedEventIds", () => {
    const replacementPool: LifeEventPoolDefinition = {
      ...pool,
      selection: { draws: 2, replacement: true },
    }
    const picked = selectOne(stateAtAge(10), replacementPool, new Set(["basic_cultivation"]), new StubRng([0.1]))
    expect(picked?.id).toBe("basic_cultivation")
  })

  it("每次调用只消耗一次随机数（排除表恒定）", () => {
    const rng = new StubRng([0.5])
    selectOne(stateAtAge(10), pool, new Set(), rng)
    expect(rng.consumed).toBe(1)
  })

  it("不修改传入的 GameState 与 Pool（冻结入参，含 history / flags 读取路径）", () => {
    const frozenState = deepFreeze({
      ...stateAtAge(10),
      eventHistory: { occurrences: { basic_cultivation: { count: 1, lastTriggeredAt: 8 } } },
      flags: { lucky: true },
    })
    const frozenPool = deepFreeze(pool)
    expect(() => selectOne(frozenState, frozenPool, new Set(), new StubRng([0.5]))).not.toThrow()
    expect(frozenState.player.age).toBe(10)
    expect(frozenState.eventHistory.occurrences["basic_cultivation"]?.count).toBe(1)
    expect(frozenPool.events).toHaveLength(3)
  })
})

describe("isLifeEventEligible（maxOccurrences / cooldown）", () => {
  function stateWithHistory(
    year: number,
    occurrences: Record<string, { count: number; lastTriggeredAt: number }>,
  ) {
    return {
      ...createInitialState({ seed: 1, innate: createTestInnateProfile() }),
      time: { year },
      player: {
        id: "player",
        age: 20,
        innate: createTestInnateProfile(),
        cultivation: { stage: "fanren", phase: null, exp: 0 },
        life: { status: "alive" as const, lifespan: 80, death: null },
      },
      eventHistory: { occurrences },
    }
  }

  it("Test 2：maxOccurrences=1 ⇒ 触发一次后永久退出候选池", () => {
    const event = { id: "meet_old_taoist", conditions: [], weight: 50, effects: [], maxOccurrences: 1 }
    expect(isLifeEventEligible(stateWithHistory(10, {}), event)).toBe(true)
    expect(
      isLifeEventEligible(
        stateWithHistory(12, { meet_old_taoist: { count: 1, lastTriggeredAt: 12 } }),
        event,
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
        stateWithHistory(12, { meet_old_taoist: { count: 1, lastTriggeredAt: 12 } }),
        poolOnce,
        new Set(),
        new StubRng([0.0]),
      ),
    ).toBeNull()
  })

  it("Test 3：maxOccurrences=3 ⇒ count 达 3 后不可再触发", () => {
    const event = { id: "sect_mission", conditions: [], weight: 50, effects: [], maxOccurrences: 3 }
    expect(isLifeEventEligible(stateWithHistory(10, { sect_mission: { count: 2, lastTriggeredAt: 9 } }), event)).toBe(true)
    expect(isLifeEventEligible(stateWithHistory(10, { sect_mission: { count: 3, lastTriggeredAt: 9 } }), event)).toBe(false)
    expect(isLifeEventEligible(stateWithHistory(10, { sect_mission: { count: 4, lastTriggeredAt: 9 } }), event)).toBe(false)
  })

  it("maxOccurrences<=0 视为内容错误 ⇒ 永不 eligible", () => {
    const event = { id: "broken", conditions: [], weight: 50, effects: [], maxOccurrences: 0 }
    expect(isLifeEventEligible(stateWithHistory(10, {}), event)).toBe(false)
    const negative = { ...event, maxOccurrences: -2 }
    expect(isLifeEventEligible(stateWithHistory(10, {}), negative)).toBe(false)
  })

  it("Test 4：cooldown=3，year 10 触发 ⇒ 11/12 不 eligible，13 eligible", () => {
    const event = { id: "cultivation_insight", conditions: [], weight: 20, effects: [], cooldown: 3 }
    const history = { cultivation_insight: { count: 1, lastTriggeredAt: 10 } }
    expect(isLifeEventEligible(stateWithHistory(11, history), event)).toBe(false)
    expect(isLifeEventEligible(stateWithHistory(12, history), event)).toBe(false)
    expect(isLifeEventEligible(stateWithHistory(13, history), event)).toBe(true)
    expect(isLifeEventEligible(stateWithHistory(30, history), event)).toBe(true)
  })

  it("cooldown 不限制首次触发；cooldown<=0 等价无冷却", () => {
    const event = { id: "insight", conditions: [], weight: 20, effects: [], cooldown: 3 }
    expect(isLifeEventEligible(stateWithHistory(10, {}), event)).toBe(true)

    const zeroCooldown = { ...event, cooldown: 0 }
    const recent = { insight: { count: 1, lastTriggeredAt: 10 } }
    expect(isLifeEventEligible(stateWithHistory(10, recent), zeroCooldown)).toBe(true)
  })
})
