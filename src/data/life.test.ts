import { describe, expect, it } from "vitest"
import { LIFE_CONFIG } from "./life.ts"
import type { LifeConfig } from "../systems/life/life.types.ts"

describe("LIFE_CONFIG（生命内容表）", () => {
  it("首期寿命为 80 的正有限整数", () => {
    expect(LIFE_CONFIG.lifespan).toBe(80)
    expect(Number.isInteger(LIFE_CONFIG.lifespan)).toBe(true)
    expect(LIFE_CONFIG.lifespan).toBeGreaterThan(0)
  })

  it("满足 LifeConfig 显式表类型（编译期约束，运行期字段齐全）", () => {
    const config: LifeConfig = LIFE_CONFIG
    expect(Object.keys(config)).toEqual(["lifespan"])
  })
})
