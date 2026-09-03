import { describe, expect, it } from "vitest"
import { LIFE_EVENT_POOLS } from "./life-events.ts"
import { isLifeEventEligible, selectOne } from "../systems/life-events/LifeEventScheduler.ts"
import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"
import { createInitialState } from "../engine/GameState.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import type { RandomSource } from "../engine/rng/RandomSource.ts"
import type { LifeEventDefinition } from "../systems/life-events/LifeEventDefinition.ts"
import { TECHNIQUE_TABLE } from "./techniques.ts"
import { createTestWorld } from "../testing/worldFixtures.ts"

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
  if (pool === undefined) {
    throw new Error(`测试数据缺少 Pool：${poolId}`)
  }
  const event = pool.events.find((candidate) => candidate.id === eventId)
  if (event === undefined) {
    throw new Error(`测试数据缺少 LifeEvent：${poolId}/${eventId}`)
  }
  return event
}

function directEffectsOf(poolId: string, eventId: string) {
  const event = findEvent(poolId, eventId)
  if (event.effects === undefined) {
    throw new Error(`测试期望直接 effects 事件：${poolId}/${eventId}`)
  }
  return event.effects
}

function outcomesOf(poolId: string, eventId: string) {
  const event = findEvent(poolId, eventId)
  if (event.outcomes === undefined) {
    throw new Error(`测试期望 outcomes 分支事件：${poolId}/${eventId}`)
  }
  return event.outcomes
}

/** age 可调、主修功法可控的测试状态（intelligence 由 fixture 默认提供） */
function stateWith(hasTechnique: boolean, age: number) {
  const base = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
  return {
    ...base,
    time: { year: age },
    player: {
      ...base.player,
      age,
      life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null },
      acquired: hasTechnique
        ? {
            ...base.player.acquired,
            techniques: {
              knownTechniqueIds: ["厚土培元功"],
              activeTechniqueId: "厚土培元功",
            },
          }
        : base.player.acquired,
    },
  }
}

describe("偶有所悟数据链路（v0.6；v0.15 功法条件化）", () => {
  it("attribute.at_least 条件位于 age 与主修功法之后，参数为 intelligence 10 / 0.15", () => {
    const event = findEvent("修炼", "偶有所悟")
    expect(event.conditions).toEqual([
      { type: "age.at_least", value: 10 },
      { type: "technique.active" },
      { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
    ])
  })

  it("既有数值保持不变：weight 20 / cooldown 3 / cultivation.add 20", () => {
    const event = findEvent("修炼", "偶有所悟")
    expect(event.weight).toBe(20)
    expect(event.cooldown).toBe(3)
    expect(directEffectsOf("修炼", "偶有所悟")).toEqual([
      { type: "cultivation.add", amount: 20 },
    ])
  })

  it("年龄条件不满足 ⇒ 智力判定不执行、零 RNG 消耗（真实数据 + selectOne）", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "修炼")
    const rng = new CountingRng([])
    // age=5：age.at_least(10) 先失败，三条事件都不该走到 attribute 判定
    const picked = selectOne(stateWith(true, 5), pool!, new Set(), rng)
    expect(picked).toBeNull()
    expect(rng.nextCalls).toBe(0)
  })

  it("无主修功法 ⇒ 智力判定不执行、零 RNG 消耗", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "修炼")
    const rng = new CountingRng([])
    // age=20 但未获功法：technique.active 失败先短路，attribute 判定不执行
    const picked = selectOne(stateWith(false, 20), pool!, new Set(), rng)
    expect(picked).toBeNull()
    expect(rng.nextCalls).toBe(0)
  })

  it("年龄与功法满足 ⇒ 智力判定恰好一次 + weightedPick 一次（roll=0.5 通过）", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "修炼")
    const rng = new CountingRng([0.5, 0.0])
    // fixture intelligence=10，roll=0.5 ⇒ disturbance=0 ⇒ effective 10 >= 10 通过
    const picked = selectOne(stateWith(true, 20), pool!, new Set(), rng)
    expect(picked).toBeDefined()
    // 潜心修炼确定性通过（0 RNG）；偶有所悟属性判定 1 次 + 抽取 1 次
    expect(rng.nextCalls).toBe(2)
  })
})

