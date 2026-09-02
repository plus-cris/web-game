import { CULTIVATION_EFFICIENCY_CONFIG } from "../../data/cultivation-efficiency.ts"
import { WORLD_CONFIG } from "../../data/world.ts"
import type { Element } from "../../engine/CharacterProfile.ts"
import type { GameState } from "../../engine/GameState.ts"
import type {
  CultivationGainModifier,
  GlobalModifiers,
} from "../../engine/modifiers/modifier.types.ts"
import type { WorldTablesConfig } from "../../engine/world/world.types.ts"
import type { CultivationEfficiencyConfig } from "./cultivation-efficiency.types.ts"
import { calculatePracticeEfficiency } from "./practiceEfficiency.ts"

/**
 * 全局修正派生选项（v0.14）。
 *
 * 未来正式功法系统接入点：功法数据表提供 techniqueElement /
 * baseSpeedCapBps，丹药、阵法等临时加成提供 otherSpeedBonusBps，
 * 替换默认来源即可——派生函数本身的公式不再改动。
 *
 * cultivationGain 允许（主要供测试）直接注入完整快照：提供时跳过
 * 派生，其余参数不再读取。注入快照的 multiplierBps 合法性由
 * settleCultivationGain 在结算时校验。
 */
export interface GlobalModifierRuntimeOptions {
  /** 直接注入完整修为修正快照：提供时跳过派生（测试用中性 ×1 口径） */
  readonly cultivationGain?: CultivationGainModifier
  /** 功法五行：默认主灵根（v0.14 暂定，正式功法系统接入后由功法定义覆盖） */
  readonly techniqueElement?: Element
  /** 功法速度上限（BPS）：默认 defaultBaseSpeedCapBps */
  readonly baseSpeedCapBps?: number
  /** 临时速度加成（BPS）：默认 0（v0.14 无丹药 / 阵法来源） */
  readonly otherSpeedBonusBps?: number
  /** 覆盖修炼效率系数表（测试注入） */
  readonly efficiency?: CultivationEfficiencyConfig
  /** 覆盖世界参数表（测试注入） */
  readonly worldTables?: WorldTablesConfig
}

/**
 * 中性修为修正（×1）：基准倍率与上限都取 nativeMultiplierBaseBps。
 * techniqueElement 仅为快照记录字段、不参与结算，取默认测试命格的
 * 主灵根「土」；resolver 层直接调用的缺省口径与测试统一使用本快照。
 */
export const NEUTRAL_CULTIVATION_GAIN: CultivationGainModifier = {
  techniqueElement: "土",
  multiplierBps: CULTIVATION_EFFICIENCY_CONFIG.nativeMultiplierBaseBps,
  speedCapBps: CULTIVATION_EFFICIENCY_CONFIG.nativeMultiplierBaseBps,
}

/**
 * 从 GameState 派生全局修正快照（v0.14）：唯一公式源是
 * calculatePracticeEfficiency（v0.13），本函数只负责挑选输入——
 * 禁止在此复制倍率公式。
 *
 * v0.14 暂定规则：
 * - techniqueElement = 主灵根；
 * - baseSpeedCapBps = defaultBaseSpeedCapBps（15000）；
 * - otherSpeedBonusBps = 0。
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

  const efficiency = options.efficiency ?? CULTIVATION_EFFICIENCY_CONFIG
  const techniqueElement = options.techniqueElement ?? state.player.innate.mainRootElement
  const breakdown = calculatePracticeEfficiency(
    {
      affinity: state.player.innate.affinity,
      techniqueElement,
      world: state.world,
      baseSpeedCapBps: options.baseSpeedCapBps ?? efficiency.defaultBaseSpeedCapBps,
      otherSpeedBonusBps: options.otherSpeedBonusBps ?? 0,
    },
    efficiency,
    options.worldTables ?? WORLD_CONFIG,
  )

  return {
    cultivationGain: {
      techniqueElement,
      multiplierBps: breakdown.finalMultiplierBps,
      speedCapBps: breakdown.speedCapBps,
    },
  }
}
