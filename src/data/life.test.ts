import { describe, expect, it } from "vitest"
import { LIFE_CONFIG } from "./module/rebirth/index.ts"
import type { LifeConfig } from "../modules/rebirth/index.ts"

describe("LIFE_CONFIG（生命内容表，v0.12）", () => {
  it("生产数值：基数 70 ± 5，体质系数 1，初始年龄 0～16 岁", () => {
    expect(LIFE_CONFIG.baseLifespan).toBe(70)
    expect(LIFE_CONFIG.randomOffsetMin).toBe(-5)
    expect(LIFE_CONFIG.randomOffsetMax).toBe(5)
    expect(LIFE_CONFIG.constitutionFactor).toBe(1)
    expect(LIFE_CONFIG.initialAgeMin).toBe(0)
    expect(LIFE_CONFIG.initialAgeMax).toBe(16)
  })

  it("满足 LifeConfig 显式表类型（编译期约束，运行期字段齐全）", () => {
    const config: LifeConfig = LIFE_CONFIG
    expect(Object.keys(config)).toEqual([
      "baseLifespan",
      "randomOffsetMin",
      "randomOffsetMax",
      "constitutionFactor",
      "initialAgeMin",
      "initialAgeMax",
    ])
  })

  it("全部字段为有限整数，min <= max，base 为正，初始年龄非负且 min <= max", () => {
    for (const value of Object.values(LIFE_CONFIG)) {
      expect(Number.isInteger(value)).toBe(true)
    }
    expect(LIFE_CONFIG.randomOffsetMin).toBeLessThanOrEqual(LIFE_CONFIG.randomOffsetMax)
    expect(LIFE_CONFIG.baseLifespan).toBeGreaterThan(0)
    expect(LIFE_CONFIG.initialAgeMin).toBeGreaterThanOrEqual(0)
    expect(LIFE_CONFIG.initialAgeMin).toBeLessThanOrEqual(LIFE_CONFIG.initialAgeMax)
  })
})
