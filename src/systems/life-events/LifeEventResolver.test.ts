import { describe, expect, it } from "vitest"
import { createInitialState } from "../../engine/GameState.ts"
import type { GameState } from "../../engine/GameState.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { settleCultivationGain } from "../../engine/cultivation/settleCultivationGain.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import { deriveGlobalModifiers } from "../cultivation/globalModifiers.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import type { LifeEventDefinition, LifeEventOutcome } from "./LifeEventDefinition.ts"
import { resolveLifeEvent } from "./LifeEventResolver.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"

class CountingRng implements RandomSource {
  nextCalls = 0
  intCalls = 0
  chanceCalls = 0
  private index = 0

  constructor(private readonly values: readonly number[]) {}

  next(): number {
    this.nextCalls++
    const value = this.values[this.index]
    this.index++
    return value ?? 0
  }

  int(min: number, _max: number): number {
    this.intCalls++
    return min
  }

  chance(_probability: number): boolean {
    this.chanceCalls++
    return false
  }
}

function stateWithConstitution(constitution: number): GameState {
  const innate = createTestInnateProfile({
    attributes: {
      constitution,
      intelligence: 10,
      willpower: 10,
      charisma: 10,
      luck: 10,
    },
  })
  const base = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate })
  return { ...base, time: { year: 20 }, player: { ...base.player, age: 20 } }
}

function directEvent(
  effects: Extract<LifeEventDefinition, { effects: readonly unknown[] }>["effects"],
): LifeEventDefinition {
  return { id: "direct", conditions: [], weight: 1, effects }
}

function branchedEvent(outcomes: readonly LifeEventOutcome[]): LifeEventDefinition {
  return { id: "branched", conditions: [], weight: 1, outcomes }
}

const constitutionCheck = {
  type: "attribute.at_least",
  attribute: "constitution",
  value: 10,
  disturbanceRate: 0.15,
} as const

describe("resolveLifeEvent 直接 effects 兼容", () => {
  it("triggered 立即落地，Effects 按声明顺序产生并落地", () => {
    const input = deepFreeze(stateWithConstitution(10))
    const rng = new CountingRng([])
    const result = resolveLifeEvent(input, directEvent([
      { type: "cultivation.add", amount: 2 },
      { type: "flag.set", key: "trained" },
    ]), rng)

    expect(result.events).toEqual([
      { type: "life_event.triggered", eventId: "direct" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 2, multiplierBps: 10000, amount: 2 },
      { type: "flag.set", key: "trained" },
    ])
    expect(result.state.player.cultivation.exp).toBe(2)
    expect(result.state.flags["trained"]).toBe(true)
    expect(result.state.eventHistory.occurrences["direct"]?.count).toBe(1)
    expect(result.terminated).toBe(false)
    expect(input.player.cultivation.exp).toBe(0)
  })

  it("直接 effects（包括 effects: []）在解析阶段消耗 0 RNG", () => {
    for (const effects of [[], [{ type: "cultivation.add", amount: 1 }]] as const) {
      const rng = new CountingRng([0.5])
      resolveLifeEvent(stateWithConstitution(10), directEvent(effects), rng)
      expect({ next: rng.nextCalls, chance: rng.chanceCalls, int: rng.intCalls }).toEqual({
        next: 0,
        chance: 0,
        int: 0,
      })
    }
  })
})

