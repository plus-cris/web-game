import { CULTIVATION_EFFICIENCY_CONFIG } from "../../data/cultivation-efficiency.ts"
import { TECHNIQUE_TABLE } from "../../data/techniques.ts"
import { WORLD_CONFIG } from "../../data/world.ts"
import type { GameState } from "../../engine/GameState.ts"
import type {
  CultivationGainModifier,
  GlobalModifiers,
} from "../../engine/modifiers/modifier.types.ts"
import type { TechniqueTableConfig } from "../../engine/techniques/technique.types.ts"
import type { WorldTablesConfig } from "../../engine/world/world.types.ts"
import type { CultivationEfficiencyConfig } from "./cultivation-efficiency.types.ts"
import { calculatePracticeEfficiency } from "./practiceEfficiency.ts"

/**
 * 全局修正派生选项（v0.15）。
 *
 * - techniques：功法内容表（定义 + 主灵根映射），默认生产表；
 * - otherSpeedBonusBps：功法之外的运行时速度加成（BPS，默认 0），
 *   未来丹药 / 阵法等来源在此接入，与功法加成相加后统一受上限截断；
 * - efficiency / worldTables：修炼效率系数与世界参数表（测试注入）。
 *
 * cultivationGain 允许（主要供测试）直接注入完整快照：提供时跳过
 * 派生，其余参数不再读取。注入快照的 multiplierBps 合法性由
 * settleCultivationGain 在结算时校验。
 */
export interface GlobalModifierRuntimeOptions {
  /** 直接注入完整修为修正快照：提供时跳过派生（测试用中性 ×1 口径） */
  readonly cultivationGain?: CultivationGainModifier
  /** 功法内容表：默认生产表 TECHNIQUE_TABLE */
  readonly techniques?: TechniqueTableConfig
  /** 功法之外的运行时速度加成（BPS）：默认 0（v0.15 无丹药 / 阵法来源） */
  readonly otherSpeedBonusBps?: number
  /** 覆盖修炼效率系数表（测试注入） */
  readonly efficiency?: CultivationEfficiencyConfig
  /** 覆盖世界参数表（测试注入） */
  readonly worldTables?: WorldTablesConfig
}

/**
 * 中性修为修正（×1）：无主修功法时的全局口径。倍率与上限都取
 * nativeMultiplierBaseBps，功法事实字段全为 null / 0——不读亲和度与
 * 世界参数（无五行可依），主灵根不得冒充功法五行。
 */
export const NEUTRAL_CULTIVATION_GAIN: CultivationGainModifier = {
  techniqueId: null,
  techniqueElement: null,
  techniqueGrade: null,
  techniqueSpeedBonusBps: 0,
  multiplierBps: CULTIVATION_EFFICIENCY_CONFIG.nativeMultiplierBaseBps,
  speedCapBps: CULTIVATION_EFFICIENCY_CONFIG.nativeMultiplierBaseBps,
}

/**
 * 从 GameState 派生全局修正快照（v0.15）：唯一公式源是
 * calculatePracticeEfficiency（v0.13），本函数只负责挑选输入——
 * 禁止在此复制倍率公式。
 *
 * v0.15 规则：
 * - 无主修功法 ⇒ 中性快照（10000 BPS）：亲和度与世界一律不参与；
 * - 有主修功法 ⇒ 从注入功法表查定义（未知 ID 立即抛 RangeError），
 *   以功法 element + baseSpeedCapBps 结算效率，
 *   otherSpeedBonusBps = 功法 cultivationSpeedBonusBps + 运行时其他加成。
 *
 * 纯函数契约：不修改输入、不消耗 RNG、不缓存结果、同输入同输出。
 * 快照不落 GameState——每次 Effect 结算前按最新状态重新派生。
 */
export function deriveGlobalModifiers(
  state: GameState,
  runtimeConfig?: GlobalModifierRuntimeOptions,
): GlobalModifiers {
  const options = runtimeConfig ?? {}
  if (options.cultivationGain !== undefined) {
    return { cultivationGain: options.cultivationGain }
  }

  const activeTechniqueId = state.player.acquired.techniques.activeTechniqueId
  if (activeTechniqueId === null) {
    return { cultivationGain: NEUTRAL_CULTIVATION_GAIN }
  }

  const table = options.techniques ?? TECHNIQUE_TABLE
  const technique = table.techniques.find((candidate) => candidate.id === activeTechniqueId)
  if (technique === undefined) {
    throw new RangeError(`未知功法 ID：${activeTechniqueId}（不在注入的功法表中）`)
  }

  const breakdown = calculatePracticeEfficiency(
    {
      affinity: state.player.innate.affinity,
      techniqueElement: technique.element,
      world: state.world,
      baseSpeedCapBps: technique.baseSpeedCapBps,
      otherSpeedBonusBps:
        technique.cultivationSpeedBonusBps + (options.otherSpeedBonusBps ?? 0),
    },
    options.efficiency ?? CULTIVATION_EFFICIENCY_CONFIG,
    options.worldTables ?? WORLD_CONFIG,
  )

  return {
    cultivationGain: {
      techniqueId: technique.id,
      techniqueElement: technique.element,
      techniqueGrade: technique.grade,
      techniqueSpeedBonusBps: technique.cultivationSpeedBonusBps,
      multiplierBps: breakdown.finalMultiplierBps,
      speedCapBps: breakdown.speedCapBps,
    },
  }
}
