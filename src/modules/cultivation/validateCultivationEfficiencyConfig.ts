import type { CultivationEfficiencyConfig } from "./cultivation-efficiency.types.ts"

/**
 * CultivationEfficiencyConfig 结构校验（v0.13）：
 * - 全部字段为有限整数（BPS / BPS 每点的整数域语义）；
 * - 亲和度系数非负（负系数会使「亲和越高越慢」，与领域语义相反）；
 * - 各组下限 <= 上限；
 * - finalMultiplierMinBps <= nativeMultiplierMinBps：最终倍率地板若高于
 *   native 下限，clamp(x, finalMin, speedCap) 会出现下限 > 上限的矛盾域；
 * - defaultBaseSpeedCapBps 落在 configuredCap 界内（默认口径自身合法）。
 *
 * 返回错误消息列表（空数组 = 合法），风格对齐 validateLifeConfig。
 */
export function validateCultivationEfficiencyConfig(
  config: CultivationEfficiencyConfig,
): string[] {
  const errors: string[] = []

  const integerFields = [
    ["nativeMultiplierBaseBps", config.nativeMultiplierBaseBps],
    ["affinitySpeedBpsPerPoint", config.affinitySpeedBpsPerPoint],
    ["affinitySpeedBonusMinBps", config.affinitySpeedBonusMinBps],
    ["affinitySpeedBonusMaxBps", config.affinitySpeedBonusMaxBps],
    ["affinitySpeedCapBpsPerPoint", config.affinitySpeedCapBpsPerPoint],
    ["affinityCapBonusMinBps", config.affinityCapBonusMinBps],
    ["affinityCapBonusMaxBps", config.affinityCapBonusMaxBps],
    ["nativeMultiplierMinBps", config.nativeMultiplierMinBps],
    ["nativeMultiplierMaxBps", config.nativeMultiplierMaxBps],
    ["configuredCapMinBps", config.configuredCapMinBps],
    ["configuredCapMaxBps", config.configuredCapMaxBps],
    ["finalMultiplierMinBps", config.finalMultiplierMinBps],
    ["defaultBaseSpeedCapBps", config.defaultBaseSpeedCapBps],
  ] as const
  for (const [name, value] of integerFields) {
    if (!Number.isInteger(value)) {
      errors.push(`${name} 必须为有限整数，收到 ${value}`)
    }
  }

  if (
    Number.isInteger(config.affinitySpeedBpsPerPoint)
    && config.affinitySpeedBpsPerPoint < 0
  ) {
    errors.push(
      `affinitySpeedBpsPerPoint 不得为负，收到 ${config.affinitySpeedBpsPerPoint}`,
    )
  }
  if (
    Number.isInteger(config.affinitySpeedCapBpsPerPoint)
    && config.affinitySpeedCapBpsPerPoint < 0
  ) {
    errors.push(
      `affinitySpeedCapBpsPerPoint 不得为负，收到 ${config.affinitySpeedCapBpsPerPoint}`,
    )
  }

  const rangePairs = [
    ["affinitySpeedBonus", config.affinitySpeedBonusMinBps, config.affinitySpeedBonusMaxBps],
    ["affinityCapBonus", config.affinityCapBonusMinBps, config.affinityCapBonusMaxBps],
    ["nativeMultiplier", config.nativeMultiplierMinBps, config.nativeMultiplierMaxBps],
    ["configuredCap", config.configuredCapMinBps, config.configuredCapMaxBps],
  ] as const
  for (const [name, min, max] of rangePairs) {
    if (Number.isInteger(min) && Number.isInteger(max) && min > max) {
      errors.push(`${name} 下限（${min}）不能大于上限（${max}）`)
    }
  }

  if (
    Number.isInteger(config.finalMultiplierMinBps)
    && Number.isInteger(config.nativeMultiplierMinBps)
    && config.finalMultiplierMinBps > config.nativeMultiplierMinBps
  ) {
    errors.push(
      `finalMultiplierMinBps（${config.finalMultiplierMinBps}）不能高于 nativeMultiplierMinBps（${config.nativeMultiplierMinBps}），否则 clamp 域矛盾`,
    )
  }

  if (
    Number.isInteger(config.defaultBaseSpeedCapBps)
    && Number.isInteger(config.configuredCapMinBps)
    && Number.isInteger(config.configuredCapMaxBps)
    && (config.defaultBaseSpeedCapBps < config.configuredCapMinBps
      || config.defaultBaseSpeedCapBps > config.configuredCapMaxBps)
  ) {
    errors.push(
      `defaultBaseSpeedCapBps（${config.defaultBaseSpeedCapBps}）必须落在 configuredCap 界 [${config.configuredCapMinBps}, ${config.configuredCapMaxBps}] 内`,
    )
  }

  return errors
}