describe("resolveLifeEvent 自动 Outcome", () => {
  it("Outcome Conditions 读取 triggered 已落地后的最新 state", () => {
    const result = resolveLifeEvent(stateWithConstitution(10), branchedEvent([
      {
        id: "sees_trigger",
        conditions: [{ type: "event.occurred", eventId: "branched" }],
        effects: [{ type: "cultivation.add", amount: 3 }],
      },
      { id: "fallback", conditions: [], effects: [] },
    ]), new CountingRng([]))

    expect(result.events).toEqual([
      { type: "life_event.triggered", eventId: "branched" },
      { type: "life_event.outcome_resolved", eventId: "branched", outcomeId: "sees_trigger" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 3, multiplierBps: 10000, amount: 3 },
    ])
  })

  it("属性 Outcome 通过：记录 resolved 后只执行获胜 effects", () => {
    const rng = new CountingRng([0.5])
    const result = resolveLifeEvent(stateWithConstitution(10), branchedEvent([
      { id: "success", conditions: [constitutionCheck], effects: [{ type: "cultivation.add", amount: 14 }] },
      { id: "fallback", conditions: [], effects: [{ type: "cultivation.add", amount: 6 }] },
    ]), rng)

    expect(result.events).toEqual([
      { type: "life_event.triggered", eventId: "branched" },
      { type: "life_event.outcome_resolved", eventId: "branched", outcomeId: "success" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 14, multiplierBps: 10000, amount: 14 },
    ])
    expect(result.state.player.cultivation.exp).toBe(14)
    expect(rng.nextCalls).toBe(1)
  })

  it("属性 Outcome 失败后无条件 fallback 生效，fallback 消耗 0 RNG", () => {
    const rng = new CountingRng([0.5])
    const result = resolveLifeEvent(stateWithConstitution(1), branchedEvent([
      { id: "success", conditions: [constitutionCheck], effects: [] },
      { id: "fallback", conditions: [], effects: [{ type: "cultivation.add", amount: 6 }] },
    ]), rng)

    expect(result.events.map((event) => event.type)).toEqual([
      "life_event.triggered",
      "life_event.outcome_resolved",
      "cultivation.gained",
    ])
    expect(result.events[1]).toMatchObject({ outcomeId: "fallback" })
    expect(result.state.player.cultivation.exp).toBe(6)
    expect(rng.nextCalls).toBe(1)
  })

  it("前一个 Outcome 通过后立即短路，后续随机 Outcome 不检查", () => {
    const rng = new CountingRng([0.5, 0.5])
    const result = resolveLifeEvent(stateWithConstitution(10), branchedEvent([
      { id: "first", conditions: [constitutionCheck], effects: [] },
      { id: "second", conditions: [constitutionCheck], effects: [] },
      { id: "fallback", conditions: [], effects: [] },
    ]), rng)

    expect(result.events[1]).toMatchObject({ outcomeId: "first" })
    expect(rng.nextCalls).toBe(1)
  })

  it("前一个 Outcome 失败、第二个通过：只消费实际执行到的两个随机条件", () => {
    const first = { ...constitutionCheck, value: 20 }
    const rng = new CountingRng([0.5, 0.5, 0.5])
    const result = resolveLifeEvent(stateWithConstitution(10), branchedEvent([
      { id: "first", conditions: [first], effects: [] },
      { id: "second", conditions: [constitutionCheck], effects: [] },
      { id: "fallback", conditions: [], effects: [] },
    ]), rng)

    expect(result.events[1]).toMatchObject({ outcomeId: "second" })
    expect(rng.nextCalls).toBe(2)
  })

  it("disturbanceRate=0 仍消费一次；resolved 本身不调用 chance/int/weightedPick", () => {
    const rng = new CountingRng([0.5])
    resolveLifeEvent(stateWithConstitution(10), branchedEvent([
      {
        id: "zero_rate",
        conditions: [{ ...constitutionCheck, disturbanceRate: 0 }],
        effects: [],
      },
      { id: "fallback", conditions: [], effects: [] },
    ]), rng)

    expect({ next: rng.nextCalls, chance: rng.chanceCalls, int: rng.intCalls }).toEqual({
      next: 1,
      chance: 0,
      int: 0,
    })
  })

  it("非法配置运行时无 Outcome 匹配时 fail fast，且不修改输入 state", () => {
    const input = deepFreeze(stateWithConstitution(10))
    const definition = branchedEvent([
      { id: "impossible", conditions: [{ type: "age.at_least", value: 99 }], effects: [] },
    ])

    expect(() => resolveLifeEvent(input, definition, new CountingRng([]))).toThrowError(
      new RangeError('LifeEvent "branched" 没有匹配的 Outcome'),
    )
    expect(input.eventHistory.occurrences["branched"]).toBeUndefined()
  })

  it("Outcome Effects 顺序落地，后一个 Effect 使用前一个落地后的 state", () => {
    const result = resolveLifeEvent(stateWithConstitution(10), branchedEvent([
      {
        id: "sequence",
        conditions: [],
        effects: [
          { type: "flag.set", key: "temporary" },
          { type: "cultivation.add", amount: 2 },
          { type: "flag.unset", key: "temporary" },
        ],
      },
    ]), new CountingRng([]))

    expect(result.events).toEqual([
      { type: "life_event.triggered", eventId: "branched" },
      { type: "life_event.outcome_resolved", eventId: "branched", outcomeId: "sequence" },
      { type: "flag.set", key: "temporary" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 2, multiplierBps: 10000, amount: 2 },
      { type: "flag.unset", key: "temporary" },
    ])
    expect(result.state.flags["temporary"]).toBe(false)
    expect(result.state.player.cultivation.exp).toBe(2)
  })

  it("Outcome 中 character.die 落地后立即终止，不产生剩余 DomainEvent 或 RNG", () => {
    const rng = new CountingRng([])
    const result = resolveLifeEvent(stateWithConstitution(10), branchedEvent([
      {
        id: "death",
        conditions: [],
        effects: [
          { type: "character.die", cause: "寿尽" },
          { type: "cultivation.add", amount: 999 },
        ],
      },
    ]), rng)

    expect(result.events).toEqual([
      { type: "life_event.triggered", eventId: "branched" },
      { type: "life_event.outcome_resolved", eventId: "branched", outcomeId: "death" },
      { type: "character.died", characterId: "player", cause: "寿尽", age: 20, atYear: 20 },
    ])
    expect(result.state.player.life.status).toBe("dead")
    expect(result.state.player.cultivation.exp).toBe(0)
    expect(result.terminated).toBe(true)
    expect(rng.nextCalls).toBe(0)
  })
})

