import type { CharacterStatsConfig } from "../engine/character/characterStats.types.ts"

/**
 * v0.11 属性聚合内容表：境界对先天五属性的 flat modifier。
 *
 * 数值口径：当前两个大境界的 modifier 全部为 0——聚合机制已就绪，
 * 但属性数值设计属于战斗 / 雷劫平衡，须待 CombatSystem 需求确认后
 * 由内容迭代填充，不在引擎任务里擅自虚构（数值只进 data 表，
 * AGENTS.md §3c）。fixture 可注入非零配置验证聚合行为（见
 * systems/character/aggregateCharacterAttributes.test.ts）。
 *
 * attributeFloor=0：属性不允许为负——未来战斗公式的最小防御性约定。
 */
export const CHARACTER_STATS_CONFIG = {
  attributeFloor: 0,
  modifiers: [
    {
      sourceId: "realm:凡人",
      stage: "凡人",
      attributes: { constitution: 0, intelligence: 0, willpower: 0, charisma: 0, luck: 0 },
    },
    {
      sourceId: "realm:炼气",
      stage: "炼气",
      attributes: { constitution: 0, intelligence: 0, willpower: 0, charisma: 0, luck: 0 },
    },
  ],
} satisfies CharacterStatsConfig

export type CharacterStatsTable = typeof CHARACTER_STATS_CONFIG
