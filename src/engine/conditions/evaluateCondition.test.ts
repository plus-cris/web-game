import { describe, expect, it } from "vitest"
import { evaluateCondition, evaluateConditions } from "./evaluateCondition.ts"
import { createInitialState } from "../GameState.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import type { RandomSource } from "../rng/RandomSource.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"

/** 预置序列 + 消耗计数的桩 RNG：测试不依赖真实 SeededRandom 猜 roll */
class StubRng implements RandomSource {
  private index = 0
  nextCalls = 0
  constructor(private readonly values: number[]) {}
  next(): number {
    this.nextCalls++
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
}

/** 内置 intelligence 的命格工厂 */
function innateWithIntelligence(intelligence: number) {
  return createTestInnateProfile({
    attributes: {
      constitution: 10,
      intelligence,
      willpower: 10,
      charisma: 10,
      luck: 10,
    },
  })
}

describe("evaluateCondition / evaluateConditions", () => {
  it("age.at_least 在边界值上满足（>=）", () => {
    const state = { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 10, innate: createTestInnateProfile(), acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } }, cultivation: { stage: "凡人", phase: null, exp: 0 }, life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null } } }
    expect(evaluateCondition({ type: "age.at_least", value: 10 }, state, new StubRng([]))).toBe(true)
    expect(evaluateCondition({ type: "age.at_least", value: 11 }, state, new StubRng([]))).toBe(false)
  })

  it("cultivation.at_least 在边界值上满足（>=）", () => {
    const state = { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 10, innate: createTestInnateProfile(), acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } }, cultivation: { stage: "凡人", phase: null, exp: 30 }, life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null } } }
    expect(evaluateCondition({ type: "cultivation.at_least", value: 30 }, state, new StubRng([]))).toBe(true)
    expect(evaluateCondition({ type: "cultivation.at_least", value: 31 }, state, new StubRng([]))).toBe(false)
  })

  it("conditions 全部满足才通过，任一不满足即失败", () => {
    const state = { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 15, innate: createTestInnateProfile(), acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } }, cultivation: { stage: "凡人", phase: null, exp: 0 }, life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null } } }
    expect(evaluateConditions([{ type: "age.at_least", value: 10 }, { type: "age.at_least", value: 12 }], state, new StubRng([]))).toBe(true)
    expect(evaluateConditions([{ type: "age.at_least", value: 10 }, { type: "age.at_least", value: 18 }], state, new StubRng([]))).toBe(false)
  })

  it("空条件列表视为满足", () => {
    expect(evaluateConditions([], createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), new StubRng([]))).toBe(true)
  })

  it("flag.exists / flag.not_exists 按 === true 判定（unset 或缺省都算不存在）", () => {
    const state = { ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), flags: { joined_sect: true, left_sect: false } }
    expect(evaluateCondition({ type: "flag.exists", key: "joined_sect" }, state, new StubRng([]))).toBe(true)
    expect(evaluateCondition({ type: "flag.not_exists", key: "joined_sect" }, state, new StubRng([]))).toBe(false)
    // 显式 false 与从未设置的 key 都视为不存在
    expect(evaluateCondition({ type: "flag.exists", key: "left_sect" }, state, new StubRng([]))).toBe(false)
    expect(evaluateCondition({ type: "flag.not_exists", key: "left_sect" }, state, new StubRng([]))).toBe(true)
    expect(evaluateCondition({ type: "flag.exists", key: "unknown" }, state, new StubRng([]))).toBe(false)
    expect(evaluateCondition({ type: "flag.not_exists", key: "unknown" }, state, new StubRng([]))).toBe(true)
  })

  it("Test 5：event.occurred 事件发生前 false，发生后 true", () => {
    const before = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    const after = {
      ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
      eventHistory: { occurrences: { 云游老道: { count: 1, lastTriggeredAt: 12 } } },
    }
    const condition = { type: "event.occurred", eventId: "云游老道" } as const
    expect(evaluateCondition(condition, before, new StubRng([]))).toBe(false)
    expect(evaluateCondition(condition, after, new StubRng([]))).toBe(true)
  })

  it("Test 6：event.occurred minCount 逐级判定（0→false，1→false，2→true）", () => {
    const withCount = (count: number) => ({
      ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
      eventHistory: { occurrences: { sect_mission: { count, lastTriggeredAt: 12 } } },
    })
    const condition = { type: "event.occurred", eventId: "sect_mission", minCount: 2 } as const
    expect(evaluateCondition(condition, withCount(0), new StubRng([]))).toBe(false)
    expect(evaluateCondition(condition, withCount(1), new StubRng([]))).toBe(false)
    expect(evaluateCondition(condition, withCount(2), new StubRng([]))).toBe(true)
    expect(evaluateCondition(condition, withCount(5), new StubRng([]))).toBe(true)
  })

  it("Test 7：event.not_occurred 事件发生前 true，发生后 false", () => {
    const before = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    const after = {
      ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
      eventHistory: { occurrences: { 云游老道: { count: 1, lastTriggeredAt: 12 } } },
    }
    const condition = { type: "event.not_occurred", eventId: "云游老道" } as const
    expect(evaluateCondition(condition, before, new StubRng([]))).toBe(true)
    expect(evaluateCondition(condition, after, new StubRng([]))).toBe(false)
  })

  it("求值不修改传入 State（冻结入参，含 history / flags 读取路径）", () => {
    const state = deepFreeze({
      ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
      eventHistory: { occurrences: { e: { count: 2, lastTriggeredAt: 5 } } },
      flags: { k: true },
    })
    expect(() =>
      evaluateConditions(
        [
          { type: "flag.exists", key: "k" },
          { type: "event.occurred", eventId: "e", minCount: 2 },
          { type: "event.not_occurred", eventId: "other" },
        ],
        state,
        new StubRng([]),
      ),
    ).not.toThrow()
    expect(state.eventHistory.occurrences["e"]?.count).toBe(2)
    expect(state.flags["k"]).toBe(true)
  })
})

