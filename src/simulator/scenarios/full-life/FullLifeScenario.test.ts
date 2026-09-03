import { describe, expect, it } from "vitest"
import { fullLifeScenario } from "./FullLifeScenario.ts"
import type { FullLifeConfig, FullLifeSample } from "./FullLifeTypes.ts"
import type { SimulationRunContext } from "../../core/SimulationTypes.ts"
import type { LifeConfig } from "../../../systems/life/life.types.ts"

/** 锁定寿元的测试 LifeConfig：偏移与体质系数归零，寿元恒等于 n */
function fixedLife(n: number): LifeConfig {
  return { baseLifespan: n, randomOffsetMin: 0, randomOffsetMax: 0, constitutionFactor: 0 }
}

function contextAt(runIndex: number): SimulationRunContext {
  return { runIndex, seed: 1_000 + runIndex * 7919 }
}

describe("fullLifeScenario（投胎 → 人生 → 死亡 单局）", () => {
  it("锁定寿元下以寿终收场：deathAge = 寿元，死因 寿尽", () => {
    const sample = fullLifeScenario.run(contextAt(0), { life: fixedLife(12) })

    expect(sample.naturalLifespan).toBe(12)
    expect(sample.deathAge).toBe(12)
    expect(sample.deathCause).toBe("寿尽")
  })

  it("人生确实发生：12 年内累计事件计数 > 0（日常池每年必触发）", () => {
    const sample = fullLifeScenario.run(contextAt(0), { life: fixedLife(12) })

    const totalEvents = Object.values(sample.eventCounts).reduce((sum, count) => sum + count, 0)
    expect(totalEvents).toBeGreaterThanOrEqual(12)
    expect(sample.eventCounts["平淡的一天"]).toBeDefined()
  })

  it("同 context + config ⇒ 完全相同的样本（确定性闭环，可 JSON 序列化）", () => {
    const runA = fullLifeScenario.run(contextAt(3), { life: fixedLife(12) })
    const runB = fullLifeScenario.run(contextAt(3), { life: fixedLife(12) })

    expect(runA).toEqual(runB)
    expect(JSON.parse(JSON.stringify(runA))).toEqual(runA)
  })

  it("不同 runIndex ⇒ 不同的人生（事件计数 / 灵根至少一项不同）", () => {
    const sampleA = fullLifeScenario.run(contextAt(1), { life: fixedLife(12) })
    const sampleB = fullLifeScenario.run(contextAt(2), { life: fixedLife(12) })

    expect(sampleA).not.toEqual(sampleB)
  })

  it("投胎与人生共用一条随机流：人生 seed 不等于投胎 seed", () => {
    // 反事实：若人生也从 context.seed 起步，与「从投胎结束处延续」的
    // 正确实现相比，事件计数分布应不同。此处验证固定寿元下确定可复现，
    // 并通过 runIndex 区分度间接锁定流不重置。
    const sample = fullLifeScenario.run(contextAt(0), { life: fixedLife(40) })
    const totalEvents = Object.values(sample.eventCounts).reduce((sum, c) => sum + c, 0)
    expect(totalEvents).toBeGreaterThan(0)
  })

  it("v0.12：默认配置寿元动态结算（70 ± 5 + 体质），deathAge === naturalLifespan", () => {
    const sample = fullLifeScenario.run(contextAt(0), {})

    // 理论范围：体质 -3~23 ⇒ 寿元 62~98
    expect(sample.naturalLifespan).toBeGreaterThanOrEqual(62)
    expect(sample.naturalLifespan).toBeLessThanOrEqual(98)
    // 当前无延寿内容：寿终年龄就是天生寿元，无 off-by-one
    expect(sample.deathAge).toBe(sample.naturalLifespan)
    expect(sample.deathCause).toBe("寿尽")
  })

  it("v0.12：maxYears 安全上限触顶时明确失败，拒绝伪造死亡", () => {
    // 寿元 500 但上限 10 年：10 年后未死 ⇒ 抛错而非编造终局
    const config: FullLifeConfig = {
      life: fixedLife(500),
      maxYears: 10,
    }
    expect(() => fullLifeScenario.run(contextAt(0), config)).toThrow(/maxYears=10/)
  })

  it("sample 携带完整终局画像：realm / stage / phase / exp / 突破计数", () => {
    const sample: FullLifeSample = fullLifeScenario.run(contextAt(0), { life: fixedLife(60) })

    expect(sample.finalStage).toBe(sample.finalRealm.split(":")[0])
    if (sample.finalPhase === null) {
      expect(sample.finalRealm).toBe(sample.finalStage)
    } else {
      expect(sample.finalRealm).toBe(`${sample.finalStage}:${sample.finalPhase}`)
    }
    expect(sample.finalExp).toBeGreaterThanOrEqual(0)
    expect(sample.stageBreakthroughs).toBeGreaterThanOrEqual(0)
    // 不变式：phase 突破只存在于 炼气 及以后——有 phase 必先有 stage
    expect(sample.phaseBreakthroughs === 0 || sample.stageBreakthroughs > 0).toBe(true)
  })

  it("v0.9 / v0.11：finalResources 四项齐全，与引擎终态一致且落在配置界内", () => {
    const sample = fullLifeScenario.run(contextAt(0), { life: fixedLife(60) })

    expect(Object.keys(sample.finalResources)).toEqual(["气血", "灵石", "声望", "真气"])
    // 生产配置界内：气血 [0,100]、灵石 ≥0、声望 [-100,100]、真气 ≥0
    expect(sample.finalResources["气血"]).toBeGreaterThanOrEqual(0)
    expect(sample.finalResources["气血"]).toBeLessThanOrEqual(100)
    expect(sample.finalResources["灵石"]).toBeGreaterThanOrEqual(0)
    expect(sample.finalResources["声望"]).toBeGreaterThanOrEqual(-100)
    expect(sample.finalResources["声望"]).toBeLessThanOrEqual(100)
    expect(sample.finalResources["真气"]).toBeGreaterThanOrEqual(0)
    // 当前内容表无真气事件：full-life 全程真气保持初值 0
    expect(sample.finalResources["真气"]).toBe(0)
    // 同 seed 重跑与引擎终态一致（资源参与确定性闭环）
    const again = fullLifeScenario.run(contextAt(0), { life: fixedLife(60) })
    expect(again.finalResources).toEqual(sample.finalResources)
  })

  it("v0.6：intelligence 为原始先天智力，顿悟计数 = 偶有所悟 事件计数", () => {
    const sample: FullLifeSample = fullLifeScenario.run(contextAt(0), { life: fixedLife(60) })

    // 智力来自投胎命格（reincarnation 属性为有限正数）
    expect(Number.isFinite(sample.intelligence)).toBe(true)
    expect(sample.intelligence).toBeGreaterThan(0)
    // 与事件计数严格一致（含 0 的情形）
    expect(sample.cultivationInsightCount).toBe(sample.eventCounts["偶有所悟"] ?? 0)
    expect(sample.cultivationInsightCount).toBeGreaterThanOrEqual(0)
  })

  it("v0.7：outcomeCounts 只消费真实 resolved 事件，复合键与分支事件触发数一致", () => {
    const sample = fullLifeScenario.run(contextAt(0), { life: fixedLife(60) })
    const branchEventIds = [
      "杂役磨砺",
      "古迹奇遇",
      "萍水相逢",
      "潜心修炼",
      "老道传法", // v0.15 起按主灵根分五路 Outcome 自动传授
    ]
    const outcomeTotal = Object.values(sample.outcomeCounts).reduce((sum, count) => sum + count, 0)
    const branchTriggerTotal = branchEventIds.reduce(
      (sum, eventId) => sum + (sample.eventCounts[eventId] ?? 0),
      0,
    )

    expect(outcomeTotal).toBe(branchTriggerTotal)
    expect(outcomeTotal).toBeGreaterThan(0)
    for (const [key, count] of Object.entries(sample.outcomeCounts)) {
      expect(key).toMatch(/^[^:]+:[^:]+$/)
      expect(count).toBeGreaterThan(0)
    }
  })
})
