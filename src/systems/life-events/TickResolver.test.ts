import { describe, expect, it } from "vitest"
import { resolveTick } from "./TickResolver.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"
import type {
  DirectLifeEventDefinition,
  LifeEventDefinition,
} from "./LifeEventDefinition.ts"
import { createInitialState } from "../../engine/GameState.ts"
import type { GameState } from "../../engine/GameState.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import type { DomainEvent } from "../../engine/DomainEvent.ts"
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

function stateAt(age: number, exp = 0): GameState {
  return {
    ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
    time: { year: age },
    player: {
      id: "player",
      age,
      innate: createTestInnateProfile(),
      acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } },
      cultivation: { stage: "凡人", phase: null, exp },
      // 80 岁：普通 tick 用例不触发终局（终局用例单独构造小寿命）
      life: { status: "alive", naturalLifespan: 80, lifespanLimit: 80, death: null },
    },
  }
}

function event(
  id: string,
  overrides: Partial<DirectLifeEventDefinition> = {},
): DirectLifeEventDefinition {
  return { id, conditions: [], weight: 1, effects: [], ...overrides }
}

function pool(
  id: string,
  order: number,
  events: readonly LifeEventDefinition[],
  selection: Partial<LifeEventPoolDefinition["selection"]> = {},
): LifeEventPoolDefinition {
  return {
    id,
    order,
    conditions: [],
    selection: { draws: 1, ...selection },
    events,
  }
}

function triggeredIds(events: readonly DomainEvent[]): string[] {
  return events
    .filter(
      (item): item is Extract<DomainEvent, { type: "life_event.triggered" }> =>
        item.type === "life_event.triggered",
    )
    .map((item) => item.eventId)
}

