import type { WorldTablesConfig } from "../../../modules/world/index.ts"

/**
 * v0.13 世界参数内容表：灵气浓度 × 世界背景。
 *
 * 数值口径（整数 BPS，10000 = 100%）：
 * - 两张表各自围绕中位对称：权重 10/20/40/20/10（各占 10%/20%/40%/20%/10%），
 *   中位档零加成，两端档幅度按档距递增；
 * - 灵气浓度侧重天地资源（速度 ±20%/±10%，上限 ±30%/±15%），
 *   世界背景侧重文明格局（速度 ±10%/±5%，上限 ±20%/±10%）——
 *   同向叠加的最差组合 native 低至 5800、最佳高至 17800，
 *   与修炼效率结算的 clamp 域（5000～25000）衔接；
 * - 浓度对上限的影响刻意大于对速度的影响：资源丰沛抬升「天花板」
 *   多于抬升「当前速度」，为未来功法熟练度 / 突破消耗留出设计空间。
 *
 * 抽取与加成结算分别由 modules/world 与
 * modules/cultivation 完成，逻辑层不硬编码本表数值。
 */
export const WORLD_CONFIG = {
  qiConcentration: {
    灵气枯竭: { weight: 10, speedBonusBps: -2000, speedCapBonusBps: -3000 },
    灵气稀薄: { weight: 20, speedBonusBps: -1000, speedCapBonusBps: -1500 },
    灵气平常: { weight: 40, speedBonusBps: 0, speedCapBonusBps: 0 },
    灵气浓郁: { weight: 20, speedBonusBps: 1000, speedCapBonusBps: 1500 },
    灵气极盛: { weight: 10, speedBonusBps: 2000, speedCapBonusBps: 3000 },
  },
  background: {
    传承断绝: { weight: 10, speedBonusBps: -1000, speedCapBonusBps: -2000 },
    散修为主: { weight: 20, speedBonusBps: -500, speedCapBonusBps: -1000 },
    百宗并立: { weight: 40, speedBonusBps: 0, speedCapBonusBps: 0 },
    道法昌盛: { weight: 20, speedBonusBps: 500, speedCapBonusBps: 1000 },
    黄金大世: { weight: 10, speedBonusBps: 1000, speedCapBonusBps: 2000 },
  },
} satisfies WorldTablesConfig

export type WorldTable = typeof WORLD_CONFIG

// 默认配置不能经共享引用被外部修改；Owner 对注入配置另行复制隔离。
for (const table of [WORLD_CONFIG.qiConcentration, WORLD_CONFIG.background]) {
  for (const definition of Object.values(table)) Object.freeze(definition)
  Object.freeze(table)
}
Object.freeze(WORLD_CONFIG)
