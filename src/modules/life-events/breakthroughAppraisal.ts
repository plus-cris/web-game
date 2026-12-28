import { SEASONS_PER_YEAR, TICKS_PER_SEASON } from "../../core/index.ts"
import type { Element } from "../character/index.ts"
import type { RandomSource } from "../rng/index.ts"
import type { LifeEventContext } from "./Query.ts"
import type { LifeEventOutcome } from "./LifeEventDefinition.ts"

/** 寿元将尽动态权重配置。 */
export interface LifespanUrgencyConfig {
  /** 进入动态加权窗口的剩余季数上限（严格小于此值才开始加速加权；3年 = 12季）。 */
  readonly windowSeasons: number
  /** 剩余季数 <= 此值时 100% 必定触发（倒数第二个季 = 2）。 */
  readonly guaranteedAtOrBelowSeasons: number
  /** 临近必触发时相对基础权重的最大倍率。 */
  readonly maxWeightMultiplier: number
}

/** 小境界突破 5 因子随机鉴定参数表（单一数据源，供公式表导出与测试引用）。 */
export const PHASE_BREAKTHROUGH_APPRAISAL_CONFIG = {
  baseScore: 45,
  minTotalScore: 5,
  maxTotalScore: 100,
  /** 因子 1：功法品级加分（无主修 0） */
  gradeScores: {
    "无": 0,
    "凡": 6,
    "黄": 12,
    "玄": 18,
    "地": 24,
    "天": 30,
  },
  /** 因子 2：世界修炼参数加分（灵气浓度+世界背景 BPS 总和 / 250） */
  worldBpsDivisor: 250,
  worldScoreMin: -12,
  worldScoreMax: 14,
  /** 因子 3：当前修为 / 目标修为比值加分（例如 120% → +12，140%+ → +24） */
  expRatioSlope: 60,
  expRatioScoreMin: 0,
  expRatioScoreMax: 24,
  /** 因子 4：灵气亲和度加分（真实亲和度五项总和 1650，单项均值 330） */
  affinityBaseline: 330,
  affinitySlope: 0.03,
  affinityScoreMin: -10,
  affinityScoreMax: 16,
  /** 因子 5：先天五维均值加分（均值基准 10） */
  innateBaseline: 10,
  innateSlope: 2.5,
  innateScoreMin: -12,
  innateScoreMax: 15,
} as const

export interface PhaseBreakthroughAppraisal {
  readonly baseScore: number
  readonly gradeScore: number
  readonly worldScore: number
  readonly expRatioScore: number
  readonly affinityScore: number
  readonly innateScore: number
  readonly totalScore: number
  readonly expRatio: number
  /** 4 档概率（顺序固定：破境大成 / 顺遂破境 / 勉强冲关 / 冲关受阻），总和严格 1.0。 */
  readonly probabilities: readonly [number, number, number, number]
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value))

/** 计算距离 age >= lifespanLimit 还有多少个完整/当前季度（69岁秋=2 为倒数第二个季）。 */
export function remainingLifespanSeasons(age: number, lifespanLimit: number, ticks: number): number {
  const seasonIndexInYear = Math.floor(ticks / TICKS_PER_SEASON) % SEASONS_PER_YEAR
  return Math.max(0, (lifespanLimit - age) * SEASONS_PER_YEAR - seasonIndexInYear)
}

/** 计算寿元将尽动态权重：剩余寿元越少权重严格越高。 */
export function computeLifespanUrgencyWeight(
  baseWeight: number,
  remainingSeasons: number,
  urgency: LifespanUrgencyConfig,
): number {
  if (remainingSeasons <= 0 || remainingSeasons >= urgency.windowSeasons) {
    return baseWeight
  }
  const span = Math.max(1, urgency.windowSeasons - 1 - urgency.guaranteedAtOrBelowSeasons)
  const progress = clamp((urgency.windowSeasons - 1 - remainingSeasons) / span, 0, 1)
  return Math.round(baseWeight * (1 + progress * (urgency.maxWeightMultiplier - 1)))
}

/** 判断事件在当前剩余寿元下是否满足「必触发」门槛。 */
export function isLifespanGuaranteed(
  remainingSeasons: number,
  urgency: LifespanUrgencyConfig | undefined,
): boolean {
  return urgency !== undefined && remainingSeasons > 0 && remainingSeasons <= urgency.guaranteedAtOrBelowSeasons
}