describe("life 条件（v0.5 终局 / v0.12 双寿元）", () => {
  function stateAtLife(
    age: number,
    lifespan: number,
    status: "alive" | "dead" = "alive",
    lifespanLimit = lifespan,
  ) {
    const base = createInitialState({ world: createTestWorld(), seed: 1, innate: createTestInnateProfile(), naturalLifespan: lifespan })
    return {
      ...base,
      player: {
        ...base.player,
        age,
        life: { status, naturalLifespan: lifespan, lifespanLimit, death: null },
      },
    }
  }

  it("life.alive：alive 为 true，dead 为 false", () => {
    expect(evaluateCondition({ type: "life.alive" }, stateAtLife(10, 80, "alive"), new StubRng([]))).toBe(true)
    expect(evaluateCondition({ type: "life.alive" }, stateAtLife(80, 80, "dead"), new StubRng([]))).toBe(false)
  })

  it("life.lifespan_reached 在边界值上满足（age >= lifespanLimit）", () => {
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(79, 80), new StubRng([]))).toBe(false)
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(80, 80), new StubRng([]))).toBe(true)
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(81, 80), new StubRng([]))).toBe(true)
  })

  it("v0.12：判定基准是 lifespanLimit，naturalLifespan 不参与终局判定", () => {
    // 天生寿元 80，但 lifespanLimit 被延寿到 90：80 岁未寿尽
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(80, 80, "alive", 90), new StubRng([]))).toBe(false)
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(89, 80, "alive", 90), new StubRng([]))).toBe(false)
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(90, 80, "alive", 90), new StubRng([]))).toBe(true)
  })

  it("life 条件求值零随机、零 mutation（冻结入参）", () => {
    const state = deepFreeze(stateAtLife(80, 80))
    const rng = new StubRng([])
    expect(() =>
      evaluateConditions([{ type: "life.alive" }, { type: "life.lifespan_reached" }], state, rng),
    ).not.toThrow()
    expect(rng.nextCalls).toBe(0)
    expect(state.player.age).toBe(80)
    expect(state.player.life.status).toBe("alive")
    expect(state.player.life.death).toBeNull()
  })
})

describe("attribute.at_least 条件（v0.6 随机属性判定）", () => {
  function stateWithIntelligence(intelligence: number, age = 20) {
    const base = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: innateWithIntelligence(intelligence) })
    return { ...base, time: { year: age }, player: { ...base.player, age } }
  }

  it("从 player.innate.attributes 读取原始属性判定", () => {
    // intelligence=12, rate=0.15, roll=0.5 ⇒ disturbance=0 ⇒ effective=12
    const state = stateWithIntelligence(12)
    const rng = new StubRng([0.5])
    expect(
      evaluateCondition(
        { type: "attribute.at_least", attribute: "intelligence", value: 12, disturbanceRate: 0.15 },
        state,
        rng,
      ),
    ).toBe(true)
    expect(rng.nextCalls).toBe(1)
  })

  it("roll 扰动决定成败：同属性不同 roll 结果可翻转", () => {
    // intelligence=10, threshold=11.4, rate=0.15：roll=1 ⇒ 11.5 过；roll=0 ⇒ 8.5 不过
    const state = stateWithIntelligence(10)
    expect(
      evaluateCondition(
        { type: "attribute.at_least", attribute: "intelligence", value: 11.4, disturbanceRate: 0.15 },
        state,
        new StubRng([0.999999]),
      ),
    ).toBe(true)
    expect(
      evaluateCondition(
        { type: "attribute.at_least", attribute: "intelligence", value: 11.4, disturbanceRate: 0.15 },
        state,
        new StubRng([0]),
      ),
    ).toBe(false)
  })

  it("任一属性键均可判定（constitution / luck 等）", () => {
    const innate = createTestInnateProfile({
      attributes: { constitution: 3, intelligence: 10, willpower: 7, charisma: 0, luck: -2 },
    })
    const base = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate })
    for (const [attribute, raw] of [
      ["constitution", 3],
      ["luck", -2],
    ] as const) {
      // rate=0 + roll=0.5 ⇒ effective=raw，与 raw 比较
      expect(
        evaluateCondition(
          { type: "attribute.at_least", attribute, value: raw, disturbanceRate: 0 },
          base,
          new StubRng([0.5]),
        ),
      ).toBe(true)
    }
  })

  it("非法 disturbanceRate 经原语校验抛 RangeError（fail fast）", () => {
    const state = stateWithIntelligence(10)
    expect(() =>
      evaluateCondition(
        { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 1.5 },
        state,
        new StubRng([0.5]),
      ),
    ).toThrow(RangeError)
  })
})