describe("resolveTick", () => {
  it("Test 1：同一 tick 内多个 Pool 各自触发事件", () => {
    const pools = [
      pool("a", 10, [event("a_event")]),
      pool("b", 20, [event("b_event")]),
    ]
    const { state, events } = resolveTick(stateAt(10), pools, new StubRng([0.5, 0.5, 0.5, 0.5]))

    expect(triggeredIds(events)).toContain("a_event")
    expect(triggeredIds(events)).toContain("b_event")
    expect(state.player.age).toBe(10) // tick 内不动时间
  })

  it("Test 2：Pool 按 order 升序执行，与数组原始顺序无关", () => {
    const pools = [
      pool("late", 20, [event("late_event")]),
      pool("early", 10, [event("early_event")]),
    ]
    const { events } = resolveTick(stateAt(10), pools, new StubRng([]))

    expect(triggeredIds(events)).toEqual(["early_event", "late_event"])
  })

  it("Test 3：draws=2 + replacement=false ⇒ 一个 tick 触发两个不同事件", () => {
    const pools = [pool("multi", 10, [event("x"), event("y")], { draws: 2, replacement: false })]
    const { events } = resolveTick(stateAt(10), pools, new StubRng([0.5, 0.0, 0.9]))

    const ids = triggeredIds(events)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })

  it("Test 4：每次 draw 使用最新 GameState（Event A 解锁 Event B）", () => {
    const pools = [
      pool(
        "chain",
        10,
        [
          event("unlocks", { effects: [{ type: "cultivation.add", amount: 10 }] }),
          event("unlocked", {
            conditions: [{ type: "cultivation.at_least", value: 10 }],
            effects: [{ type: "cultivation.add", amount: 5 }],
          }),
        ],
        { draws: 2, replacement: false },
      ),
    ]
    // cultivation=0 ⇒ unlocked 初始不可选；
    // 若第二次 draw 用 tick 开始的旧状态，则只能触发 unlocks
    const { state, events } = resolveTick(stateAt(10, 0), pools, new StubRng([0.5, 0.0, 0.0]))

    expect(triggeredIds(events)).toEqual(["unlocks", "unlocked"])
    expect(state.player.cultivation.exp).toBe(15)
  })

  it("Test 4b：事件序列保持真实发生顺序（triggered 与 effect 交错）", () => {
    const pools = [
      pool(
        "chain",
        10,
        [
          event("unlocks", { effects: [{ type: "cultivation.add", amount: 10 }] }),
          event("unlocked", {
            conditions: [{ type: "cultivation.at_least", value: 10 }],
            effects: [{ type: "cultivation.add", amount: 5 }],
          }),
        ],
        { draws: 2, replacement: false },
      ),
    ]
    const { events } = resolveTick(stateAt(10, 0), pools, new StubRng([0.5, 0.0, 0.0]))

    expect(events).toEqual([
      { type: "life_event.triggered", eventId: "unlocks" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 10, multiplierBps: 10000, amount: 10 },
      { type: "life_event.triggered", eventId: "unlocked" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 5, multiplierBps: 10000, amount: 5 },
    ])
  })

  it("Test 5：后一个 Pool 使用前一个 Pool 执行后的最新 State", () => {
    const latePool: LifeEventPoolDefinition = {
      id: "late",
      order: 20,
      conditions: [{ type: "cultivation.at_least", value: 10 }],
      selection: { draws: 1 },
      events: [event("after_gain")],
    }
    const pools = [
      pool("early", 10, [
        event("gain", { effects: [{ type: "cultivation.add", amount: 10 }] }),
      ]),
      latePool,
    ]
    // 若 Pool eligibility 在 tick 开始时一次性计算，late 会被跳过
    const { events } = resolveTick(stateAt(10, 0), pools, new StubRng([]))

    expect(triggeredIds(events)).toEqual(["gain", "after_gain"])
  })

  it("Pool conditions 不满足 ⇒ 整个 Pool 跳过且不消耗任何随机数", () => {
    const gatedPool: LifeEventPoolDefinition = {
      id: "gated",
      order: 10,
      conditions: [{ type: "age.at_least", value: 99 }],
      selection: { draws: 1 },
      events: [event("gated_event")],
    }
    const rng = new StubRng([0.5, 0.5])
    const { events } = resolveTick(stateAt(10), [gatedPool], rng)

    expect(triggeredIds(events)).toEqual([])
    expect(rng.consumed).toBe(0) // 条件短路发生在 chance roll 之前
  })

  it("Test 6：triggerChance=0 ⇒ Pool 永不参与抽取", () => {
    const pools = [pool("never", 10, [event("never_event")], { draws: 1, triggerChance: 0 })]
    const rng = new StubRng([0.9])
    const { events } = resolveTick(stateAt(10), pools, rng)

    expect(triggeredIds(events)).toEqual([])
    expect(rng.consumed).toBe(1) // 只消耗一次 chance roll
  })

  it("Test 7：triggerChance=1（显式与省略默认）⇒ 有 eligible 事件必参与抽取", () => {
    const pools = [
      pool("explicit", 10, [event("explicit_event")], { triggerChance: 1 }),
      pool("omitted", 20, [event("omitted_event")]),
    ]
    const { events } = resolveTick(stateAt(10), pools, new StubRng([0.9999, 0.0, 0.9999, 0.0]))

    expect(triggeredIds(events)).toEqual(["explicit_event", "omitted_event"])
  })

  it("triggerChance 介于 0~1 时由 RNG 落点决定是否参与", () => {
    const makePools = () => [pool("maybe", 10, [event("maybe_event")], { triggerChance: 0.5 })]

    const lucky = resolveTick(stateAt(10), makePools(), new StubRng([0.4, 0.0]))
    expect(triggeredIds(lucky.events)).toEqual(["maybe_event"])

    const unlucky = resolveTick(stateAt(10), makePools(), new StubRng([0.6, 0.0]))
    expect(triggeredIds(unlucky.events)).toEqual([])
  })

  it("Test 8：draws>0 但无 eligible 事件 ⇒ 正常返回、无 life_event.triggered、不报错", () => {
    const pools = [
      pool("empty", 10, [event("adult_only", { conditions: [{ type: "age.at_least", value: 99 }], weight: 10 })], {
        draws: 3,
      }),
    ]
    const initial = stateAt(10)
    const rng = new StubRng([0.5, 0.5, 0.5])
    const { state, events } = resolveTick(initial, pools, rng)

    expect(events).toEqual([])
    expect(state).toEqual(initial)
    expect(rng.consumed).toBe(1) // 只消耗 chance roll，候选为空不抽取
  })

  it("Test 9：replacement=false ⇒ 同一事件在同一 Pool 同一 tick 不得重复", () => {
    const pools = [pool("solo", 10, [event("only_one")], { draws: 3, replacement: false })]
    const { events } = resolveTick(stateAt(10), pools, new StubRng([0.5, 0.0]))

    expect(triggeredIds(events)).toEqual(["only_one"])
  })

  it("replacement=true ⇒ 同一事件可被重复抽中，上限 draws 次", () => {
    const pools = [pool("solo", 10, [event("only_one")], { draws: 3, replacement: true })]
    const { events } = resolveTick(stateAt(10), pools, new StubRng([0.5, 0.0, 0.0, 0.0]))

    expect(triggeredIds(events)).toEqual(["only_one", "only_one", "only_one"])
  })

  it("Test 10：同 initialState + pools + rng 序列 ⇒ 完全相同的 events 与 state", () => {
    const pools = [
      pool("a", 10, [event("a1"), event("a2")], { draws: 2 }),
      pool("b", 20, [event("b1")], { triggerChance: 0.5 }),
    ]
    const runA = resolveTick(stateAt(12), pools, new SeededRandom(77))
    const runB = resolveTick(stateAt(12), pools, new SeededRandom(77))

    expect(runA.events).toEqual(runB.events)
    expect(runA.state).toEqual(runB.state)
  })

  it("Test 11：resolveTick 不修改传入的 GameState / pools（冻结入参）", () => {
    const pools = [
      pool("a", 10, [event("a1", { effects: [{ type: "cultivation.add", amount: 3 }] })]),
    ]
    const frozenState = deepFreeze(stateAt(10))
    const frozenPools = deepFreeze(pools)

    expect(() => resolveTick(frozenState, frozenPools, new SeededRandom(1))).not.toThrow()
    expect(frozenState.player.cultivation.exp).toBe(0)
    expect(frozenState.player.age).toBe(10)
    expect(frozenState.eventHistory.occurrences["a1"]).toBeUndefined()
    expect(frozenPools[0]?.order).toBe(10)
    expect(frozenPools[0]?.events[0]?.id).toBe("a1")
  })

  it("Test 10：同 Pool 第二次 draw 立即看到最新 History（maxOccurrences=1 只触发一次）", () => {
    // replacement=true 排除「排除表」挡住重复的可能——只剩 History 能挡
    const pools = [
      pool("solo", 10, [event("only_once", { maxOccurrences: 1 })], {
        draws: 2,
        replacement: true,
      }),
    ]
    const { state, events } = resolveTick(stateAt(10), pools, new StubRng([]))

    expect(triggeredIds(events)).toEqual(["only_once"])
    expect(state.eventHistory.occurrences["only_once"]).toEqual({
      count: 1,
      lastTriggeredAt: 10,
    })
  })

  it("Test 3b：maxOccurrences=3 + draws=5 + replacement=true ⇒ 同一 tick 恰好触发 3 次", () => {
    const pools = [
      pool("triple", 10, [event("sect_mission", { maxOccurrences: 3 })], {
        draws: 5,
        replacement: true,
      }),
    ]
    const { state, events } = resolveTick(stateAt(10), pools, new StubRng([]))

    expect(triggeredIds(events)).toEqual(["sect_mission", "sect_mission", "sect_mission"])
    expect(state.eventHistory.occurrences["sect_mission"]?.count).toBe(3)
  })

  it("Test 11：同 Pool 内 flag 解锁立即可见（A set flag，B 依赖 flag.exists）", () => {
    const pools = [
      pool(
        "chain",
        10,
        [
          event("gain_method", { effects: [{ type: "flag.set", key: "has_method" }] }),
          event("use_method", { conditions: [{ type: "flag.exists", key: "has_method" }] }),
        ],
        { draws: 2, replacement: false },
      ),
    ]
    const { state, events } = resolveTick(stateAt(10), pools, new StubRng([0.5, 0.0, 0.0]))

    expect(triggeredIds(events)).toEqual(["gain_method", "use_method"])
    expect(state.flags["has_method"]).toBe(true)
  })

  it("Test 12：Cross-pool ⇒ Pool B 在同一 tick 看到 Pool A 刚写入的 History / flag", () => {
    const followerPool: LifeEventPoolDefinition = {
      id: "follower",
      order: 20,
      conditions: [
        { type: "event.occurred", eventId: "云游老道" },
        { type: "flag.exists", key: "遇见云游老道" },
      ],
      selection: { draws: 1 },
      events: [event("老道传法")],
    }
    const pools = [
      pool("first", 10, [
        event("云游老道", { effects: [{ type: "flag.set", key: "遇见云游老道" }] }),
      ]),
      followerPool,
    ]
    const { state, events } = resolveTick(stateAt(10), pools, new StubRng([]))

    expect(triggeredIds(events)).toEqual(["云游老道", "老道传法"])
    expect(state.eventHistory.occurrences["云游老道"]?.count).toBe(1)
    expect(state.flags["遇见云游老道"]).toBe(true)
  })

  it("Test 13：含 history / flags 的完整链路 deterministic（同 seed 两次完全一致）", () => {
    const pools = [
      pool(
        "chain",
        10,
        [
          event("gain_method", {
            maxOccurrences: 1,
            effects: [{ type: "flag.set", key: "has_method" }],
          }),
          event("use_method", {
            conditions: [{ type: "flag.exists", key: "has_method" }],
            cooldown: 2,
          }),
        ],
        { draws: 2 },
      ),
    ]
    const runA = resolveTick(stateAt(10), pools, new SeededRandom(31))
    const runB = resolveTick(stateAt(10), pools, new SeededRandom(31))

    expect(runA.events).toEqual(runB.events)
    expect(runA.state).toEqual(runB.state)
    expect(runA.state.eventHistory).toEqual(runB.state.eventHistory)
    expect(runA.state.flags).toEqual(runB.state.flags)
  })
})

