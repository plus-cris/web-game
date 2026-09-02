import { describe, expect, it } from "vitest"
import { CULTIVATION_EFFICIENCY_CONFIG } from "../../data/cultivation-efficiency.ts"
import type { CultivationEfficiencyConfig } from "./cultivation-efficiency.types.ts"
import { validateCultivationEfficiencyConfig } from "./validateCultivationEfficiencyConfig.ts"

/** 字段覆写基线：避免每条用例重写全部 13 个字段 */
function configWith(
  overrides: Partial<CultivationEfficiencyConfig>,
): CultivationEfficiencyConfig {
  return { ...CULTIVATION_EFFICIENCY_CONFIG, ...overrides }
}

describe("validateCultivationEfficiencyConfig（v0.13）", () => {
  it("生产配置合法", () => {
    expect(validateCultivationEfficiencyConfig(CULTIVATION_EFFICIENCY_CONFIG)).toEqual([])
  })

  it("非有限整数字段 ⇒ 报错", () => {
    const errors = validateCultivationEfficiencyConfig(
      configWith({
        nativeMultiplierBaseBps: 10000.5,
        affinitySpeedBpsPerPoint: Number.NaN,
      }),
    )
    expect(errors.some((message) => message.includes("nativeMultiplierBaseBps"))).toBe(true)
    expect(errors.some((message) => message.includes("affinitySpeedBpsPerPoint"))).toBe(true)
  })

  it("亲和度系数为负 ⇒ 报错（与「亲和越高越快」的领域语义相反）", () => {
    const errors = validateCultivationEfficiencyConfig(
      configWith({ affinitySpeedCapBpsPerPoint: -6 }),
    )
    expect(errors).toEqual([
      "affinitySpeedCapBpsPerPoint 不得为负，收到 -6",
    ])
  })

  it("各组下限大于上限 ⇒ 报错", () => {
    const errors = validateCultivationEfficiencyConfig(
      configWith({ affinitySpeedBonusMinBps: 4801, affinitySpeedBonusMaxBps: 4800 }),
    )
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain("affinitySpeedBonus")
  })

  it("finalMultiplierMinBps 高于 nativeMultiplierMinBps ⇒ 报错（clamp 域矛盾）", () => {
    const errors = validateCultivationEfficiencyConfig(
      configWith({ finalMultiplierMinBps: 5001 }),
    )
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain("finalMultiplierMinBps")
  })

  it("defaultBaseSpeedCapBps 落在 configuredCap 界外 ⇒ 报错", () => {
    const errors = validateCultivationEfficiencyConfig(
      configWith({ defaultBaseSpeedCapBps: 31000 }),
    )
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain("defaultBaseSpeedCapBps")
  })
})
