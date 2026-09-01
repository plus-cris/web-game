import { describe, expect, it } from "vitest"
import { LIFE_EVENT_POOLS } from "./life-events.ts"
import { selectOne } from "../systems/life-events/LifeEventScheduler.ts"
import { createInitialState } from "../engine/GameState.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import type { RandomSource } from "../engine/rng/RandomSource.ts"
import type { LifeEventDefinition } from "../systems/life-events/LifeEventDefinition.ts"

/** 可计数、可预置序列的桩 RNG */
class CountingRng implements RandomSource {
  nextCalls = 0
  constructor(private readonly values: number[]) {}
  next(): number {
    this.nextCalls++
    const value = this.values.shift()
    return value ?? 0
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }
  chance(probability: number): boolean {
    return this.next() < probability
  }
}

function findEvent(poolId: string, eventId: string): LifeEventDefinition {
  const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === poolId)
  expect(pool).toBeDefined()
  const event = pool?.events.find((candidate) => candidate.id === eventId)
  expect(event).toBeDefined()
  return event as LifeEventDefinition
}

/** age 可调、功法 flag 可控的测试状态（intelligence 由 fixture 默认提供） */
function stateWith(flags: Record<string, boolean>, age: number) {
  const base = createInitialState({ seed: 1, innate: createTestInnateProfile() })
  return {
    ...base,
    time: { year: age },
    flags,
    player: {
      ...base.player,
      age,
      life: { status: "alive" as const, lifespan: 80, death: null },
    },
  }
}

describe("cultivation_insight 数据链路（v0.6）", () => {
  it("attribute.at_least 条件位于 age 与功法 flag 之后，参数为 intelligence 10 / 0.15", () => {
    const event = findEvent("cultivation", "cultivation_insight")
    expect(event.conditions).toEqual([
      { type: "age.at_least", value: 10 },
      { type: "flag.exists", key: "has_basic_cultivation_method" },
      { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
    ])
  })

  it("既有数值保持不变：weight 20 / cooldown 3 / cultivation.add 20", () => {
    const event = findEvent("cultivation", "cultivation_insight")
    expect(event.weight).toBe(20)
    expect(event.cooldown).toBe(3)
    expect(event.effects).toEqual([{ type: "cultivation.add", amount: 20 }])
  })

  it("年龄条件不满足 ⇒ 智力判定不执行、零 RNG 消耗（真实数据 + selectOne）", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "cultivation")
    const rng = new CountingRng([])
    // age=5：age.at_least(10) 先失败，三条事件都不该走到 attribute 判定
    const picked = selectOne(stateWith({ has_basic_cultivation_method: true }, 5), pool!, new Set(), rng)
    expect(picked).toBeNull()
    expect(rng.nextCalls).toBe(0)
  })

  it("功法 flag 不满足 ⇒ 智力判定不执行、零 RNG 消耗", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "cultivation")
    const rng = new CountingRng([])
    // age=20 但未获功法：flag.exists 失败先短路，attribute 判定不执行
    const picked = selectOne(stateWith({}, 20), pool!, new Set(), rng)
    expect(picked).toBeNull()
    expect(rng.nextCalls).toBe(0)
  })

  it("年龄与功法满足 ⇒ 智力判定恰好一次 + weightedPick 一次（roll=0.5 通过）", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "cultivation")
    const rng = new CountingRng([0.5, 0.0])
    // fixture intelligence=10，roll=0.5 ⇒ disturbance=0 ⇒ effective 10 >= 10 通过
    const picked = selectOne(
      stateWith({ has_basic_cultivation_method: true }, 20),
      pool!,
      new Set(),
      rng,
    )
    expect(picked).toBeDefined()
    // basic_cultivation 确定性通过（0 RNG）；insight 属性判定 1 次 + 抽取 1 次
    expect(rng.nextCalls).toBe(2)
  })
})
