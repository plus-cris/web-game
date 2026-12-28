import { describe, expect, it } from "vitest"
import { validateResourcesConfig } from "./validateResourcesConfig.ts"
import { RESOURCE_CONFIG } from "../../data/module/resources/index.ts"
import type { ResourcesConfig } from "./resource.types.ts"

/** 合法基线：只覆盖单个资源项，其余沿用生产表 */
function withOverride(
  id: keyof ResourcesConfig,
  overrides: Partial<ResourcesConfig[keyof ResourcesConfig]>,
): ResourcesConfig {
  return { ...RESOURCE_CONFIG, [id]: { ...RESOURCE_CONFIG[id], ...overrides } }
}

describe("validateResourcesConfig", () => {
  it("生产表 RESOURCE_CONFIG 合法", () => {
    expect(validateResourcesConfig(RESOURCE_CONFIG)).toEqual([])
  })

  it("initial 非有限整数被拒绝（NaN / Infinity / 小数 / 字符串数字）", () => {
    for (const initial of [Number.NaN, Number.POSITIVE_INFINITY, 2.5, -0.5]) {
      const errors = validateResourcesConfig(withOverride("气血", { initial }))
      expect(errors.some((message) => message.includes("气血"))).toBe(true)
    }
  })

  it("min / max 非有限整数被拒绝（max=null 合法表示无上限）", () => {
    expect(
      validateResourcesConfig(withOverride("灵石", { min: Number.NaN })),
    ).not.toEqual([])
    expect(
      validateResourcesConfig(withOverride("声望", { max: Number.POSITIVE_INFINITY })),
    ).not.toEqual([])
    // max=null：无上限是合法配置
    expect(validateResourcesConfig(withOverride("声望", { max: null }))).toEqual([])
  })

  it("min > max 被拒绝（含 min 越过 max 的上下限倒置）", () => {
    const errors = validateResourcesConfig(withOverride("气血", { min: 60, max: 40 }))
    expect(errors.some((message) => message.includes("不得大于"))).toBe(true)
  })

  it("initial 越界被拒绝（低于 min / 超过 max）", () => {
    expect(
      validateResourcesConfig(withOverride("气血", { initial: -1 })),
    ).not.toEqual([])
    expect(
      validateResourcesConfig(withOverride("气血", { initial: 101 })),
    ).not.toEqual([])
    // 恰好落在界上合法
    expect(validateResourcesConfig(withOverride("气血", { initial: 0 }))).toEqual([])
    expect(validateResourcesConfig(withOverride("气血", { initial: 100 }))).toEqual([])
  })
})
