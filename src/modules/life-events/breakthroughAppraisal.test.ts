import { describe, expect, it } from "vitest"
import { TICKS_PER_SEASON, TICKS_PER_YEAR } from "../../core/index.ts"
import {
  computeLifespanUrgencyWeight,
  computePhaseBreakthroughAppraisal,
  isLifespanGuaranteed,
  remainingLifespanSeasons,
  selectOne,
  selectPhaseBreakthroughOutcome,
} from "./index.ts"
import type { LifeEventContext, LifeEventPoolDefinition } from "./index.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { StubRng } from "../../testing/stubRng.ts"

function buildContext(overrides: {
  grade?: "天" | "地" | "玄" | "黄" | "凡" | null
  worldBps?: number
  exp?: number
  requiredExp?: number
  affinity?: number
  attrs?: Partial<{ constitution: number; intelligence: number; willpower: number; charisma: number; luck: number }>
  age?: number
  lifespanLimit?: number
  ticks?: number
} = {}): LifeEventContext {
  const base = createTestGameState({
    year: overrides.age ?? 20,
    player: {
      cultivation: { stage: "炼气", phase: "初期", exp: overrides.exp ?? 300 },
    },
  })
  return {
    ...base,
    time: {
      year: overrides.age ?? 20,
      ticks: overrides.ticks ?? (overrides.age ?? 20) * TICKS_PER_YEAR,
    },
    player: {
      ...base.player,
      age: overrides.age ?? 20,
      life: { status: "alive", lifespanLimit: overrides.lifespanLimit ?? 70 },
      innate: {
        ...base.player.innate,
        mainRootElement: "火",
        elementAffinity: {
          木: 330,
          火: overrides.affinity ?? 330,
          土: 330,
          金: 330,
          水: 330,
        },
        attributes: {
          constitution: overrides.attrs?.constitution ?? 10,
          intelligence: overrides.attrs?.intelligence ?? 10,
          willpower: overrides.attrs?.willpower ?? 10,
          charisma: overrides.attrs?.charisma ?? 10,
          luck: overrides.attrs?.luck ?? 10,
        },
      },
      cultivation: {
        stage: "炼气",
        phase: "初期",
        exp: overrides.exp ?? 300,
        breakthrough: {
          kind: "phase",
          ready: (overrides.exp ?? 300) >= (overrides.requiredExp ?? 300),
          requiredExp: overrides.requiredExp ?? 300,
        },
      },
      acquired: {
        resources: base.player.acquired.resources,
        techniques: {
          activeTechniqueId: overrides.grade === null ? null : "测试心法",
          activeTechniqueGrade: overrides.grade === undefined ? "凡" : overrides.grade,
          activeTechniqueElement: overrides.grade === null ? null : "火",
        },
      },
    },
    worldCultivation: {
      auraDensity: "灵气平常",
      worldBackground: "百宗并立",
      cultivationSpeedBonusBps: overrides.worldBps ?? 0,
    },
  }
}

const FOUR_OUTCOMES = [
  { id: "破境大成", conditions: [], effects: [] },
  { id: "顺遂破境", conditions: [], effects: [] },
  { id: "勉强冲关", conditions: [], effects: [] },
  { id: "冲关受阻", conditions: [], effects: [] },
] as const