describe("resolveLifeEvent 修为获取倍率（v0.14）", () => {
  it("options.modifiers 注入快照：cultivation.add 按倍率结算（20 × 20000 BPS = 40）", () => {
    const result = resolveLifeEvent(
      stateWithConstitution(10),
      directEvent([{ type: "cultivation.add", amount: 20 }]),
      new CountingRng([]),
      {
        resources: RESOURCE_CONFIG,
        modifiers: {
          cultivationGain: {
            techniqueId: null,
            techniqueElement: null,
            techniqueGrade: null,
            techniqueSpeedBonusBps: 0,
            multiplierBps: 20000,
            speedCapBps: 20000,
          },
        },
      },
    )

    expect(result.events).toEqual([
      { type: "life_event.triggered", eventId: "direct" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 20, multiplierBps: 20000, amount: 40 },
    ])
    expect(result.state.player.cultivation.exp).toBe(40)
  })

  it("modifiers: {} ⇒ 派生口径生效，multiplierBps 与 deriveGlobalModifiers(state) 一致", () => {
    // v0.15：无功法 state 派生为中性 10000，测不出派生路径——预置主修功法
    const base = stateWithConstitution(10)
    const state: GameState = {
      ...base,
      player: {
        ...base.player,
        acquired: {
          ...base.player.acquired,
          techniques: {
            knownTechniqueIds: ["厚土培元功"],
            activeTechniqueId: "厚土培元功",
          },
        },
      },
    }
    const result = resolveLifeEvent(
      state,
      directEvent([{ type: "cultivation.add", amount: 45 }]),
      new CountingRng([]),
      { resources: RESOURCE_CONFIG, modifiers: {} },
    )

    const derived = deriveGlobalModifiers(state)
    expect(derived.cultivationGain.multiplierBps).not.toBe(10000) // 确认非中性派生路径
    expect(result.events[1]).toMatchObject({
      type: "cultivation.gained",
      baseAmount: 45,
      multiplierBps: derived.cultivationGain.multiplierBps,
    })
    expect(result.state.player.cultivation.exp).toBe(
      settleCultivationGain({
        baseAmount: 45,
        multiplierBps: derived.cultivationGain.multiplierBps,
      }).amount,
    )
  })

  it("同一事件多个 cultivation.add：每个 Effect 结算一次，事件按顺序携带各自结算事实", () => {
    const result = resolveLifeEvent(
      stateWithConstitution(10),
      directEvent([
        { type: "cultivation.add", amount: 10 },
        { type: "cultivation.add", amount: 5 },
      ]),
      new CountingRng([]),
      {
        resources: RESOURCE_CONFIG,
        modifiers: {
          cultivationGain: {
            techniqueId: null,
            techniqueElement: null,
            techniqueGrade: null,
            techniqueSpeedBonusBps: 0,
            multiplierBps: 11320,
            speedCapBps: 11320,
          },
        },
      },
    )

    expect(result.events).toEqual([
      { type: "life_event.triggered", eventId: "direct" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 10, multiplierBps: 11320, amount: 11 },
      { type: "cultivation.gained", characterId: "player", baseAmount: 5, multiplierBps: 11320, amount: 6 },
    ])
    expect(result.state.player.cultivation.exp).toBe(17)
  })
})
