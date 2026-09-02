import type { CharacterAttributes, CharacterAttributeKey } from "../CharacterProfile.ts"

/**
 * 角色属性聚合的引擎领域类型（v0.11）。
 *
 * 边界约定：
 * - 先天五属性的唯一来源是 CharacterInnateProfile（GameState.player.innate），
 *   本模块不复制、不覆写它们；
 * - 派生属性不进 GameState——每次经 systems/character 的纯函数聚合得到
 *   （无 RNG、无入参 mutation、同输入同输出）；
 * - 气血 / 真气是全局资源（player.acquired.resources），不是属性；
 *   未来的 CombatSystem 只消费本文件的聚合结果 + 全局资源，
 *   不直接解析八字、境界表或人生事件。
 */

/**
 * 单条 flat 属性 modifier：当前聚合体系的最小贡献单元。
 *
 * - stage / phase 与 CultivationState 对齐：stage 必填，phase 省略表示
 *   整个大境界生效、给出时只在对应小阶段生效；
 * - attributes 只声明受影响的键（未列出的属性不参与）；
 * - sourceId 是稳定标识：聚合顺序与归因都依赖它，同一表内不得重复。
 */
export interface CharacterAttributeModifier {
  sourceId: string
  stage: string
  phase?: string
  /** flat 加值：只列出的属性生效（Partial，数据表可稀疏声明） */
  attributes: Partial<CharacterAttributes>
}

/**
 * 属性聚合内容表形状。数值一律来自 data 表（AGENTS.md §3c），
 * 聚合规则只读取本结构，不硬编码任何加值或下限。
 */
export interface CharacterStatsConfig {
  /**
   * 聚合后每项属性的下限（先求和后取下限）。
   * 覆盖语义：若下限高于 先天 + modifier 总和，则结果取下限。
   */
  attributeFloor: number
  modifiers: readonly CharacterAttributeModifier[]
}

/**
 * 一条已参与聚合的贡献记录（归因用）：modifier 声明的
 * 每个属性键恰好一条，包括加值为 0 的显式声明。
 */
export interface AttributeContribution {
  sourceId: string
  attribute: CharacterAttributeKey
  amount: number
}

/**
 * 聚合结果：未来 CombatSystem / 雷劫读取角色属性的唯一边界。
 * 结构上是 CharacterAttributes 的扩展——按属性消费方可以直接读取
 * 五个字段，contributions 提供确定序的归因（调试与 UI 展示）。
 */
export interface EffectiveCharacterAttributes extends CharacterAttributes {
  /**
   * 按 sourceId 升序（码点序）、同 modifier 内按固定属性键序排列。
   * 仅收录命中的 modifier（stage / phase 匹配当前修炼状态）。
   */
  contributions: readonly AttributeContribution[]
}
