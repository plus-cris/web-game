import { describe, expect, it } from "vitest"
import { aggregateCharacterAttributes } from "./aggregateCharacterAttributes.ts"
import type { CharacterAttributeModifier, CharacterStatsConfig } from "../../engine/character/characterStats.types.ts"
import { CHARACTER_STATS_CONFIG } from "../../data/character-stats.ts"
import { createInitialState } from "../../engine/GameState.ts"
import type { GameState } from "../../engine/GameState.ts"
import { createTestAttributes, createTestInnateProfile } from "../../testing/characterFixtures.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"

/** 最小合法配置工厂：空 modifier + 下限 0 */
function statsConfig(
  modifiers: readonly CharacterAttributeModifier[] = [],
  attributeFloor = 0,
): CharacterStatsConfig {
  return { attributeFloor, modifiers }
}

function stateAtRealm(stage: string, phase: string | null): GameState {
  const state = createInitialState({ world: createTestWorld(),
    naturalLifespan: 80,
    seed: 1,
    innate: createTestInnateProfile({ attributes: createTestAttributes({ constitution: 12, luck: 7 }) }),
  })
  state.player.cultivation = { stage, phase, exp: 0 }
  return state
}

describe("aggregateCharacterAttributes：基础聚合（v0.11）", () => {
  it("无 modifier ⇒ 聚合结果等于先天五属性（数值与键序都一致）", () => {
    const innate = createTestAttributes({ constitution: 12, intelligence: 11, willpower: 10, charisma: 9, luck: 8 })
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 3, innate: createTestInnateProfile({ attributes: innate }) })

    const result = aggregateCharacterAttributes(state, statsConfig())

    expect(result.constitution).toBe(12)
    expect(result.intelligence).toBe(11)
    expect(result.willpower).toBe(10)
    expect(result.charisma).toBe(9)
    expect(result.luck).toBe(8)
    expect(result.contributions).toEqual([])
  })

  it("注入境界 modifier 后只影响声明过的属性（partial attributes）", () => {
    const state = stateAtRealm("炼气", null)
    const config = statsConfig([
      { sourceId: "realm:炼气", stage: "炼气", attributes: { constitution: 3, luck: -2 } },
    ])

    const result = aggregateCharacterAttributes(state, config)

    expect(result.constitution).toBe(15) // 12 + 3
    expect(result.luck).toBe(5) // 7 - 2
    // 未声明的属性原样保留先天值
    expect(result.intelligence).toBe(10)
    expect(result.willpower).toBe(10)
    expect(result.charisma).toBe(10)
    expect(result.contributions).toEqual([
      { sourceId: "realm:炼气", attribute: "constitution", amount: 3 },
      { sourceId: "realm:炼气", attribute: "luck", amount: -2 },
    ])
  })

  it("stage 不匹配的 modifier 不参与（凡人状态不吃炼气加值）", () => {
    const state = stateAtRealm("凡人", null)
    const config = statsConfig([{ sourceId: "realm:炼气", stage: "炼气", attributes: { constitution: 5 } }])

    expect(aggregateCharacterAttributes(state, config).constitution).toBe(12)
    expect(aggregateCharacterAttributes(state, config).contributions).toEqual([])
  })

  it("声明 phase 的 modifier 只在该小阶段生效；无 phase 境界（null）不命中", () => {
    const modifier: CharacterAttributeModifier = {
      sourceId: "realm:炼气:初期",
      stage: "炼气",
      phase: "初期",
      attributes: { willpower: 4 },
    }
    const config = statsConfig([modifier])

    expect(aggregateCharacterAttributes(stateAtRealm("炼气", "初期"), config).willpower).toBe(14)
    expect(aggregateCharacterAttributes(stateAtRealm("炼气", "中期"), config).willpower).toBe(10)
    expect(aggregateCharacterAttributes(stateAtRealm("炼气", null), config).willpower).toBe(10)
  })

  it("整 stage 与 phase 专属 modifier 可同时命中并叠加", () => {
    const config = statsConfig([
      { sourceId: "a:phase", stage: "炼气", phase: "初期", attributes: { intelligence: 2 } },
      { sourceId: "b:stage", stage: "炼气", attributes: { intelligence: 5 } },
    ])

    const result = aggregateCharacterAttributes(stateAtRealm("炼气", "初期"), config)
    expect(result.intelligence).toBe(17) // 10 + 2 + 5
    expect(result.contributions.map((entry) => entry.sourceId)).toEqual(["a:phase", "b:stage"])
  })
})

