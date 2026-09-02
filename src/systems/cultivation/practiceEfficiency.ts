import { AFFINITY_KEY_BY_ELEMENT } from "../../data/reincarnation.ts"
import { CULTIVATION_EFFICIENCY_CONFIG } from "../../data/cultivation-efficiency.ts"
import { WORLD_CONFIG } from "../../data/world.ts"
import type { WorldTablesConfig } from "../../engine/world/world.types.ts"
import type {
  CultivationEfficiencyConfig,
  PracticeEfficiencyBreakdown,
  PracticeEfficiencyInput,
} from "./cultivation-efficiency.types.ts"
import { validateCultivationEfficiencyConfig } from "./validateCultivationEfficiencyConfig.ts"
import { validateWorldTables } from "../world/validateWorldTables.ts"

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * 修炼效率纯计算（v0.13）：功法五行 × 角色亲和度 × 世界参数 ⇒
 * 功法修炼速度倍率及其上限。供未来功法系统结算调用。
 *
 * 公式（全部系数与边界经 config 注入）：
 *
 *   affinitySpeedBonusBps  = clamp(round(score × 速度系数), 亲和界)
 *   affinitySpeedCapBonus  = clamp(round(score × 上限系数), 亲和界)
 *   worldSpeedBonus        = 浓度速度加成 + 背景速度加成
 *   nativeMultiplierBps    = clamp(基数 + 亲和速度 + 世界速度, native界)
 *   configuredCapBps       = clamp(baseCap + 亲和上限 + 世界上限, cap界)
 *   speedCapBps            = max(native, configuredCap)
 *   uncappedMultiplierBps  = native + (otherSpeedBonusBps ?? 0)
 *   finalMultiplierBps     = clamp(uncapped, finalMin, speedCap)
 *
 * 核心不变式（测试锁定）：
 * - 亲和度与世界允许产生负面效果，但最终倍率不得低于 finalMin（5000）；
 * - 最终倍率不得超过有效上限 speedCap；
 * - 先天与世界的固有加成（native）不被它们共同算出的上限反向截断：
 *   speedCap >= native 恒成立，otherSpeedBonus 只消耗上限余量。
 *
 * 纯函数契约：不读全局状态、不消耗 RNG、不修改输入、不缓存派生结果。
 */
export function calculatePracticeEfficiency(
  input: PracticeEfficiencyInput,
  config: CultivationEfficiencyConfig = CULTIVATION_EFFICIENCY_CONFIG,
  tables: WorldTablesConfig = WORLD_CONFIG,
): PracticeEfficiencyBreakdown {
  const configErrors = validateCultivationEfficiencyConfig(config)
  if (configErrors.length > 0) {
    throw new RangeError(`修炼效率配置非法：${configErrors.join("；")}`)
  }
  const tableErrors = validateWorldTables(tables)
  if (tableErrors.length > 0) {
    throw new RangeError(`世界参数配置非法：${tableErrors.join("；")}`)
  }

  const { baseSpeedCapBps } = input
  if (!Number.isInteger(baseSpeedCapBps)) {
    throw new RangeError(`baseSpeedCapBps 必须为有限整数，收到 ${baseSpeedCapBps}`)
  }
  const otherSpeedBonusBps = input.otherSpeedBonusBps ?? 0
  if (!Number.isInteger(otherSpeedBonusBps)) {
    throw new RangeError(
      `otherSpeedBonusBps 必须为有限整数，收到 ${input.otherSpeedBonusBps}`,
    )
  }

  // 功法五行 → 亲和度键：沿用唯一映射表，不建第二套
  const affinityScore = input.affinity[AFFINITY_KEY_BY_ELEMENT[input.techniqueElement]]

  const qiConcentration = tables.qiConcentration[input.world.qiConcentrationId]
  if (qiConcentration === undefined) {
    throw new RangeError(`未知的灵气浓度 ID：${input.world.qiConcentrationId}`)
  }
  const background = tables.background[input.world.backgroundId]
  if (background === undefined) {
    throw new RangeError(`未知的世界背景 ID：${input.world.backgroundId}`)
  }

  const affinitySpeedBonusBps = clamp(
    Math.round(affinityScore * config.affinitySpeedBpsPerPoint),
    config.affinitySpeedBonusMinBps,
    config.affinitySpeedBonusMaxBps,
  )
  const affinitySpeedCapBonusBps = clamp(
    Math.round(affinityScore * config.affinitySpeedCapBpsPerPoint),
    config.affinityCapBonusMinBps,
    config.affinityCapBonusMaxBps,
  )

  const worldSpeedBonusBps = qiConcentration.speedBonusBps + background.speedBonusBps
  const worldSpeedCapBonusBps =
    qiConcentration.speedCapBonusBps + background.speedCapBonusBps

  const nativeMultiplierBps = clamp(
    config.nativeMultiplierBaseBps
      + affinitySpeedBonusBps
      + worldSpeedBonusBps,
    config.nativeMultiplierMinBps,
    config.nativeMultiplierMaxBps,
  )
  const configuredCapBps = clamp(
    baseSpeedCapBps + affinitySpeedCapBonusBps + worldSpeedCapBonusBps,
    config.configuredCapMinBps,
    config.configuredCapMaxBps,
  )
  const speedCapBps = Math.max(nativeMultiplierBps, configuredCapBps)

  const uncappedMultiplierBps = nativeMultiplierBps + otherSpeedBonusBps
  const finalMultiplierBps = clamp(
    uncappedMultiplierBps,
    config.finalMultiplierMinBps,
    speedCapBps,
  )

  return {
    affinityScore,
    affinitySpeedBonusBps,
    affinitySpeedCapBonusBps,
    worldSpeedBonusBps,
    worldSpeedCapBonusBps,
    nativeMultiplierBps,
    configuredCapBps,
    speedCapBps,
    uncappedMultiplierBps,
    finalMultiplierBps,
  }
}
