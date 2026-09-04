import { describe, expect, it } from "vitest"
import { fullLifeAggregator } from "./FullLifeAggregator.ts"
import type { FullLifeSample, FullLifeSimulationResult } from "./FullLifeTypes.ts"
import type { SimulationRunContext } from "../../core/SimulationTypes.ts"

function contextAt(runIndex: number): SimulationRunContext {
  return { runIndex, seed: 42 + runIndex }
}

function sample(overrides: Partial<FullLifeSample> = {}): FullLifeSample {
  return {
    mainRootElement: "木",
    naturalLifespan: 80,
    deathAge: 80,
    deathCause: "寿尽",
    finalRealm: "凡人",
    finalStage: "凡人",
    finalPhase: null,
    finalExp: 120,
    stageBreakthroughs: 0,
    phaseBreakthroughs: 0,
    eventCounts: { 平淡的一天: 50 },
    outcomeCounts: {},
    intelligence: 10,
    cultivationInsightCount: 3,
    // 底样保持守恒：无事件 + 终值 = 生产 RESOURCE_CONFIG 初值
    finalResources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 },
    finalActiveTechniqueId: null,
    resourceEvents: {},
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
    expect(result.deathCause.寿尽).toEqual({ count: 0, rate: 0 })
    expect(result.finalRealm).toEqual({})
    // v0.9 + v0.11：空样本时资源摘要四行齐全、count 0
    expect(Object.keys(result.resources)).toEqual(["气血", "灵石", "声望", "真气"])
    expect(result.resources.气血).toEqual({ count: 0, sum: 0, min: 0, max: 0, average: 0 })
  })

  it("resources 每种资源独立 NumericSummary 聚合（v0.9；v0.11 真气同表）", () => {
    const result = aggregate([
      sample({ finalResources: { 气血: 90, 灵石: 4, 声望: 25, 真气: 12 } }),
      sample({ finalResources: { 气血: 62, 灵石: 18, 声望: -40, 真气: 0 } }),
      sample({ finalResources: { 气血: 75, 灵石: 0, 声望: 90, 真气: 7 } }),
    ])

    expect(result.resources.气血).toEqual({ count: 3, sum: 227, min: 62, max: 90, average: 227 / 3 })
    expect(result.resources.灵石).toEqual({ count: 3, sum: 22, min: 0, max: 18, average: 22 / 3 })
    expect(result.resources.声望).toEqual({ count: 3, sum: 75, min: -40, max: 90, average: 25 })
    expect(result.resources.真气).toEqual({ count: 3, sum: 19, min: 0, max: 12, average: 19 / 3 })
  })

  it("total / naturalLifespan / deathAge / finalExp 聚合正确", () => {
    const result = aggregate([
      sample({ naturalLifespan: 62, deathAge: 80, finalExp: 100 }),
      sample({ naturalLifespan: 98, deathAge: 80, finalExp: 200 }),
    ])

    expect(result.total).toBe(2)
    // v0.12：天生寿元独立聚合（延寿内容上线后 deathAge 将偏离它）
    expect(result.naturalLifespan).toMatchObject({ count: 2, min: 62, max: 98, average: 80 })
    expect(result.deathAge).toMatchObject({ count: 2, min: 80, max: 80, average: 80 })
    expect(result.finalExp).toMatchObject({ count: 2, min: 100, max: 200, average: 150 })
  })

  it("finalRealm 动态键计数，rate 以 total 为分母", () => {
    const result = aggregate([
      sample({ finalRealm: "凡人" }),
      sample({ finalRealm: "炼气:初期" }),
      sample({ finalRealm: "凡人" }),
    ])

    expect(result.finalRealm["凡人"]).toEqual({ count: 2, rate: 2 / 3 })
    expect(result.finalRealm["炼气:初期"]).toEqual({ count: 1, rate: 1 / 3 })
  })

  it("eventTotals 跨局累计（不折算 rate）", () => {
    const result = aggregate([
      sample({ eventCounts: { 平淡的一天: 50, 潜心修炼: 10 } }),
      sample({ eventCounts: { 平淡的一天: 30 } }),
    ])

    expect(result.eventTotals).toEqual({ 平淡的一天: 80, 潜心修炼: 10 })
  })

  it("outcomeTotals 按稳定复合键跨局累计（不折算 rate）", () => {
    const result = aggregate([
      sample({ outcomeCounts: {
        "杂役磨砺:坚持磨炼": 12,
        "萍水相逢:擦肩而过": 2,
      } }),
      sample({ outcomeCounts: {
        "杂役磨砺:坚持磨炼": 8,
        "杂役磨砺:勉强完成": 4,
      } }),
    ])

    expect(result.outcomeTotals).toEqual({
      "杂役磨砺:坚持磨炼": 20,
      "萍水相逢:擦肩而过": 2,
      "杂役磨砺:勉强完成": 4,
    })
  })

  it("realmByElement 交叉：rate 以该主灵根人数为分母", () => {
    const result = aggregate([
      sample({ mainRootElement: "木", finalRealm: "凡人" }),
      sample({ mainRootElement: "木", finalRealm: "炼气:初期" }),
      sample({ mainRootElement: "火", finalRealm: "凡人" }),
    ])

    expect(result.realmByElement.木["凡人"]).toEqual({ count: 1, rate: 0.5 })
    expect(result.realmByElement.木["炼气:初期"]).toEqual({ count: 1, rate: 0.5 })
    expect(result.realmByElement.火["凡人"]).toEqual({ count: 1, rate: 1 })
    // 未出现的元素组为空表（而非 undefined）
    expect(result.realmByElement.水).toEqual({})
  })

  it("deathCause 全死因行都有（即使某死因零样本）", () => {
    const result = aggregate([sample({ deathCause: "寿尽" })])

    expect(result.deathCause.寿尽).toEqual({ count: 1, rate: 1 })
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

describe("fullLifeAggregator 功法统计（v0.15）", () => {
  it("主修功法分布 / 无功法结局 / 按功法修为均值 / 主灵根映射交叉", () => {
    const result = aggregate([
      sample({ mainRootElement: "木", finalActiveTechniqueId: "青木引气诀", finalExp: 100 }),
      sample({ mainRootElement: "木", finalActiveTechniqueId: "青木引气诀", finalExp: 300 }),
      sample({ mainRootElement: "土", finalActiveTechniqueId: "厚土培元功", finalExp: 200 }),
      sample({ finalActiveTechniqueId: null, finalExp: 50 }),
    ])

    // 功法分布：rate 以 total 为分母；"null" 键即无功法结局
    expect(result.finalTechnique).toEqual({
      青木引气诀: { count: 2, rate: 0.5 },
      厚土培元功: { count: 1, rate: 0.25 },
      null: { count: 1, rate: 0.25 },
    })
    // 按功法的修为均值在 finalize 计算
    expect(result.finalExpByTechnique["青木引气诀"]).toEqual({
      runs: 2,
      totalExp: 400,
      averageExp: 200,
    })
    expect(result.finalExpByTechnique["厚土培元功"]?.averageExp).toBe(200)
    expect(result.finalExpByTechnique["null"]?.averageExp).toBe(50)
    // 主灵根 × 功法交叉：验证生产映射的统计口径
    // （第 4 个样本未覆盖 mainRootElement，默认木灵根 + 无功法）
    expect(result.techniqueByMainRoot["木"]).toEqual({ 青木引气诀: 2, null: 1 })
    expect(result.techniqueByMainRoot["土"]).toEqual({ 厚土培元功: 1 })
    expect(result.techniqueByMainRoot["水"]).toEqual({})
  })
})

describe("fullLifeAggregator 资源守恒观测（切片 4）", () => {
  it("守恒样本 ⇒ checkedRuns = total 且零违规", () => {
    const result = aggregate([sample(), sample({ finalResources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 } })])
    expect(result.resourceConservation.checkedRuns).toBe(2)
    expect(result.resourceConservation.violationCount).toBe(0)
    expect(result.resourceConservation.violations).toEqual([])
  })

  it("无事件但终值 ≠ 配置初值 ⇒ no-event-terminal 违规（初值读生产表）", () => {
    const result = aggregate([
      sample({ finalResources: { 气血: 90, 灵石: 0, 声望: 0, 真气: 0 } }),
    ])
    expect(result.resourceConservation.violationCount).toBe(1)
    expect(result.resourceConservation.violations[0]?.reason).toBe("no-event-terminal")
    expect(result.resourceConservation.violations[0]?.resource).toBe("气血")
    expect(result.resourceConservation.violations[0]?.runIndex).toBe(0)
  })

  it("after ≠ before + appliedDelta ⇒ balance 违规", () => {
    const result = aggregate([
      sample({
        finalResources: { 气血: 70, 灵石: 0, 声望: 0, 真气: 0 },
        resourceEvents: {
          气血: [{ before: 100, requestedDelta: -30, appliedDelta: -30, after: 69 }],
        },
      }),
    ])
    const reasons = result.resourceConservation.violations.map((violation) => violation.reason)
    expect(reasons).toContain("balance")
    expect(reasons).toContain("terminal-mismatch")
  })

  it("链断裂（后一 before ≠ 前一 after）⇒ chain-continuity 违规", () => {
    const result = aggregate([
      sample({
        finalResources: { 气血: 40, 灵石: 0, 声望: 0, 真气: 0 },
        resourceEvents: {
          气血: [
            { before: 100, requestedDelta: -30, appliedDelta: -30, after: 70 },
            { before: 69, requestedDelta: -30, appliedDelta: -30, after: 39 },
          ],
        },
      }),
    ])
    const reasons = result.resourceConservation.violations.map((violation) => violation.reason)
    expect(reasons).toContain("chain-continuity")
    expect(reasons).toContain("terminal-mismatch")
  })

  it("首链 before ≠ 配置初值 ⇒ chain-start 违规；越界 after ⇒ bounds 违规", () => {
    const result = aggregate([
      sample({
        finalResources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 },
        resourceEvents: {
          气血: [{ before: 99, requestedDelta: 1, appliedDelta: 1, after: 100 }],
        },
      }),
    ])
    const reasons = result.resourceConservation.violations.map((violation) => violation.reason)
    expect(reasons).toContain("chain-start")

    const outOfBounds = aggregate([
      sample({
        finalResources: { 气血: 101, 灵石: 0, 声望: 0, 真气: 0 },
        resourceEvents: {
          气血: [{ before: 100, requestedDelta: 5, appliedDelta: 5, after: 105 }],
        },
      }),
    ])
    expect(
      outOfBounds.resourceConservation.violations.some((violation) => violation.reason === "bounds"),
    ).toBe(true)
  })

  it("违规超过截断上限仍全量计数（violationCount 与 violations.length 解耦）", () => {
    const brokenSamples = Array.from({ length: 20 }, () =>
      sample({ finalResources: { 气血: 0, 灵石: 0, 声望: 0, 真气: 0 } }),
    )
    const result = aggregate(brokenSamples)
    expect(result.resourceConservation.violationCount).toBeGreaterThanOrEqual(20)
    expect(result.resourceConservation.violations.length).toBeLessThanOrEqual(
      result.resourceConservation.violationCount,
    )
  })
})
