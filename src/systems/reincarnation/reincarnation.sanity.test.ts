import { describe, expect, it } from "vitest"
import {
  ATTRIBUTE_KEYS,
  BRANCH_WEIGHT,
  DAY_TIER_WEIGHT,
  EARTHLY_BRANCHES,
  ELEMENTS,
  SIXTY_JIAZI,
} from "../../data/reincarnation.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { generateAttributes } from "./attributes.ts"
import { getDayPillarTier } from "./bazi.ts"
import { generateBazi } from "./baziGenerator.ts"
import { getBranchElement, getStemElement } from "./elements.ts"
import type { Bazi, CharacterAttributes, Element } from "./model.ts"

function emptyElementTotals(): Record<Element, number> {
  return { WOOD: 0, FIRE: 0, EARTH: 0, METAL: 0, WATER: 0 }
}

class CyclingIntegerRng implements RandomSource {
  private value = 5

  next(): number {
    return 0
  }

  int(): number {
    const result = this.value
    this.value = this.value === 15 ? 5 : this.value + 1
    return result
  }

  chance(probability: number): boolean {
    return this.next() < probability
  }
}

function monoElementBazi(element: Element): Bazi {
  const pillarByElement = {
    WOOD: { stem: "甲", branch: "寅" },
    FIRE: { stem: "丙", branch: "巳" },
    EARTH: { stem: "戊", branch: "辰" },
    METAL: { stem: "庚", branch: "申" },
    WATER: { stem: "壬", branch: "子" },
  } as const
  const pillar = pillarByElement[element]
  return { year: pillar, month: pillar, day: pillar, hour: pillar }
}

describe("投胎规则统计性质", () => {
  it("六十甲子按当前权重枚举后，五种日干主灵根各占 20%", () => {
    const weights = emptyElementTotals()
    let totalWeight = 0

    for (const pillar of SIXTY_JIAZI) {
      const weight = BRANCH_WEIGHT[pillar.branch] * DAY_TIER_WEIGHT[getDayPillarTier(pillar)]
      weights[getStemElement(pillar.stem)] += weight
      totalWeight += weight
    }

    for (const element of ELEMENTS) {
      expect(weights[element] / totalWeight).toBeCloseTo(0.2, 12)
    }
  })

  it("地支权重按五行汇总后完全平衡", () => {
    const weights = emptyElementTotals()
    for (const branch of EARTHLY_BRANCHES) {
      weights[getBranchElement(branch)] += BRANCH_WEIGHT[branch]
    }
    expect(weights).toEqual({ WOOD: 2, FIRE: 2, EARTH: 2, METAL: 2, WATER: 2 })
  })

  it("实际批量生成时，主灵根与四柱地支五行均接近各 20%", () => {
    const rng = new SeededRandom(20260901)
    const mainRootCounts = emptyElementTotals()
    const branchCounts = emptyElementTotals()
    const sampleCount = 100_000

    for (let sample = 0; sample < sampleCount; sample++) {
      const bazi = generateBazi(rng)
      mainRootCounts[getStemElement(bazi.day.stem)]++
      for (const pillar of Object.values(bazi)) {
        branchCounts[getBranchElement(pillar.branch)]++
      }
    }

    for (const element of ELEMENTS) {
      expect(Math.abs(mainRootCounts[element] / sampleCount - 0.2)).toBeLessThan(0.01)
      expect(Math.abs(branchCounts[element] / (sampleCount * 4) - 0.2)).toBeLessThan(0.01)
    }
  }, 20_000)

  it("实际 SeededRandom.int(5,15) 大样本均值接近 10", () => {
    const rng = new SeededRandom(8675309)
    const sampleCount = 100_000
    let total = 0

    for (let sample = 0; sample < sampleCount; sample++) {
      total += rng.int(5, 15)
    }

    expect(Math.abs(total / sampleCount - 10)).toBeLessThan(0.05)
  })

  it("[5,15] 均匀序列叠加五行平衡样本后，五项属性均值均为 10", () => {
    const rng = new CyclingIntegerRng()
    const totals: CharacterAttributes = {
      constitution: 0,
      intelligence: 0,
      willpower: 0,
      charisma: 0,
      luck: 0,
    }
    const sampleCount = 55

    for (let sample = 0; sample < sampleCount; sample++) {
      const element = ELEMENTS[sample % ELEMENTS.length]
      if (element === undefined) {
        throw new Error("五行配置不能为空")
      }
      const attributes = generateAttributes(monoElementBazi(element), rng)
      for (const key of ATTRIBUTE_KEYS) {
        totals[key] += attributes[key]
      }
    }

    for (const key of ATTRIBUTE_KEYS) {
      expect(totals[key] / sampleCount).toBe(10)
    }
  })
})
