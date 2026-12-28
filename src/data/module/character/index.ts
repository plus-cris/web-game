import type { CharacterStatsConfig } from "../../../modules/character/index.ts"

/**
 * v0.11 属性聚合内容表：境界对先天五属性的 flat modifier。
 *
 * 数值口径：当前两个大境界的 modifier 全部为 0——聚合机制已就绪，
 * 但属性数值设计属于战斗 / 雷劫平衡，须待 CombatSystem 需求确认后
 * 由内容迭代填充，不在引擎任务里擅自虚构（数值只进 data 表，
 * AGENTS.md §3c）。fixture 可注入非零配置验证聚合行为（见
 * modules/character/aggregateCharacterAttributes.test.ts）。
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
    {
      sourceId: "realm:筑基",
      stage: "筑基",
      attributes: { constitution: 0, intelligence: 0, willpower: 0, charisma: 0, luck: 0 },
    },
    {
      sourceId: "realm:金丹",
      stage: "金丹",
      attributes: { constitution: 0, intelligence: 0, willpower: 0, charisma: 0, luck: 0 },
    },
    {
      sourceId: "realm:元婴",
      stage: "元婴",
      attributes: { constitution: 0, intelligence: 0, willpower: 0, charisma: 0, luck: 0 },
    },
  ],
} satisfies CharacterStatsConfig

/** 跨大境界突破时增加的寿元上限（年）。 */
export const REALM_LIFESPAN_BONUSES: Readonly<Record<string, number>> = Object.freeze({
  凡人: 0,
  炼气: 0,
  筑基: 60,
  金丹: 120,
  元婴: 240,
})

export type CharacterStatsTable = typeof CHARACTER_STATS_CONFIG
