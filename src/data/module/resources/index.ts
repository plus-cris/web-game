import type { ResourcesConfig } from "../../../modules/resources/index.ts"

/**
 * v0.9 资源内容表：后天资源的初值与上下限。
 *
 * 数值口径：
 * - 气血 0~100：体魄储备，杂役消耗、静养恢复（v0.9 归零不死，多死因留待后续版本）；
 * - 灵石 0~∞：通用货币，杂役赚取、坊市购药消耗；
 * - 声望 -100~100：江湖名望，古迹奇遇增减、同道指点门槛；
 * - 真气 0~∞（v0.11）：修士内息储备，修炼积累、战斗 / 雷劫消耗。
 *   当前内容表尚无真气事件，初值 0 只完成入局；上下限刻意不封顶——
 *   战斗内回合上限属于 CombatSystem 的需求，不在本表虚构截断数值。
 *
 * 本表在 Resources 构造时注入结算逻辑，
 * systems / resolver 不硬编码上下限（AGENTS.md §3c）。
 */
export const RESOURCE_CONFIG = {
  气血: { initial: 100, min: 0, max: 100, scalesWithBattle: true },
  灵石: { initial: 0, min: 0, max: null },
  声望: { initial: 0, min: -100, max: 100 },
  真气: { initial: 0, min: 0, max: 30, scalesWithBattle: true },
} satisfies ResourcesConfig

export type ResourcesTable = typeof RESOURCE_CONFIG