describe("resolveTick 终局中断（v0.5 character.died）", () => {
  /** 与生产 终局 池同构的测试池：order 0 + 两个生命条件 */
  function terminalPool(
    events: readonly LifeEventDefinition[],
    selection: Partial<LifeEventPoolDefinition["selection"]> = {},
  ): LifeEventPoolDefinition {
    return {
      id: "终局",
      order: 0,
      conditions: [
        { type: "life.alive" },
        { type: "life.lifespan_reached" },
      ],
      selection: { draws: 1, triggerChance: 1, replacement: false, ...selection },
      events,
    }
  }

  const oldAgeDeath: LifeEventDefinition = {
    id: "寿终正寝",
    conditions: [],
    weight: 1,
    maxOccurrences: 1,
    effects: [{ type: "character.die", cause: "寿尽" }],
  }

  function stateAtLife(age: number, lifespan: number): GameState {
    const base = createInitialState({ world: createTestWorld(), seed: 1, innate: createTestInnateProfile(), naturalLifespan: lifespan })
    return {
      ...base,
      time: { year: age },
      player: { ...base.player, age },
    }
  }

  it("寿尽 tick：事件流严格为 triggered → character.died，terminated=true，state 落地死亡", () => {
    const rng = new StubRng([0.5, 0.5])
    const { state, events, terminated } = resolveTick(
      stateAtLife(80, 80),
      [terminalPool([oldAgeDeath])],
      rng,
    )

    expect(events).toEqual([
      { type: "life_event.triggered", eventId: "寿终正寝" },
      { type: "character.died", characterId: "player", cause: "寿尽", age: 80, atYear: 80 },
    ])
    expect(terminated).toBe(true)
    expect(state.player.life.status).toBe("dead")
    expect(state.player.life.death).toEqual({ cause: "寿尽", age: 80, atYear: 80 })
  })

  it("死亡优先于所有其他 Pool，与数组原始顺序无关（终局池放数组末位）", () => {
    const pools = [
      pool("日常", 30, [event("平淡的一天")]),
      pool("修炼", 20, [event("潜心修炼")]),
      terminalPool([oldAgeDeath]),
    ]
    const { events, terminated } = resolveTick(stateAtLife(80, 80), pools, new StubRng([0.5, 0.5]))

    expect(triggeredIds(events)).toEqual(["寿终正寝"])
    expect(terminated).toBe(true)
  })

  it("死亡后不执行该事件剩余 Effect（die 之后的 cultivation.add 不出现）", () => {
    const deathWithTrailing: LifeEventDefinition = {
      ...oldAgeDeath,
      effects: [
        { type: "character.die", cause: "寿尽" },
        { type: "cultivation.add", amount: 999 },
      ],
    }
    const { state, events } = resolveTick(
      stateAtLife(80, 80),
      [terminalPool([deathWithTrailing])],
      new StubRng([0.5, 0.5]),
    )

    expect(events).toEqual([
      { type: "life_event.triggered", eventId: "寿终正寝" },
      { type: "character.died", characterId: "player", cause: "寿尽", age: 80, atYear: 80 },
    ])
    expect(state.player.cultivation.exp).toBe(0)
  })

  it("死亡后不继续当前 Pool 的剩余 draws（draws=3 + replacement=true 仍只 1 次）", () => {
    const rng = new StubRng([0.5, 0.5, 0.5, 0.5, 0.5, 0.5])
    const { events } = resolveTick(
      stateAtLife(80, 80),
      [terminalPool([oldAgeDeath], { draws: 3, replacement: true })],
      rng,
    )

    expect(triggeredIds(events)).toEqual(["寿终正寝"])
    expect(rng.consumed).toBe(2) // chance roll + 单次 draw，死亡即止
  })

  it("死亡 Outcome 后停止当前 Pool 剩余 draws 与后续 Pools，且不重复 apply", () => {
    const deathOutcome: LifeEventDefinition = {
      id: "fatal_branch",
      conditions: [],
      weight: 1,
      outcomes: [{
        id: "death",
        conditions: [],
        effects: [
          { type: "character.die", cause: "寿尽" },
          { type: "cultivation.add", amount: 999 },
        ],
      }],
    }
    const pools = [
      pool("fatal", 10, [deathOutcome], { draws: 3, replacement: true }),
      pool("later", 20, [event("must_not_run")]),
    ]
    const rng = new StubRng([0.5, 0.5, 0.5, 0.5])
    const result = resolveTick(stateAt(20), pools, rng)

    expect(result.events).toEqual([
      { type: "life_event.triggered", eventId: "fatal_branch" },
      { type: "life_event.outcome_resolved", eventId: "fatal_branch", outcomeId: "death" },
      { type: "character.died", characterId: "player", cause: "寿尽", age: 20, atYear: 20 },
    ])
    expect(result.state.eventHistory.occurrences["fatal_branch"]?.count).toBe(1)
    expect(result.state.player.cultivation.exp).toBe(0)
    expect(result.terminated).toBe(true)
    expect(rng.consumed).toBe(2)
  })

  it("未寿尽年份 terminal Pool 条件短路，零 RNG 消耗", () => {
    const rng = new StubRng([0.5, 0.5])
    const { events, terminated } = resolveTick(
      stateAtLife(79, 80),
      [terminalPool([oldAgeDeath])],
      rng,
    )

    expect(events).toEqual([])
    expect(terminated).toBe(false)
    expect(rng.consumed).toBe(0)
  })

  it("寿尽年 terminal-only Pool 恰好消耗两次 RNG（chance roll + 单候选抽取）", () => {
    const rng = new StubRng([0.5, 0.5, 0.5, 0.5])
    resolveTick(stateAtLife(80, 80), [terminalPool([oldAgeDeath])], rng)
    expect(rng.consumed).toBe(2)
  })

  it("终局路径不改入参（冻结 state 与 pools）", () => {
    const frozenState = deepFreeze(stateAtLife(80, 80))
    const frozenPools = deepFreeze([terminalPool([oldAgeDeath])])

    expect(() => resolveTick(frozenState, frozenPools, new StubRng([0.5, 0.5]))).not.toThrow()
    expect(frozenState.player.life.status).toBe("alive")
    expect(frozenState.player.life.death).toBeNull()
    expect(frozenState.eventHistory.occurrences["寿终正寝"]).toBeUndefined()
    expect(frozenPools[0]?.order).toBe(0)
  })
})
