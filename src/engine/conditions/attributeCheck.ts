import type { RandomSource } from "../rng/RandomSource.ts"

/** 随机属性判定的完整事实记录（纯数据，供测试与未来日志复用） */
export interface AttributeCheckResult {
  rawValue: number
  roll: number
  disturbance: number
  effectiveValue: number
  passed: boolean
}

export interface AttributeCheckInput {
  /** 原始属性值（允许负数，不做任何 clamp） */
  rawValue: number
  /** 有效属性需达到的下限（含等号） */
  threshold: number
  /** 扰动率 ∈ [0,1]：有效属性范围 = 原始值的 (1±rate) 倍 */
  disturbanceRate: number
  rng: RandomSource
}

/**
 * 随机属性下限判定原语（v0.6）。
 *
 * 公式固定：
 *   roll         = rng.next()
 *   disturbance  = (roll * 2 - 1) * disturbanceRate
 *   effective    = rawValue * (1 + disturbance)
 *   passed       = effective >= threshold
 *
 * 契约：
 * - 恰好调用一次 rng.next()（disturbanceRate = 0 也消耗——
 *   「执行了随机判定」这一事实本身消耗随机流，保证消耗模式只由
 *   数据声明的条件结构决定）；
 * - 不修改任何入参，不读写 GameState；
 * - 非法数值配置 fail fast 抛 RangeError，不静默修正。
 */
export function evaluateAttributeCheck(input: AttributeCheckInput): AttributeCheckResult {
  const { rawValue, threshold, disturbanceRate, rng } = input

  if (!Number.isFinite(rawValue)) {
    throw new RangeError(`rawValue 必须为有限数值，收到 ${rawValue}`)
  }
  if (!Number.isFinite(threshold)) {
    throw new RangeError(`threshold 必须为有限数值，收到 ${threshold}`)
  }
  if (!Number.isFinite(disturbanceRate) || disturbanceRate < 0 || disturbanceRate > 1) {
    throw new RangeError(`disturbanceRate 必须位于 [0, 1]，收到 ${disturbanceRate}`)
  }

  const roll = rng.next()
  const disturbance = (roll * 2 - 1) * disturbanceRate
  const effectiveValue = rawValue * (1 + disturbance)

  return {
    rawValue,
    roll,
    disturbance,
    effectiveValue,
    passed: effectiveValue >= threshold,
  }
}