/**
 * 小境界突破 5 因子综合鉴定（纯函数、零 RNG）：
 * 1. 功法品级（无/凡/黄/玄/地/天）
 * 2. 世界修炼参数（灵气浓度 + 世界背景速度加成 BPS）
 * 3. 当前修为 / 目标修为比值（例如 120% 提升 +12 鉴定分）
 * 4. 灵气亲和度（主修功法五行亲和，无主修取主灵根亲和）
 * 5. 先天五维参数均值（体质/智力/意志/魅力/幸运）
 */
export function computePhaseBreakthroughAppraisal(context: LifeEventContext): PhaseBreakthroughAppraisal {
  const cfg = PHASE_BREAKTHROUGH_APPRAISAL_CONFIG
  const grade = context.player.acquired.techniques.activeTechniqueGrade ?? null
  const gradeScore = cfg.gradeScores[grade ?? "无"]

  const worldBps = context.worldCultivation?.cultivationSpeedBonusBps ?? 0
  const worldScore = clamp(Math.round(worldBps / cfg.worldBpsDivisor), cfg.worldScoreMin, cfg.worldScoreMax)

  const requiredExp = context.player.cultivation.breakthrough?.requiredExp ?? null
  const expRatio = requiredExp !== null && requiredExp > 0
    ? context.player.cultivation.exp / requiredExp
    : 1
  const expRatioScore = expRatio <= 1
    ? 0
    : clamp(Math.round((expRatio - 1) * cfg.expRatioSlope), cfg.expRatioScoreMin, cfg.expRatioScoreMax)

  const targetElement: Element = context.player.acquired.techniques.activeTechniqueElement
    ?? context.player.innate.mainRootElement
  const affinityValue = context.player.innate.elementAffinity?.[targetElement] ?? cfg.affinityBaseline
  const affinityScore = clamp(
    Math.round((affinityValue - cfg.affinityBaseline) * cfg.affinitySlope),
    cfg.affinityScoreMin,
    cfg.affinityScoreMax,
  )

  const attrs = context.player.innate.attributes
  const avgInnate = (attrs.constitution + attrs.intelligence + attrs.willpower + attrs.charisma + attrs.luck) / 5
  const innateScore = clamp(
    Math.round((avgInnate - cfg.innateBaseline) * cfg.innateSlope),
    cfg.innateScoreMin,
    cfg.innateScoreMax,
  )

  const totalScore = clamp(
    cfg.baseScore + gradeScore + worldScore + expRatioScore + affinityScore + innateScore,
    cfg.minTotalScore,
    cfg.maxTotalScore,
  )

  const rawGreat = clamp((totalScore - 35) * 0.006, 0.04, 0.38)
  const rawSmooth = clamp(0.20 + (totalScore - 40) * 0.004, 0.14, 0.44)
  const rawFail = clamp(0.50 - totalScore * 0.0045, 0.05, 0.48)
  const rawBarely = Math.max(0.05, 1 - rawGreat - rawSmooth - rawFail)
  const sum = rawGreat + rawSmooth + rawBarely + rawFail

  return {
    baseScore: cfg.baseScore,
    gradeScore,
    worldScore,
    expRatioScore,
    affinityScore,
    innateScore,
    totalScore,
    expRatio,
    probabilities: [
      rawGreat / sum,
      rawSmooth / sum,
      rawBarely / sum,
      rawFail / sum,
    ],
  }
}

/** 消耗恰好 1 次 rng.next()，按 5 因子鉴定出的 4 档概率选出分支。 */
export function selectPhaseBreakthroughOutcome(
  outcomes: readonly LifeEventOutcome[],
  context: LifeEventContext,
  rng: RandomSource,
): LifeEventOutcome {
  if (outcomes.length !== 4) {
    throw new RangeError(`小境界突破鉴定必须恰好配置 4 个分支，实际 ${outcomes.length} 个`)
  }
  const { probabilities } = computePhaseBreakthroughAppraisal(context)
  const roll = rng.next()
  let cumulative = 0
  for (let index = 0; index < 3; index++) {
    cumulative += probabilities[index]!
    if (roll < cumulative) return outcomes[index]!
  }
  return outcomes[3]!
}
