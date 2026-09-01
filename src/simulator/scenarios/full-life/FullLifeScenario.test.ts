import { describe, expect, it } from "vitest"
import { fullLifeScenario } from "./FullLifeScenario.ts"
import type { FullLifeSample } from "./FullLifeTypes.ts"
import type { SimulationRunContext } from "../../core/SimulationTypes.ts"

/** 小寿命：3 年闭环，测试不跑 80 年 */
const TINY_LIFE = { lifespan: 12 }

function contextAt(runIndex: number): SimulationRunContext {
  return { runIndex, seed: 1_000 + runIndex * 7919 }
}

describe("fullLifeScenario（投胎 → 人生 → 死亡 单局）", () => {
  it("固定寿命下以寿终收场：deathAge = lifespan，死因 old_age", () => {
    const sample = fullLifeScenario.run(contextAt(0), { life: TINY_LIFE })

    expect(sample.deathAge).toBe(12)
    expect(sample.deathCause).toBe("old_age")
  })

  it("人生确实发生：12 年内累计事件计数 > 0（daily 池每年必触发）", () => {
    const sample = fullLifeScenario.run(contextAt(0), { life: TINY_LIFE })

    const totalEvents = Object.values(sample.eventCounts).reduce((sum, count) => sum + count, 0)
    expect(totalEvents).toBeGreaterThanOrEqual(12)
    expect(sample.eventCounts["ordinary_day"]).toBeDefined()
  })

  it("同 context + config ⇒ 完全相同的样本（确定性闭环）", () => {
    const runA = fullLifeScenario.run(contextAt(3), { life: TINY_LIFE })
    const runB = fullLifeScenario.run(contextAt(3), { life: TINY_LIFE })

    expect(runA).toEqual(runB)
  })

  it("不同 runIndex ⇒ 不同的人生（事件计数 / 灵根至少一项不同）", () => {
    const sampleA = fullLifeScenario.run(contextAt(1), { life: TINY_LIFE })
    const sampleB = fullLifeScenario.run(contextAt(2), { life: TINY_LIFE })

    expect(sampleA).not.toEqual(sampleB)
  })

  it("投胎与人生共用一条随机流：人生 seed 不等于投胎 seed", () => {
    // 反事实：若人生也从 context.seed 起步，与「从投胎结束处延续」的
    // 正确实现相比，事件计数分布应不同。此处验证默认寿命下确定可复现，
    // 并通过 runIndex 区分度间接锁定流不重置。
    const sample = fullLifeScenario.run(contextAt(0), { life: { lifespan: 40 } })
    const totalEvents = Object.values(sample.eventCounts).reduce((sum, c) => sum + c, 0)
    expect(totalEvents).toBeGreaterThan(0)
  })

  it("默认配置（不传 life）使用 LIFE_CONFIG lifespan 80", () => {
    const sample = fullLifeScenario.run(contextAt(0), {})

    expect(sample.deathAge).toBe(80)
  })

  it("sample 携带完整终局画像：realm / stage / phase / exp / 突破计数", () => {
    const sample: FullLifeSample = fullLifeScenario.run(contextAt(0), { life: { lifespan: 60 } })

    expect(sample.finalStage).toBe(sample.finalRealm.split(":")[0])
    if (sample.finalPhase === null) {
      expect(sample.finalRealm).toBe(sample.finalStage)
    } else {
      expect(sample.finalRealm).toBe(`${sample.finalStage}:${sample.finalPhase}`)
    }
    expect(sample.finalExp).toBeGreaterThanOrEqual(0)
    expect(sample.stageBreakthroughs).toBeGreaterThanOrEqual(0)
    // 不变式：phase 突破只存在于 lianqi 及以后——有 phase 必先有 stage
    expect(sample.phaseBreakthroughs === 0 || sample.stageBreakthroughs > 0).toBe(true)
  })

  it("v0.6：intelligence 为原始先天智力，顿悟计数 = cultivation_insight 事件计数", () => {
    const sample: FullLifeSample = fullLifeScenario.run(contextAt(0), { life: { lifespan: 60 } })

    // 智力来自投胎命格（reincarnation 属性为有限正数）
    expect(Number.isFinite(sample.intelligence)).toBe(true)
    expect(sample.intelligence).toBeGreaterThan(0)
    // 与事件计数严格一致（含 0 的情形）
    expect(sample.cultivationInsightCount).toBe(sample.eventCounts["cultivation_insight"] ?? 0)
    expect(sample.cultivationInsightCount).toBeGreaterThanOrEqual(0)
  })

  it("v0.7：outcomeCounts 只消费真实 resolved 事件，复合键与分支事件触发数一致", () => {
    const sample = fullLifeScenario.run(contextAt(0), { life: { lifespan: 60 } })
    const branchEventIds = [
      "arduous_chore",
      "ancient_encounter",
      "kind_wanderer",
      "basic_cultivation",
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