describe("aggregateCharacterAttributes：顺序与确定性", () => {
  const modifiers: readonly CharacterAttributeModifier[] = [
    { sourceId: "c-第三声明", stage: "凡人", attributes: { constitution: 1 } },
    { sourceId: "a-第一声明", stage: "凡人", attributes: { constitution: 10 } },
    { sourceId: "b-第二声明", stage: "凡人", attributes: { constitution: 100 } },
  ]

  it("多 modifier 按 sourceId 码点升序应用，与 data 表声明行序无关", () => {
    const state = stateAtRealm("凡人", null)
    const asDeclared = aggregateCharacterAttributes(state, statsConfig(modifiers))
    const reordered = aggregateCharacterAttributes(state, statsConfig([...modifiers].reverse()))

    // flat 加法交换律保证数值相同；contributions 顺序证明应用序稳定
    expect(asDeclared.constitution).toBe(123) // 12 + 1 + 10 + 100
    expect(reordered.contributions).toEqual(asDeclared.contributions)
    expect(asDeclared.contributions.map((entry) => entry.sourceId)).toEqual([
      "a-第一声明",
      "b-第二声明",
      "c-第三声明",
    ])
  })

  it("同一 modifier 内 contributions 按固定属性键序（与字面量键序无关）", () => {
    const state = stateAtRealm("凡人", null)
    const config = statsConfig([
      { sourceId: "s", stage: "凡人", attributes: { luck: 1, constitution: 2 } },
    ])

    const result = aggregateCharacterAttributes(state, config)
    expect(result.contributions.map((entry) => entry.attribute)).toEqual(["constitution", "luck"])
  })

  it("同输入两次调用 ⇒ 深相等结果（无 RNG、无隐藏状态）", () => {
    const state = stateAtRealm("炼气", "后期")
    const config = statsConfig([
      { sourceId: "x", stage: "炼气", attributes: { charisma: 2 } },
      { sourceId: "y", stage: "炼气", phase: "后期", attributes: { luck: 1 } },
    ])

    expect(aggregateCharacterAttributes(state, config)).toEqual(
      aggregateCharacterAttributes(state, config),
    )
  })
})

describe("aggregateCharacterAttributes：下限与整数契约", () => {
  it("负 modifier 拉破下限 ⇒ 先求和后截断到 attributeFloor", () => {
    const state = stateAtRealm("凡人", null)
    const config = statsConfig([
      { sourceId: "debuff", stage: "凡人", attributes: { luck: -99 } },
    ])

    expect(aggregateCharacterAttributes(state, config).luck).toBe(0)
  })

  it("attributeFloor 高于先天 + modifier 总和 ⇒ 下限胜出（下限语义）", () => {
    const state = stateAtRealm("凡人", null)
    const config = statsConfig([], 20)

    const result = aggregateCharacterAttributes(state, config)
    expect(result.constitution).toBe(20)
    expect(result.luck).toBe(20)
  })

  it("结果恒为安全整数：先天与加值全为安全整数 ⇒ 求和无需取整", () => {
    const state = stateAtRealm("凡人", null)
    const config = statsConfig([
      { sourceId: "a", stage: "凡人", attributes: { constitution: 8 } },
      { sourceId: "b", stage: "凡人", attributes: { constitution: -3 } },
    ])

    const result = aggregateCharacterAttributes(state, config)
    expect(result.constitution).toBe(17) // 12 + 8 - 3
    for (const value of [result.constitution, result.intelligence, result.willpower, result.charisma, result.luck]) {
      expect(Number.isSafeInteger(value)).toBe(true)
    }
  })
})

