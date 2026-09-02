import type { Affinity, Element } from "../../engine/CharacterProfile.ts"
import type { WorldState } from "../../engine/world/world.types.ts"

/**
 * 修炼效率结算的配置层类型（v0.13）。
 *
 * 生产数值在 src/data/cultivation-efficiency.ts；系数、边界与基础倍率
 * 全部经配置注入，计算函数不得内联魔法数字（AGENTS.md §3c）。
 * 所有 BPS 字段为有限整数，10000 BPS = 100%。
 */
export interface CultivationEfficiencyConfig {
  /** native 倍率基数：亲和度与世界加成前的基准速度（10000 = ×1） */
  nativeMultiplierBaseBps: number
  /** 亲和度 → 速度加成系数（每点亲和度折算的 BPS） */
  affinitySpeedBpsPerPoint: number
  /** 亲和度速度加成下限 / 上限 */
  affinitySpeedBonusMinBps: number
  affinitySpeedBonusMaxBps: number
  /** 亲和度 → 上限加成系数（每点亲和度折算的 BPS） */
  affinitySpeedCapBpsPerPoint: number
  /** 亲和度上限加成下限 / 上限 */
  affinityCapBonusMinBps: number
  affinityCapBonusMaxBps: number
  /** native 倍率的下限 / 上限 */
  nativeMultiplierMinBps: number
  nativeMultiplierMaxBps: number
  /** 有效上限（configuredCap）的下限 / 上限 */
  configuredCapMinBps: number
  configuredCapMaxBps: number
  /** 最终倍率下限（地板）：任何负面组合不得低于此值 */
  finalMultiplierMinBps: number
  /** 默认基础上限：测试与当前内容的统一口径，功法系统接入后由功法定义覆盖 */
  defaultBaseSpeedCapBps: number
}

/**
 * 修炼效率查询输入（v0.13）。
 *
 * - affinity + techniqueElement：以功法五行经 AFFINITY_KEY_BY_ELEMENT
 *   读取对应亲和度，不建立第二套五行 → 键映射；
 * - world：一局游戏的世界事实（GameState.world 的形状）；
 * - baseSpeedCapBps：功法自带的速度上限（未来功法数据表的字段）；
 * - otherSpeedBonusBps：临时速度加成（丹药 / 阵法等），可选。
 */
export interface PracticeEfficiencyInput {
  readonly affinity: Affinity
  readonly techniqueElement: Element
  readonly world: WorldState
  readonly baseSpeedCapBps: number
  readonly otherSpeedBonusBps?: number
}

/** 修炼效率结算明细：全部中间量显式返回，供测试锁定与 UI 展示 */
export interface PracticeEfficiencyBreakdown {
  /** 功法五行对应的亲和度原始分 */
  affinityScore: number
  /** clamp(round(affinityScore × 速度系数), 下限, 上限) */
  affinitySpeedBonusBps: number
  /** clamp(round(affinityScore × 上限系数), 下限, 上限) */
  affinitySpeedCapBonusBps: number
  /** 浓度速度加成 + 背景速度加成 */
  worldSpeedBonusBps: number
  /** 浓度上限加成 + 背景上限加成 */
  worldSpeedCapBonusBps: number
  /** clamp(基数 + 亲和速度 + 世界速度, nativeMin, nativeMax) */
  nativeMultiplierBps: number
  /** clamp(baseSpeedCap + 亲和上限 + 世界上限, capMin, capMax) */
  configuredCapBps: number
  /** max(nativeMultiplier, configuredCap)：先天与世界固有加成不被共同上限反截断 */
  speedCapBps: number
  /** nativeMultiplier + (otherSpeedBonusBps ?? 0)，截断前的速度 */
  uncappedMultiplierBps: number
  /** clamp(uncapped, finalMin, speedCap)：最终修炼速度倍率 */
  finalMultiplierBps: number
}
