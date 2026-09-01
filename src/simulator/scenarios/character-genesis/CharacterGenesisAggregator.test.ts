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
      mainRootElement: "WOOD",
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
    })
    const state = characterGenesisAggregator.create()

    expect(() => characterGenesisAggregator.add(state, sample, { runIndex: 0, seed: 1 })).not.toThrow()
    const result = characterGenesisAggregator.finalize(state)

    expect(result.total).toBe(1)
    expect(result.primaryElementDistribution.WOOD).toEqual({ count: 1, rate: 1 })
    expect(result.gradeDistribution.SR).toEqual({ count: 1, rate: 1 })
    expect(result.gradeByElement.WOOD.SR).toEqual({ count: 1, rate: 1 })
    expect(result.attributes.constitution).toEqual({
      count: 1,
      sum: 10,
      min: 10,
      max: 10,
      average: 10,
    })
    expect(result.talents.same_element_sr).toEqual({ count: 1, rate: 1 })
    expect(sample).toEqual({
      mainRootElement: "WOOD",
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
    })
  })
})