describe("aggregateCharacterAttributes：非法输入的失败方式", () => {
  it("配置非法 ⇒ 抛 RangeError，message 以 属性配置非法 开头并含全部错误", () => {
    const state = stateAtRealm("凡人", null)
    const config = statsConfig([
      { sourceId: "dup", stage: "凡人", attributes: { constitution: 1 } },
      { sourceId: "dup", stage: "凡人", attributes: { luck: 1 } },
      { sourceId: "bad-amount", stage: "凡人", attributes: { intelligence: 1.5 } },
    ])

    expect(() => aggregateCharacterAttributes(state, config)).toThrow(RangeError)
    expect(() => aggregateCharacterAttributes(state, config)).toThrow(/属性配置非法/)
    expect(() => aggregateCharacterAttributes(state, config)).toThrow(/重复/)
    expect(() => aggregateCharacterAttributes(state, config)).toThrow(/安全整数/)
  })

  it("先天属性非安全整数 ⇒ 抛 RangeError（防御运行期脏数据）", () => {
    const innate = createTestInnateProfile()
    innate.attributes.constitution = 10.5
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate })

    expect(() => aggregateCharacterAttributes(state, statsConfig())).toThrow(/先天属性 constitution/)
  })
})

describe("aggregateCharacterAttributes：纯函数契约", () => {
  it("冻结 state 与 config 后调用不抛（不存在入参 mutation）", () => {
    const state = deepFreeze(stateAtRealm("炼气", "初期"))
    const config = deepFreeze(statsConfig([
      { sourceId: "a", stage: "炼气", attributes: { constitution: 1 } },
    ]))

    expect(() => aggregateCharacterAttributes(state, config)).not.toThrow()
    expect(aggregateCharacterAttributes(state, config).constitution).toBe(13)
  })

  it("聚合前后 state 完全不变（JSON 逐字节一致，含 rng）", () => {
    const state = stateAtRealm("凡人", null)
    const before = JSON.stringify(state)
    const config = statsConfig([{ sourceId: "a", stage: "凡人", attributes: { luck: 3 } }])

    aggregateCharacterAttributes(state, config)

    expect(JSON.stringify(state)).toBe(before)
  })
})

describe("aggregateCharacterAttributes：默认生产表", () => {
  it("默认 config = CHARACTER_STATS_CONFIG：全零 modifier ⇒ 等于先天五属性", () => {
    const state = stateAtRealm("凡人", null)
    const innate = state.player.innate.attributes

    const result = aggregateCharacterAttributes(state)

    expect(result.constitution).toBe(innate.constitution)
    expect(result.intelligence).toBe(innate.intelligence)
    expect(result.willpower).toBe(innate.willpower)
    expect(result.charisma).toBe(innate.charisma)
    expect(result.luck).toBe(innate.luck)
  })

  it("生产表命中行（凡人）贡献全零 entries：归因可见但数值不变", () => {
    const result = aggregateCharacterAttributes(stateAtRealm("凡人", null))

    expect(result.contributions).toEqual([
      { sourceId: "realm:凡人", attribute: "constitution", amount: 0 },
      { sourceId: "realm:凡人", attribute: "intelligence", amount: 0 },
      { sourceId: "realm:凡人", attribute: "willpower", amount: 0 },
      { sourceId: "realm:凡人", attribute: "charisma", amount: 0 },
      { sourceId: "realm:凡人", attribute: "luck", amount: 0 },
    ])
  })

  it("显式传入生产表与省略参数结果一致（默认注入路径等价）", () => {
    const state = stateAtRealm("炼气", "大圆满")
    expect(aggregateCharacterAttributes(state, CHARACTER_STATS_CONFIG)).toEqual(
      aggregateCharacterAttributes(state),
    )
  })
})