describe("v0.15 老道传法：按主灵根自动传授对应功法", () => {
  it("五种主灵根各有一条 Outcome 映射到五行一致的凡品功法", () => {
    const outcomes = outcomesOf("修炼", "老道传法")
    expect(outcomes).toHaveLength(5)
    const fallback = outcomes[outcomes.length - 1]
    if (fallback === undefined) {
      throw new Error("老道传法 Outcome 缺末位 fallback")
    }
    const byConditionElement = new Map(
      outcomes
        .filter((outcome) => outcome.conditions.length > 0)
        .map((outcome) => {
          const condition = outcome.conditions[0]
          if (condition?.type !== "innate.main_root_is") {
            throw new Error(`期望首条件为 innate.main_root_is，实际 ${String(condition)}`)
          }
          return [condition.element, outcome] as const
        }),
    )
    // 四个显式分支 + 末位无条件 fallback（水灵根）
    expect(byConditionElement.size).toBe(4)
    for (const [element, techniqueId] of Object.entries(
      TECHNIQUE_TABLE.mainRootTechniqueByElement,
    ) as Array<[keyof typeof TECHNIQUE_TABLE.mainRootTechniqueByElement, string]>) {
      const outcome = byConditionElement.get(element) ?? fallback
      expect(outcome.effects[0]).toEqual({ type: "technique.learn", techniqueId })
      // 效果顺序固定：先学功法，再结算同事件修为
      expect(outcome.effects[1]).toEqual({ type: "cultivation.add", amount: 20 })
    }
    // 末位 fallback 是水灵根分支（无条件 ⇒ 水主灵根落入）
    expect(fallback.conditions).toEqual([])
    expect(fallback.effects[0]).toEqual({
      type: "technique.learn",
      techniqueId: TECHNIQUE_TABLE.mainRootTechniqueByElement["水"],
    })
  })

  it("老道传法条件：云游老道发生过 + 当前无主修功法，maxOccurrences 1", () => {
    const event = findEvent("修炼", "老道传法")
    expect(event.conditions).toEqual([
      { type: "event.occurred", eventId: "云游老道" },
      { type: "technique.none" },
    ])
    expect(event.maxOccurrences).toBe(1)
    expect(event.weight).toBe(100)
  })

  it("生产数据不再引用「掌握基础修炼法」flag（单一真相来源）", () => {
    const serialized = JSON.stringify(LIFE_EVENT_POOLS)
    expect(serialized).not.toContain("掌握基础修炼法")
  })
})

