import type { CultivationEfficiencyConfig } from "../systems/cultivation/cultivation-efficiency.types.ts"

/**
 * v0.13 修炼效率结算参数：亲和度系数、倍率上下界与默认基础上限。
 *
 * 数值口径（整数 BPS，10000 = 100%）：
 * - 亲和度量纲沿用 v0.12 统一四柱公式（五项总和恒 1650，单项可负），
 *   速度系数 4 / 上限系数 6 使主灵根亲和（数百点量级）可折算出
 *   千级 BPS 加成；
 * - 亲和度边界按系数与典型亲和极值取整：速度 [-1200, 4800]、
 *   上限 [-1800, 7200]（+1200 亲和 → +4800/+7200 恰好触顶）；
 * - BPS 地板统一 5000：native、configuredCap、final 的下限一致，
 *   最差组合（负面亲和 + 枯竭 + 断绝）native 低至 5800、有效上限 8200，
 *   仍在域内不触底；
 * - defaultBaseSpeedCapBps = 15000：当前无正式功法数据表时的测试与
 *   内容统一口径，功法系统接入后由功法定义逐本覆盖。
 *
 * 结算逻辑在 systems/cultivation/practiceEfficiency.ts，本表只提供数值。
 */
export const CULTIVATION_EFFICIENCY_CONFIG = {
  nativeMultiplierBaseBps: 10000,
  affinitySpeedBpsPerPoint: 4,
  affinitySpeedBonusMinBps: -1200,
  affinitySpeedBonusMaxBps: 4800,
  affinitySpeedCapBpsPerPoint: 6,
  affinityCapBonusMinBps: -1800,
  affinityCapBonusMaxBps: 7200,
  nativeMultiplierMinBps: 5000,
  nativeMultiplierMaxBps: 25000,
  configuredCapMinBps: 5000,
  configuredCapMaxBps: 30000,
  finalMultiplierMinBps: 5000,
  defaultBaseSpeedCapBps: 15000,
} satisfies CultivationEfficiencyConfig

export type CultivationEfficiencyTable = typeof CULTIVATION_EFFICIENCY_CONFIG
