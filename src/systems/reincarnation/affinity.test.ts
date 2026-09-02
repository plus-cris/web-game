import { describe, expect, it } from "vitest"
import {
  calculateAffinity,
  calculateElementContribution,
} from "./affinity.ts"
import { evaluateInnateTalent } from "./innateTalent.ts"
import { generateBazi } from "./baziGenerator.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import type { Affinity, Bazi } from "./model.ts"
import { PILLAR_WEIGHT } from "../../data/reincarnation.ts"

describe("统一五行亲和度（v0.12）", () => {
  it("四柱正式权重总和为 1", () => {
    expect(Object.values(PILLAR_WEIGHT).reduce((sum, weight) => sum + weight, 0)).toBe(1)
  })

  it("年干甲木按 STEM_BASE=400、YEAR_WEIGHT=0.25 贡献", () => {
    expect(calculateElementContribution("木", 400, 0.25)).toEqual({
      wood: 200,
      fire: 100,
      earth: -50,
      metal: -25,
      water: 50,
    })
  })

  it("日柱走同一公式：日干乙木贡献 = 400 × 0.6 × 关系系数（无特殊分支）", () => {
    expect(calculateElementContribution("木", 400, PILLAR_WEIGHT.DAY)).toEqual({
      wood: 480,
      fire: 240,
      earth: -120,
      metal: -60,
      water: 120,
    })
  })

  it("完整八字：四柱八字符全部按统一矩阵累积", () => {
    const bazi: Bazi = {
      year: { stem: "甲", branch: "子" },
      month: { stem: "丙", branch: "寅" },
      day: { stem: "乙", branch: "卯" },
      hour: { stem: "丙", branch: "子" },
    }

    expect(calculateAffinity(bazi)).toEqual({
      wood: 1050,
      fire: 570,
      earth: -195,
      metal: -120,
      water: 345,
    })
  })

  it("全木八字亲和度锁定：wood=1200 / fire=600 / earth=-300 / metal=-150 / water=300", () => {
    const pillar = { stem: "甲", branch: "寅" } as const
    const bazi: Bazi = { year: pillar, month: pillar, day: pillar, hour: pillar }

    expect(calculateAffinity(bazi)).toEqual({
      wood: 1200,
      fire: 600,
      earth: -300,
      metal: -150,
      water: 300,
    })
  })

  it("不变式：任意合法八字五项亲和度总和恒为 1650", () => {
    // 手写八字（含 .5 分数贡献的混合局）
    const handwritten: Bazi[] = [
      {
        year: { stem: "庚", branch: "午" },
        month: { stem: "戊", branch: "申" },
        day: { stem: "壬", branch: "辰" },
        hour: { stem: "辛", branch: "亥" },
      },
      {
        year: { stem: "丁", branch: "未" },
        month: { stem: "己", branch: "巳" },
        day: { stem: "癸", branch: "丑" },
        hour: { stem: "戊", branch: "戌" },
      },
    ]
    // 生成八字（覆盖六十甲子与时柱推导的真实组合）
    const rng = new SeededRandom(1650)
    const generated = Array.from({ length: 500 }, () => generateBazi(rng))

    for (const bazi of [...handwritten, ...generated]) {
      const affinity = calculateAffinity(bazi)
      const total =
        affinity.wood + affinity.fire + affinity.earth + affinity.metal + affinity.water
      expect(total).toBeCloseTo(1650, 9)
    }
  })

  it("纯函数契约：零 RNG、零 mutation（冻结八字可重复求值）", () => {
    const bazi = deepFreeze(
      generateBazi(new SeededRandom(42)) as Bazi,
    )
    const first = calculateAffinity(bazi)
    const second = calculateAffinity(bazi)

    expect(first).toEqual(second)
    expect(first).not.toBe(second)
  })

  it("大样本五项亲和度均值近似对称（各 ≈ 330 = 1650/5）", () => {
    const rng = new SeededRandom(20260902)
    const totals: Record<keyof Affinity, number> = {
      wood: 0,
      fire: 0,
      earth: 0,
      metal: 0,
      water: 0,
    }
    const sampleCount = 100_000

    for (let sample = 0; sample < sampleCount; sample++) {
      const affinity = calculateAffinity(generateBazi(rng))
      totals.wood += affinity.wood
      totals.fire += affinity.fire
      totals.earth += affinity.earth
      totals.metal += affinity.metal
      totals.water += affinity.water
    }

    for (const key of Object.keys(totals) as (keyof typeof totals)[]) {
      expect(Math.abs(totals[key] / sampleCount - 330)).toBeLessThan(3)
    }
  }, 20_000)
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
    [4, { rarity: "SR", element: "木" }],
    [5, { rarity: "SSR", element: "木" }],
    [6, { rarity: "SSR", element: "木" }],
    [7, { rarity: "SSR", element: "木" }],
    [8, { rarity: "SSR", element: "木" }],
  ] as const)("同木字符数为 %s 时判定正确", (sameElementCount, expectedTalent) => {
    expect(evaluateInnateTalent(baziWithWoodCount(sameElementCount))).toEqual({
      sameElementCount,
      innateTalent: expectedTalent,
    })
  })
})