describe("RNG 消耗契约（v0.6）", () => {
  function stateWithIntelligence(intelligence: number, age = 20) {
    const base = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: innateWithIntelligence(intelligence) })
    return { ...base, time: { year: age }, player: { ...base.player, age } }
  }

  it("确定性条件（age/life/cultivation/flag/event）消耗 0 次 RNG", () => {
    const base = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    const state = deepFreeze({
      ...base,
      time: { year: 20 },
      player: {
        ...base.player,
        age: 20,
        cultivation: { stage: "凡人", phase: null, exp: 50 },
        // lifespan=20 让 lifespan_reached 为 true：本用例验证的是「零 RNG 消耗」，
        // 需要全部条件实际求值为 true 才能证明每条路径都走过了
        life: { status: "alive" as const, naturalLifespan: 20, lifespanLimit: 20, death: null },
      },
      eventHistory: { occurrences: { e: { count: 2, lastTriggeredAt: 5 } } },
      flags: { k: true },
    })
    const rng = new StubRng([])
    expect(
      evaluateConditions(
        [
          { type: "age.at_least", value: 10 },
          { type: "life.alive" },
          { type: "life.lifespan_reached" },
          { type: "cultivation.at_least", value: 30 },
          { type: "flag.exists", key: "k" },
          { type: "flag.not_exists", key: "other" },
          { type: "event.occurred", eventId: "e", minCount: 2 },
          { type: "event.not_occurred", eventId: "nope" },
        ],
        state,
        rng,
      ),
    ).toBe(true)
    expect(rng.nextCalls).toBe(0)
  })

  it("每个执行到的 attribute.at_least 恰好消耗一次", () => {
    const state = stateWithIntelligence(10)
    const rng = new StubRng([0.5, 0.5, 0.5])
    evaluateConditions(
      [
        { type: "attribute.at_least", attribute: "intelligence", value: 5, disturbanceRate: 0.15 },
        { type: "attribute.at_least", attribute: "intelligence", value: 5, disturbanceRate: 0.15 },
        { type: "attribute.at_least", attribute: "intelligence", value: 5, disturbanceRate: 0.15 },
      ],
      state,
      rng,
    )
    expect(rng.nextCalls).toBe(3)
  })

  it("disturbanceRate = 0 的随机条件仍消耗一次", () => {
    const state = stateWithIntelligence(10)
    const rng = new StubRng([0.5])
    evaluateConditions(
      [{ type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0 }],
      state,
      rng,
    )
    expect(rng.nextCalls).toBe(1)
  })

  it("按声明顺序从左到右执行，AND 短路：前置确定性失败 ⇒ 随机条件不执行", () => {
    // age=5 < 10：第一个确定性条件失败，后面的随机条件不应执行
    const state = stateWithIntelligence(10, 5)
    const rng = new StubRng([])
    const result = evaluateConditions(
      [
        { type: "age.at_least", value: 10 },
        { type: "attribute.at_least", attribute: "intelligence", value: 5, disturbanceRate: 0.15 },
      ],
      state,
      rng,
    )
    expect(result).toBe(false)
    expect(rng.nextCalls).toBe(0)
  })

  it("随机条件在前并已失败 ⇒ 后续条件不执行（短路同样生效）", () => {
    // intelligence=0, threshold=5, roll=1 ⇒ effective 0 ⇒ 失败短路
    const state = stateWithIntelligence(0)
    const rng = new StubRng([1])
    const result = evaluateConditions(
      [
        { type: "attribute.at_least", attribute: "intelligence", value: 5, disturbanceRate: 0.15 },
        { type: "age.at_least", value: 100 },
      ],
      state,
      rng,
    )
    expect(result).toBe(false)
    expect(rng.nextCalls).toBe(1)
  })

  it("随机条件通过后，后续确定性条件失败：仍已消耗一次", () => {
    const state = stateWithIntelligence(10, 15)
    const rng = new StubRng([0.5])
    const result = evaluateConditions(
      [
        { type: "attribute.at_least", attribute: "intelligence", value: 5, disturbanceRate: 0.15 },
        { type: "age.at_least", value: 18 },
      ],
      state,
      rng,
    )
    expect(result).toBe(false)
    expect(rng.nextCalls).toBe(1)
  })

  it("空条件列表消耗 0 次", () => {
    const rng = new StubRng([])
    evaluateConditions([], stateWithIntelligence(10), rng)
    expect(rng.nextCalls).toBe(0)
  })
})
