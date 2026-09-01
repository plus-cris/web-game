import { describe, expect, it } from "vitest"
import {
  ATTRIBUTE_ELEMENT_MATRIX,
  ATTRIBUTE_KEYS,
} from "../../data/reincarnation.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { generateAttributes } from "./attributes.ts"
import type { Bazi } from "./model.ts"

class IntegerSequenceRng implements RandomSource {
  readonly ranges: { min: number; max: number }[] = []

  constructor(private readonly values: readonly number[]) {}
  private index = 0

  next(): number {
    return 0
  }

  int(min: number, max: number): number {
    this.ranges.push({ min, max })
    const value = this.values[this.index]
    this.index++
    return value ?? min
  }

  chance(probability: number): boolean {
    return this.next() < probability
  }
}

const ALL_WOOD_BAZI: Bazi = {
  year: { stem: "甲", branch: "寅" },
  month: { stem: "乙", branch: "卯" },
  day: { stem: "甲", branch: "寅" },
  hour: { stem: "乙", branch: "卯" },
}

describe("人物属性五行修正矩阵", () => {
  it("五行五行均使用指定的五项修正", () => {
    expect(ATTRIBUTE_ELEMENT_MATRIX).toEqual({
      WOOD: { constitution: 1, intelligence: 0, willpower: -1, charisma: 1, luck: -1 },
      FIRE: { constitution: -1, intelligence: -1, willpower: 1, charisma: 1, luck: 0 },
      EARTH: { constitution: 1, intelligence: -1, willpower: 0, charisma: -1, luck: 1 },
      METAL: { constitution: 0, intelligence: 1, willpower: 1, charisma: -1, luck: -1 },
      WATER: { constitution: -1, intelligence: 1, willpower: -1, charisma: 0, luck: 1 },
    })
  })

  it("每行修正总和为 0，不改变单个字贡献的属性总量", () => {
    for (const modifier of Object.values(ATTRIBUTE_ELEMENT_MATRIX)) {
      expect(ATTRIBUTE_KEYS.reduce((sum, key) => sum + modifier[key], 0)).toBe(0)
    }
  })

  it("每列五行合计为 0，不系统性偏置任一属性", () => {
    for (const key of ATTRIBUTE_KEYS) {
      const columnSum = Object.values(ATTRIBUTE_ELEMENT_MATRIX)
        .reduce((sum, modifier) => sum + modifier[key], 0)
      expect(columnSum).toBe(0)
    }
  })
})

describe("人物基础属性生成", () => {
  it("五项独立抽取 [5,15] 后，八个字等权叠加且不 Clamp", () => {
    const rng = new IntegerSequenceRng([5, 6, 7, 8, 9])

    expect(generateAttributes(ALL_WOOD_BAZI, rng)).toEqual({
      constitution: 13,
      intelligence: 6,
      willpower: -1,
      charisma: 16,
      luck: 1,
    })
    expect(rng.ranges).toEqual(Array.from({ length: 5 }, () => ({ min: 5, max: 15 })))
  })
})
