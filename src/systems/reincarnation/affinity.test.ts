import { describe, expect, it } from "vitest"
import {
  calculateAffinity,
  calculateDayAffinity,
  calculateElementContribution,
} from "./affinity.ts"
import { evaluateInnateTalent } from "./innateTalent.ts"
import type { Bazi } from "./model.ts"
import { PILLAR_WEIGHT } from "../../data/reincarnation.ts"

describe("日柱亲和度", () => {
  it.each([
    [
      { stem: "乙", branch: "卯" },
      { wood: 480, fire: 0, earth: 0, metal: 0, water: 0 },
    ],
    [
      { stem: "甲", branch: "子" },
      { wood: 300, fire: 0, earth: 0, metal: 0, water: 120 },
    ],
    [
      { stem: "壬", branch: "寅" },
      { wood: 180, fire: 0, earth: 0, metal: 0, water: 180 },
    ],
  ] as const)("按档位计算 $stem$branch", (pillar, expected) => {
    expect(calculateDayAffinity(pillar)).toEqual(expected)
  })
})

describe("普通干支字亲和度", () => {
  it("四柱正式权重总和为 1", () => {
    expect(Object.values(PILLAR_WEIGHT).reduce((sum, weight) => sum + weight, 0)).toBe(1)
  })

  it("年干甲木按 STEM_BASE=400、YEAR_WEIGHT=0.25 贡献", () => {
    expect(calculateElementContribution("WOOD", 400, 0.25)).toEqual({
      wood: 200,
      fire: 100,
      earth: -50,
      metal: -25,
      water: 50,
    })
  })

  it("完整亲和度只对年、月、时走普通评分，日柱不重复", () => {
    const bazi: Bazi = {
      year: { stem: "甲", branch: "子" },
      month: { stem: "丙", branch: "寅" },
      day: { stem: "乙", branch: "卯" },
      hour: { stem: "丙", branch: "子" },
    }

    expect(calculateAffinity(bazi)).toEqual({
      wood: 810,
      fire: 210,
      earth: -15,
      metal: -30,
      water: 165,
    })
  })
})

function baziWithWoodCount(count: 3 | 4 | 5 | 6 | 7 | 8): Bazi {
  const fixtures: Record<typeof count, Bazi> = {
    3: {
      year: { stem: "甲", branch: "子" },
      month: { stem: "丙", branch: "寅" },
      day: { stem: "乙", branch: "子" },
      hour: { stem: "庚", branch: "午" },
    },
    4: {
      year: { stem: "甲", branch: "子" },
      month: { stem: "丙", branch: "寅" },
      day: { stem: "乙", branch: "卯" },
      hour: { stem: "庚", branch: "午" },
    },
    5: {
      year: { stem: "甲", branch: "子" },
      month: { stem: "丙", branch: "寅" },
      day: { stem: "乙", branch: "卯" },
      hour: { stem: "甲", branch: "午" },
    },
    6: {
      year: { stem: "甲", branch: "子" },
      month: { stem: "乙", branch: "寅" },
      day: { stem: "乙", branch: "卯" },
      hour: { stem: "甲", branch: "午" },
    },
    7: {
      year: { stem: "甲", branch: "寅" },
      month: { stem: "乙", branch: "寅" },
      day: { stem: "乙", branch: "卯" },
      hour: { stem: "甲", branch: "午" },
    },
    8: {
      year: { stem: "甲", branch: "寅" },
      month: { stem: "乙", branch: "卯" },
      day: { stem: "乙", branch: "卯" },
      hour: { stem: "甲", branch: "寅" },
    },
  }
  return fixtures[count]
}

describe("同属性先天天赋", () => {
  it.each([
    [3, { rarity: "NONE" }],
    [4, { rarity: "SR", element: "WOOD" }],
    [5, { rarity: "SSR", element: "WOOD" }],
    [6, { rarity: "SSR", element: "WOOD" }],
    [7, { rarity: "SSR", element: "WOOD" }],
    [8, { rarity: "SSR", element: "WOOD" }],
  ] as const)("同木字符数为 %s 时判定正确", (sameElementCount, expectedTalent) => {
    expect(evaluateInnateTalent(baziWithWoodCount(sameElementCount))).toEqual({
      sameElementCount,
      innateTalent: expectedTalent,
    })
  })
})
