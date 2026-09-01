import { describe, expect, it } from "vitest"
import { fullLifeAggregator } from "./FullLifeAggregator.ts"
import type { FullLifeSample, FullLifeSimulationResult } from "./FullLifeTypes.ts"
import type { SimulationRunContext } from "../../core/SimulationTypes.ts"

function contextAt(runIndex: number): SimulationRunContext {
  return { runIndex, seed: 42 + runIndex }
}

function sample(overrides: Partial<FullLifeSample> = {}): FullLifeSample {
  return {
    mainRootElement: "WOOD",
    deathAge: 80,
    deathCause: "old_age",
    finalRealm: "fanren",
    finalStage: "fanren",
    finalPhase: null,
    finalExp: 120,
    stageBreakthroughs: 0,
    phaseBreakthroughs: 0,
    eventCounts: { ordinary_day: 50 },
    outcomeCounts: {},
    intelligence: 10,
    cultivationInsightCount: 3,
    ...overrides,
  }
}

/** 便捷入口：逐条 add 后 finalize */
function aggregate(samples: readonly FullLifeSample[]): FullLifeSimulationResult {
  const state = fullLifeAggregator.create()
  samples.forEach((item, index) => fullLifeAggregator.add(state, item, contextAt(index)))
  return fullLifeAggregator.finalize === undefined
    ? state
    : fullLifeAggregator.finalize(state)
}

describe("fullLifeAggregator", () => {
  it("空样本 ⇒ total 0、rate 全 0（不产生 NaN）", () => {
    const result = aggregate([])

    expect(result.total).toBe(0)
    expect(result.deathCause.old_age).toEqual({ count: 0, rate: 0 })
    expect(result.finalRealm).toEqual({})
  })

  it("total / deathAge / finalExp 聚合正确", () => {
    const result = aggregate([
      sample({ deathAge: 80, finalExp: 100 }),
      sample({ deathAge: 80, finalExp: 200 }),
    ])

    expect(result.total).toBe(2)
    expect(result.deathAge).toMatchObject({ count: 2, min: 80, max: 80, average: 80 })
    expect(result.finalExp).toMatchObject({ count: 2, min: 100, max: 200, average: 150 })
  })

  it("finalRealm 动态键计数，rate 以 total 为分母", () => {
    const result = aggregate([
      sample({ finalRealm: "fanren" }),
      sample({ finalRealm: "lianqi:chuqi" }),
      sample({ finalRealm: "fanren" }),
    ])

    expect(result.finalRealm["fanren"]).toEqual({ count: 2, rate: 2 / 3 })
    expect(result.finalRealm["lianqi:chuqi"]).toEqual({ count: 1, rate: 1 / 3 })
  })

  it("eventTotals 跨局累计（不折算 rate）", () => {
    const result = aggregate([
      sample({ eventCounts: { ordinary_day: 50, basic_cultivation: 10 } }),
      sample({ eventCounts: { ordinary_day: 30 } }),
    ])

    expect(result.eventTotals).toEqual({ ordinary_day: 80, basic_cultivation: 10 })
  })

  it("outcomeTotals 按稳定复合键跨局累计（不折算 rate）", () => {
    const result = aggregate([
      sample({ outcomeCounts: {
        "arduous_chore:endure_training": 12,
        "kind_wanderer:brief_encounter": 2,
      } }),
      sample({ outcomeCounts: {
        "arduous_chore:endure_training": 8,
        "arduous_chore:barely_finish": 4,
      } }),
    ])

    expect(result.outcomeTotals).toEqual({
      "arduous_chore:endure_training": 20,
      "kind_wanderer:brief_encounter": 2,
      "arduous_chore:barely_finish": 4,
    })
  })

  it("realmByElement 交叉：rate 以该主灵根人数为分母", () => {
    const result = aggregate([
      sample({ mainRootElement: "WOOD", finalRealm: "fanren" }),
      sample({ mainRootElement: "WOOD", finalRealm: "lianqi:chuqi" }),
      sample({ mainRootElement: "FIRE", finalRealm: "fanren" }),
    ])

    expect(result.realmByElement.WOOD["fanren"]).toEqual({ count: 1, rate: 0.5 })
    expect(result.realmByElement.WOOD["lianqi:chuqi"]).toEqual({ count: 1, rate: 0.5 })
    expect(result.realmByElement.FIRE["fanren"]).toEqual({ count: 1, rate: 1 })
    // 未出现的元素组为空表（而非 undefined）
    expect(result.realmByElement.WATER).toEqual({})
  })

  it("deathCause 全死因行都有（即使某死因零样本）", () => {
    const result = aggregate([sample({ deathCause: "old_age" })])

    expect(result.deathCause.old_age).toEqual({ count: 1, rate: 1 })
  })

  it("intelligence / cultivationInsightCount 数值摘要聚合正确", () => {
    const result = aggregate([
      sample({ intelligence: 8, cultivationInsightCount: 0 }),
      sample({ intelligence: 12, cultivationInsightCount: 5 }),
      sample({ intelligence: 12, cultivationInsightCount: 7 }),
    ])

    expect(result.intelligence).toMatchObject({ count: 3, min: 8, max: 12, average: 32 / 3 })
    expect(result.cultivationInsightCount).toMatchObject({ count: 3, min: 0, max: 7, average: 4 })
  })

  it("insightByIntelligence：按原始智力十进制字符串分组，finalize 算比率", () => {
    const result = aggregate([
      sample({ intelligence: 10, cultivationInsightCount: 3 }),
      sample({ intelligence: 10, cultivationInsightCount: 5 }),
      sample({ intelligence: 12, cultivationInsightCount: 0 }),
      sample({ intelligence: 9, cultivationInsightCount: 2 }),
    ])

    expect(result.insightByIntelligence["10"]).toEqual({
      runs: 2,
      occurrences: 8,
      averagePerRun: 4,
    })
    expect(result.insightByIntelligence["12"]).toEqual({
      runs: 1,
      occurrences: 0,
      averagePerRun: 0,
    })
    expect(result.insightByIntelligence["9"]).toEqual({
      runs: 1,
      occurrences: 2,
      averagePerRun: 2,
    })
    // 只包含出现过的智力值，无预置行
    expect(Object.keys(result.insightByIntelligence).sort()).toEqual(["10", "12", "9"])
  })

  it("空样本 ⇒ insightByIntelligence 为空表（不产生 NaN）", () => {
    const result = aggregate([])
    expect(result.insightByIntelligence).toEqual({})
  })

  it("结果为纯数据、可 JSON 序列化", () => {
    const result = aggregate([sample({ intelligence: 10, cultivationInsightCount: 1 })])
    expect(() => JSON.stringify(result)).not.toThrow()
    const parsed = JSON.parse(JSON.stringify(result)) as FullLifeSimulationResult
    expect(parsed.outcomeTotals).toEqual({})
    expect(parsed.insightByIntelligence["10"]).toEqual({
      runs: 1,
      occurrences: 1,
      averagePerRun: 1,
    })
  })
})