describe("v0.7 生产 LifeEvent Outcome 配置", () => {
  it.each([
    {
      poolId: "日常",
      eventId: "杂役磨砺",
      attribute: "constitution",
      successId: "坚持磨炼",
      successEffects: [
        { type: "cultivation.add", amount: 3 },
        { type: "resource.change", resource: "灵石", amount: 4 },
        { type: "resource.change", resource: "气血", amount: -4 },
      ],
      fallbackId: "勉强完成",
      fallbackEffects: [
        { type: "cultivation.add", amount: 1 },
        { type: "resource.change", resource: "灵石", amount: 2 },
        { type: "resource.change", resource: "气血", amount: -6 },
      ],
    },
    {
      poolId: "奇遇",
      eventId: "古迹奇遇",
      attribute: "luck",
      successId: "获得传承",
      successEffects: [
        { type: "cultivation.add", amount: 45 },
        { type: "resource.change", resource: "声望", amount: 20 },
      ],
      fallbackId: "只得残篇",
      fallbackEffects: [
        { type: "cultivation.add", amount: 15 },
        { type: "resource.change", resource: "声望", amount: 5 },
      ],
    },
    {
      poolId: "奇遇",
      eventId: "萍水相逢",
      attribute: "charisma",
      successId: "得到指点",
      successEffects: [{ type: "cultivation.add", amount: 8 }],
      fallbackId: "擦肩而过",
      fallbackEffects: [{ type: "cultivation.add", amount: 2 }],
    },
    {
      poolId: "修炼",
      eventId: "潜心修炼",
      attribute: "willpower",
      successId: "心无旁骛",
      successEffects: [{ type: "cultivation.add", amount: 14 }],
      fallbackId: "心神不宁",
      fallbackEffects: [{ type: "cultivation.add", amount: 6 }],
    },
  ] as const)(
    "$poolId/$eventId 使用 $attribute 属性成功分支与无条件 fallback",
    ({ poolId, eventId, attribute, successId, successEffects, fallbackId, fallbackEffects }) => {
      const event = findEvent(poolId, eventId)
      const outcomes = outcomesOf(poolId, eventId)

      expect(event.effects).toBeUndefined()
      expect(outcomes).toEqual([
        {
          id: successId,
          conditions: [{
            type: "attribute.at_least",
            attribute,
            value: 10,
            disturbanceRate: 0.15,
          }],
          effects: successEffects,
        },
        {
          id: fallbackId,
          conditions: [],
          effects: fallbackEffects,
        },
      ])
    },
  )

  it("古迹奇遇与潜心修炼保留既有候选资格和权重", () => {
    expect(findEvent("奇遇", "古迹奇遇")).toMatchObject({
      conditions: [{ type: "age.at_least", value: 10 }],
      weight: 30,
    })
    expect(findEvent("修炼", "潜心修炼")).toMatchObject({
      conditions: [
        { type: "age.at_least", value: 10 },
        { type: "technique.active" },
      ],
      weight: 80,
    })
  })

  it("其余四条生产事件继续使用直接 effects，偶有所悟候选智力判定不迁移", () => {
    for (const [poolId, eventId] of [
      ["终局", "寿终正寝"],
      ["修炼", "偶有所悟"],
      ["日常", "平淡的一天"],
      ["奇遇", "云游老道"],
    ] as const) {
      const event = findEvent(poolId, eventId)
      expect(event.effects).toBeDefined()
      expect(event.outcomes).toBeUndefined()
    }
    expect(findEvent("修炼", "偶有所悟").conditions).toContainEqual({
      type: "attribute.at_least",
      attribute: "intelligence",
      value: 10,
      disturbanceRate: 0.15,
    })
  })
})

/** 资源可调的测试状态：在 stateWith 基础上部分覆盖 acquired.resources */
function stateWithResources(
  hasTechnique: boolean,
  age: number,
  resources: Partial<{ 气血: number; 灵石: number; 声望: number }>,
) {
  const base = stateWith(hasTechnique, age)
  return {
    ...base,
    player: {
      ...base.player,
      acquired: {
        ...base.player.acquired,
        resources: { ...base.player.acquired.resources, ...resources },
      },
    },
  }
}