describe("小境界突破 5 因子随机鉴定", () => {
  it("功法品级 / 世界参数 / 修为比值(120%)/ 灵气亲和度 / 先天五维 均严格正向提升鉴定分", () => {
    const baseline = computePhaseBreakthroughAppraisal(buildContext())
    const sum = baseline.probabilities.reduce((a, b) => a + b, 0)
    expect(sum).toBeCloseTo(1, 10)

    const betterGrade = computePhaseBreakthroughAppraisal(buildContext({ grade: "天" }))
    expect(betterGrade.gradeScore).toBeGreaterThan(baseline.gradeScore)
    expect(betterGrade.totalScore).toBeGreaterThan(baseline.totalScore)

    const betterWorld = computePhaseBreakthroughAppraisal(buildContext({ worldBps: 2000 }))
    expect(betterWorld.worldScore).toBeGreaterThan(baseline.worldScore)
    expect(betterWorld.totalScore).toBeGreaterThan(baseline.totalScore)

    const higherExpRatio = computePhaseBreakthroughAppraisal(buildContext({ exp: 360, requiredExp: 300 }))
    expect(higherExpRatio.expRatio).toBeCloseTo(1.2, 6)
    expect(higherExpRatio.expRatioScore).toBe(12)
    expect(higherExpRatio.totalScore).toBe(baseline.totalScore + 12)

    const higherAffinity = computePhaseBreakthroughAppraisal(buildContext({ affinity: 700 }))
    expect(higherAffinity.affinityScore).toBeGreaterThan(baseline.affinityScore)
    expect(higherAffinity.totalScore).toBeGreaterThan(baseline.totalScore)

    const higherInnate = computePhaseBreakthroughAppraisal(
      buildContext({ attrs: { constitution: 14, intelligence: 14, willpower: 14, charisma: 14, luck: 14 } }),
    )
    expect(higherInnate.innateScore).toBeGreaterThan(baseline.innateScore)
    expect(higherInnate.totalScore).toBeGreaterThan(baseline.totalScore)

    // 综合条件更优时，高档成功率（破境大成+顺遂破境）上升，失败率下降
    const highSuccess = (a: ReturnType<typeof computePhaseBreakthroughAppraisal>) =>
      a.probabilities[0] + a.probabilities[1]
    const elite = computePhaseBreakthroughAppraisal(
      buildContext({
        grade: "天",
        worldBps: 2500,
        exp: 420,
        requiredExp: 300,
        affinity: 800,
        attrs: { constitution: 15, intelligence: 15, willpower: 15, charisma: 15, luck: 15 },
      }),
    )
    expect(highSuccess(elite)).toBeGreaterThan(highSuccess(baseline))
    expect(elite.probabilities[3]).toBeLessThan(baseline.probabilities[3])
    expect(elite.probabilities.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
  })

  it("selectPhaseBreakthroughOutcome 恰好消耗 1 次 rng.next() 并按区间命中 4 分支", () => {
    const ctx = buildContext({ grade: "玄", exp: 360, requiredExp: 300 })
    const rngLow = new StubRng([0.0])
    expect(selectPhaseBreakthroughOutcome(FOUR_OUTCOMES, ctx, rngLow).id).toBe("破境大成")
    expect(rngLow.nextCalls).toBe(1)

    const rngHigh = new StubRng([0.9999])
    expect(selectPhaseBreakthroughOutcome(FOUR_OUTCOMES, ctx, rngHigh).id).toBe("冲关受阻")
    expect(rngHigh.nextCalls).toBe(1)
  })
})

describe("寿尽渡劫剩余寿元季数、动态权重与倒数第二季必触发", () => {
  const urgency = { windowSeasons: 12, guaranteedAtOrBelowSeasons: 2, maxWeightMultiplier: 12 } as const

  it("精确计算距离寿尽的剩余季数（67春=12，67夏=11，69秋=2倒数第二季，69冬=1）", () => {
    expect(remainingLifespanSeasons(67, 70, 0)).toBe(12)
    expect(remainingLifespanSeasons(67, 70, TICKS_PER_SEASON)).toBe(11)
    expect(remainingLifespanSeasons(69, 70, 2 * TICKS_PER_SEASON)).toBe(2)
    expect(remainingLifespanSeasons(69, 70, 3 * TICKS_PER_SEASON)).toBe(1)
    expect(remainingLifespanSeasons(70, 70, 0)).toBe(0)

    expect(isLifespanGuaranteed(3, urgency)).toBe(false)
    expect(isLifespanGuaranteed(2, urgency)).toBe(true)
    expect(isLifespanGuaranteed(1, urgency)).toBe(true)
    expect(isLifespanGuaranteed(0, urgency)).toBe(false)
  })

  it("剩余寿元越少权重严格越高，且倒数第二个季强制优先命中", () => {
    const w11 = computeLifespanUrgencyWeight(60, 11, urgency)
    const w8 = computeLifespanUrgencyWeight(60, 8, urgency)
    const w4 = computeLifespanUrgencyWeight(60, 4, urgency)
    const w2 = computeLifespanUrgencyWeight(60, 2, urgency)
    expect(w11).toBe(60)
    expect(w8).toBeGreaterThan(w11)
    expect(w4).toBeGreaterThan(w8)
    expect(w2).toBeGreaterThan(w4)

    const pool: LifeEventPoolDefinition = {
      id: "修炼",
      order: 20,
      conditions: [],
      selection: { draws: 1, triggerChance: 1, replacement: false },
      events: [
        { id: "常规修炼", conditions: [], weight: 99999, effects: [] },
        {
          id: "寿尽渡劫",
          conditions: [
            { type: "breakthrough.ready", kind: "stage" },
            { type: "life.remaining_years_under", years: 3 },
          ],
          weight: 60,
          lifespanUrgency: urgency,
          effects: [{ type: "cultivation.major_breakthrough" }],
        },
      ],
    }

    const base = createTestGameState({
      year: 69,
      player: { cultivation: { stage: "炼气", phase: "大圆满", exp: 3000 } },
    })
    const secondLastSeasonCtx: LifeEventContext = {
      ...base,
      time: { year: 69, ticks: 69 * TICKS_PER_YEAR + 2 * TICKS_PER_SEASON },
      player: {
        ...base.player,
        age: 69,
        life: { status: "alive", lifespanLimit: 70 },
        cultivation: {
          stage: "炼气",
          phase: "大圆满",
          exp: 3000,
          breakthrough: { kind: "stage", ready: true, requiredExp: 2400 },
        },
      },
    }
    const rng = new StubRng([])
    const picked = selectOne(secondLastSeasonCtx, pool, new Set(), rng)
    expect(picked?.id).toBe("寿尽渡劫")
    // 唯一必触发候选直接返回，不依赖权重骰
    expect(rng.nextCalls).toBe(0)
  })
})
