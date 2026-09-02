import { describe, expect, it } from "vitest"
import { validateCharacterStatsConfig } from "./validateCharacterStatsConfig.ts"
import type { CharacterAttributeModifier, CharacterStatsConfig } from "../../engine/character/characterStats.types.ts"
import { CHARACTER_STATS_CONFIG } from "../../data/character-stats.ts"

function configWith(modifiers: readonly CharacterAttributeModifier[], attributeFloor = 0): CharacterStatsConfig {
  return { attributeFloor, modifiers }
}

describe("validateCharacterStatsConfig（v0.11）", () => {
  it("生产表 CHARACTER_STATS_CONFIG 合法", () => {
    expect(validateCharacterStatsConfig(CHARACTER_STATS_CONFIG)).toEqual([])
  })

  it("attributeFloor 非有限整数被拒绝（NaN / Infinity / 小数）", () => {
    for (const floor of [Number.NaN, Number.POSITIVE_INFINITY, 2.5]) {
      const errors = validateCharacterStatsConfig(configWith([], floor))
      expect(errors.some((message) => message.includes("attributeFloor"))).toBe(true)
    }
  })

  it("sourceId 空串 / 重复被拒绝，重复两条都保留错误行", () => {
    const errors = validateCharacterStatsConfig(configWith([
      { sourceId: "", stage: "凡人", attributes: { luck: 1 } },
      { sourceId: "dup", stage: "凡人", attributes: { luck: 1 } },
      { sourceId: "dup", stage: "凡人", attributes: { luck: 1 } },
    ]))
    expect(errors.some((message) => message.includes("sourceId 必须为非空字符串"))).toBe(true)
    expect(errors.filter((message) => message.includes("重复"))).toHaveLength(1)
    expect(errors.some((message) => message.includes("modifier dup"))).toBe(true)
  })

  it("stage 空串 / phase 空串被拒绝", () => {
    const errors = validateCharacterStatsConfig(configWith([
      { sourceId: "a", stage: "", attributes: { luck: 1 } },
      { sourceId: "b", stage: "凡人", phase: "", attributes: { luck: 1 } },
    ]))
    expect(errors.some((message) => message.includes("stage 必须为非空字符串"))).toBe(true)
    expect(errors.some((message) => message.includes("phase 需省略或为非空字符串"))).toBe(true)
  })

  it("attributes 空对象被拒绝（无贡献的 modifier 是配置错误）", () => {
    const errors = validateCharacterStatsConfig(configWith([
      { sourceId: "empty", stage: "凡人", attributes: {} },
    ]))
    expect(errors.some((message) => message.includes("attributes 不得为空"))).toBe(true)
  })

  it("加值非安全整数被拒绝（NaN / Infinity / 小数 / 超安全整数）", () => {
    for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, 1.5, 2 ** 53]) {
      const errors = validateCharacterStatsConfig(configWith([
        { sourceId: "bad", stage: "凡人", attributes: { luck: amount } },
      ]))
      expect(errors.some((message) => message.includes("安全整数"))).toBe(true)
    }
  })

  it("未知属性键被拒绝（运行期数据可能来自 JSON，类型层挡不住）", () => {
    // 经 JSON 构造绕开类型层：模拟存档 / 外部数据注入脏键的真实路径；
    // 断言依据：JSON.parse 返回 any，as 是从 any 收窄到目标形状
    const raw = JSON.parse(
      `{"sourceId":"dirty","stage":"凡人","attributes":{"constitution":1,"power":2}}`,
    ) as CharacterAttributeModifier
    const errors = validateCharacterStatsConfig(configWith([raw]))
    expect(errors.some((message) => message.includes("未知属性键 power"))).toBe(true)
    // 已知键 constitution 的合法加值不产生错误行
    expect(errors.some((message) => message.includes("constitution"))).toBe(false)
  })
})
