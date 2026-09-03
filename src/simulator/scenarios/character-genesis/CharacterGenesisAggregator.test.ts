import { describe, expect, it } from "vitest"
import { ATTRIBUTE_KEYS, ELEMENTS } from "../../../data/reincarnation.ts"
import { deepFreeze } from "../../../testing/deepFreeze.ts"
import { runSimulation } from "../../core/SimulationRunner.ts"
import { characterGenesisAggregator } from "./CharacterGenesisAggregator.ts"
import { characterGenesisScenario } from "./CharacterGenesisScenario.ts"
import { CHARACTER_GENESIS_GRADES } from "./CharacterGenesisTypes.ts"
import type { CharacterGenesisSample, CountRate } from "./CharacterGenesisTypes.ts"

function sumCounts(distribution: Record<string, CountRate>): number {
  return Object.values(distribution).reduce((sum, entry) => sum + entry.count, 0)
}

function runGenesisSimulation(runs = 1_000) {
  return runSimulation({
    scenario: characterGenesisScenario,
    config: {},
    runs,
    seed: "genesis-integration-v1",
    aggregator: characterGenesisAggregator,
  })
}

describe("characterGenesisAggregator", () => {
  it("1000 次真实投胎的总量与主元素/grade 分布一致", () => {
    const { result } = runGenesisSimulation()

    expect(result.total).toBe(1_000)
    expect(sumCounts(result.primaryElementDistribution)).toBe(1_000)
    expect(sumCounts(result.gradeDistribution)).toBe(1_000)

    for (const element of ELEMENTS) {
      expect(sumCounts(result.gradeByElement[element])).toBe(
        result.primaryElementDistribution[element].count,
      )
      expect(result.primaryElementDistribution[element].rate).toBe(
        result.primaryElementDistribution[element].count / result.total,
      )
      for (const grade of CHARACTER_GENESIS_GRADES) {
        const denominator = result.primaryElementDistribution[element].count
        expect(result.gradeByElement[element][grade].rate).toBe(
          denominator === 0 ? 0 : result.gradeByElement[element][grade].count / denominator,
        )
      }
    }

    for (const grade of CHARACTER_GENESIS_GRADES) {
      expect(result.gradeDistribution[grade].rate).toBe(
        result.gradeDistribution[grade].count / result.total,
      )
    }
  })

  it("五项属性增量统计 count/min/average/max，天赋次数与 grade 一致", () => {
    const { result } = runGenesisSimulation()

    for (const key of ATTRIBUTE_KEYS) {
      const summary = result.attributes[key]
      expect(summary.count).toBe(1_000)
      expect(summary.min).toBeLessThanOrEqual(summary.average)
      expect(summary.average).toBeLessThanOrEqual(summary.max)
    }

    expect(result.talents.same_element_sr.count).toBe(result.gradeDistribution.SR.count)
    expect(result.talents.same_element_ssr.count).toBe(result.gradeDistribution.SSR.count)
    expect(result.talents.same_element_sr.rate).toBe(
      result.talents.same_element_sr.count / result.total,
    )
    expect(result.talents.same_element_ssr.rate).toBe(
      result.talents.same_element_ssr.count / result.total,
    )
  })

  it("相同输入的完整 result deep equal，Report 可 JSON 序列化", () => {
    const first = runGenesisSimulation()
    const second = runGenesisSimulation()

    expect(first.result).toEqual(second.result)
    expect(JSON.parse(JSON.stringify(first))).toEqual(first)
  })

  it("Aggregator 不修改冻结的 SimulationSample", () => {
    const sample = deepFreeze<CharacterGenesisSample>({
      mainRootElement: "木",
      grade: "SR",
      attributes: {
        constitution: 10,
        intelligence: 11,
        willpower: 12,
        charisma: 13,
        luck: 14,
      },
      talents: ["same_element_sr"],
      sameElementCount: 4,
      affinity: { wood: 1200, fire: 600, earth: -300, metal: -150, water: 300 },
      naturalLifespan: 85,
      world: { qiConcentrationId: "灵气极盛", backgroundId: "黄金大世" },
      finalMultiplierBps: 17800,
    })
    const state = characterGenesisAggregator.create()

    expect(() => characterGenesisAggregator.add(state, sample, { runIndex: 0, seed: 1 })).not.toThrow()
    const result = characterGenesisAggregator.finalize(state)

    expect(result.total).toBe(1)
    expect(result.primaryElementDistribution.木).toEqual({ count: 1, rate: 1 })
    expect(result.gradeDistribution.SR).toEqual({ count: 1, rate: 1 })
    expect(result.gradeByElement.木.SR).toEqual({ count: 1, rate: 1 })
    expect(result.attributes.constitution).toEqual({
      count: 1,
      sum: 10,
      min: 10,
      max: 10,
      average: 10,
    })
    expect(result.talents.same_element_sr).toEqual({ count: 1, rate: 1 })
    expect(result.affinity.wood).toEqual({ count: 1, sum: 1200, min: 1200, max: 1200, average: 1200 })
    // 不变式锁：五项之和恒为 1650
    expect(result.affinityTotal).toEqual({ count: 1, sum: 1650, min: 1650, max: 1650, average: 1650 })
    expect(result.naturalLifespan).toEqual({ count: 1, sum: 85, min: 85, max: 85, average: 85 })
    expect(result.lifespanByConstitution["10"]).toEqual({
      runs: 1,
      totalLifespan: 85,
      averageLifespan: 85,
    })
    expect(sample).toEqual({
      mainRootElement: "木",
      grade: "SR",
      attributes: {
        constitution: 10,
        intelligence: 11,
        willpower: 12,
        charisma: 13,
        luck: 14,
      },
      talents: ["same_element_sr"],
      sameElementCount: 4,
      affinity: { wood: 1200, fire: 600, earth: -300, metal: -150, water: 300 },
      naturalLifespan: 85,
      world: { qiConcentrationId: "灵气极盛", backgroundId: "黄金大世" },
      finalMultiplierBps: 17800,
    })
  })

  it("v0.12：真实投胎的亲和度均值近似对称（各 ≈ 330），总和恒 1650", () => {
    const { result } = runGenesisSimulation()

    for (const key of ["wood", "fire", "earth", "metal", "water"] as const) {
      expect(result.affinity[key].count).toBe(1_000)
      expect(Math.abs(result.affinity[key].average - 330)).toBeLessThan(10)
    }
    // 不变式：每局五项之和恒为 1650（min === max === average === 1650）
    expect(result.affinityTotal).toMatchObject({
      count: 1_000,
      min: 1650,
      max: 1650,
      average: 1650,
    })
  })

  it("v0.12：初始寿元落在理论范围且按体质分组平均为 70±5+体质", () => {
    const { result } = runGenesisSimulation()

    expect(result.naturalLifespan.count).toBe(1_000)
    expect(result.naturalLifespan.min).toBeGreaterThanOrEqual(62)
    expect(result.naturalLifespan.max).toBeLessThanOrEqual(98)
    // 平均寿元接近 80（体质均值约 10）
    expect(Math.abs(result.naturalLifespan.average - 80)).toBeLessThan(2)

    // 体质分组：每组平均寿元 = 70 + 组体质 + 0（随机偏移均值）± 抽样容差
    const entries = Object.entries(result.lifespanByConstitution)
    expect(entries.length).toBeGreaterThan(0)
    for (const [constitutionKey, entry] of entries) {
      const constitution = Number(constitutionKey)
      expect(entry.averageLifespan).toBeGreaterThan(0)
      // 随机偏移 ∈ [-5,5] ⇒ 组均值 = 70 + 体质 ± 5 的抽样波动
      expect(Math.abs(entry.averageLifespan - (70 + constitution))).toBeLessThanOrEqual(5)
    }
  })

  it("v0.13：世界两维度分布合计恒等于 total，倍率统计 count 一致", () => {
    const { result } = runGenesisSimulation()

    expect(sumCounts(result.qiConcentrationDistribution)).toBe(1_000)
    expect(sumCounts(result.backgroundDistribution)).toBe(1_000)
    for (const entry of Object.values(result.qiConcentrationDistribution)) {
      expect(entry.rate).toBe(entry.count / result.total)
    }
    for (const entry of Object.values(result.backgroundDistribution)) {
      expect(entry.rate).toBe(entry.count / result.total)
    }

    // v0.15：匹配主灵根的凡品基础功法倍率（+1000 BPS 受 cap 截断）：
    // 理论边界 = 最差 native 5800 + 1000 与最佳 native 17800 + 1000
    expect(result.finalMultiplierBps.count).toBe(1_000)
    expect(result.finalMultiplierBps.min).toBeGreaterThanOrEqual(6800)
    expect(result.finalMultiplierBps.max).toBeLessThanOrEqual(18800)
  })
})
