import { describe, expect, it } from "vitest"
import { fixedLife } from "./lifeFixtures.ts"

describe("fixedLife（锁定寿元 fixture）", () => {
  it("偏移与体质系数归零：寿元恒等于 n，字段齐全", () => {
    expect(fixedLife(40)).toEqual({
      baseLifespan: 40,
      randomOffsetMin: 0,
      randomOffsetMax: 0,
      constitutionFactor: 0,
    })
  })

  it("每次返回全新字面量（改写不污染后续用例）", () => {
    const a = fixedLife(3)
    a.baseLifespan = 99
    expect(fixedLife(3).baseLifespan).toBe(3)
  })
})