describe("v0.9 后天资源因果链配置", () => {
  it("静养生息：气血 ≤60 才 eligible，恢复 +15，cooldown 2 / weight 50", () => {
    const event = findEvent("日常", "静养生息")
    expect(event.conditions).toEqual([
      { type: "resource.at_most", resource: "气血", value: 60 },
    ])
    expect(event.cooldown).toBe(2)
    expect(event.weight).toBe(50)
    expect(directEffectsOf("日常", "静养生息")).toEqual([
      { type: "resource.change", resource: "气血", amount: 15 },
    ])
  })

  it("坊市购药：主修功法 + 灵石 ≥20，消耗 20 灵石换 15 修为，cooldown 3 / weight 40", () => {
    const event = findEvent("日常", "坊市购药")
    expect(event.conditions).toEqual([
      { type: "technique.active" },
      { type: "resource.at_least", resource: "灵石", value: 20 },
    ])
    expect(event.cooldown).toBe(3)
    expect(event.weight).toBe(40)
    expect(directEffectsOf("日常", "坊市购药")).toEqual([
      { type: "resource.change", resource: "灵石", amount: -20 },
      { type: "cultivation.add", amount: 15 },
    ])
  })

  it("同道指点：声望 ≥50 获得 12 修为，cooldown 3 / weight 30", () => {
    const event = findEvent("修炼", "同道指点")
    expect(event.conditions).toEqual([
      { type: "resource.at_least", resource: "声望", value: 50 },
    ])
    expect(event.cooldown).toBe(3)
    expect(event.weight).toBe(30)
    expect(directEffectsOf("修炼", "同道指点")).toEqual([
      { type: "cultivation.add", amount: 12 },
    ])
  })

  it("resource 条件边界：at_most 在 60 恰好通过、61 不通过；at_least 在 20 恰好通过、19 不通过", () => {
    const rest = findEvent("日常", "静养生息")
    const market = findEvent("日常", "坊市购药")
    const rng = new CountingRng([])

    expect(
      isLifeEventEligible(stateWithResources(false, 20, { 气血: 60 }), rest, rng),
    ).toBe(true)
    expect(
      isLifeEventEligible(stateWithResources(false, 20, { 气血: 61 }), rest, rng),
    ).toBe(false)
    expect(
      isLifeEventEligible(
        stateWithResources(true, 20, { 灵石: 20 }),
        market,
        rng,
      ),
    ).toBe(true)
    expect(
      isLifeEventEligible(
        stateWithResources(true, 20, { 灵石: 19 }),
        market,
        rng,
      ),
    ).toBe(false)
    // resource 条件全程零 RNG 消耗
    expect(rng.nextCalls).toBe(0)
  })

  it("resource 条件资格检查零 RNG：气血充沛时静养生息仍不烧随机数", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "日常")
    const rng = new CountingRng([])
    // 气血 100 / 无功法：静养生息与坊市购药都不可入池，
    // 平淡的一天与杂役磨砺无随机条件 ⇒ selectOne 只消耗 weightedPick 一次
    const picked = selectOne(stateWithResources(false, 20, { 气血: 100 }), pool!, new Set(), rng)
    expect(picked).toBeDefined()
    expect(rng.nextCalls).toBe(1)
  })
})

describe("cultivation.add 基础值锁定（v0.14；v0.15 老道传法迁移至 Outcome）", () => {
  it("全部修为基础值保持数据表声明值（倍率只在结算边界应用，数据表不动）", () => {
    expect(collectCultivationBaseAmounts(LIFE_EVENT_POOLS)).toEqual([
      "老道传法:20",
      "老道传法:20",
      "老道传法:20",
      "老道传法:20",
      "老道传法:20",
      "潜心修炼:14",
      "潜心修炼:6",
      "偶有所悟:20",
      "同道指点:12",
      "杂役磨砺:3",
      "杂役磨砺:1",
      "坊市购药:15",
      "古迹奇遇:45",
      "古迹奇遇:15",
      "萍水相逢:8",
      "萍水相逢:2",
    ])
  })
})

/** 声明顺序（pool → event → outcome → effect）收集全部 cultivation.add 基础值 */
function collectCultivationBaseAmounts(pools: readonly LifeEventPoolDefinition[]): string[] {
  const collected: string[] = []
  for (const pool of pools) {
    for (const event of pool.events) {
      const effects = event.outcomes === undefined
        ? event.effects
        : event.outcomes.flatMap((outcome) => outcome.effects)
      for (const effect of effects) {
        if (effect.type === "cultivation.add") {
          collected.push(`${event.id}:${effect.amount}`)
        }
      }
    }
  }
  return collected
}
