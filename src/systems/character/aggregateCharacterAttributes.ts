import type { GameState } from "../../engine/GameState.ts"
import type {
  AttributeContribution,
  CharacterAttributeModifier,
  CharacterStatsConfig,
  EffectiveCharacterAttributes,
} from "../../engine/character/characterStats.types.ts"
import { ATTRIBUTE_KEYS } from "../../data/reincarnation.ts"
import type { CharacterAttributeKey } from "../../engine/CharacterProfile.ts"
import { CHARACTER_STATS_CONFIG } from "../../data/character-stats.ts"
import { validateCharacterStatsConfig } from "./validateCharacterStatsConfig.ts"

/**
 * 角色属性聚合（v0.11）：先天五属性 + 命中当前境界的 flat modifier，
 * 求和后按下限截断。未来的 CombatSystem / 雷劫只消费本函数的返回值
 * 与全局资源（气血 / 真气），不直接解析八字或境界表。
 *
 * 契约（全部有测试锁定）：
 * - 纯函数：不修改入参（state 与 config 都只读）、不消耗 RNG——
 *   签名根本不接受随机源；同输入 ⇒ 深相等输出；
 * - 配置非法（validateCharacterStatsConfig 非空）或先天属性含
 *   非安全整数 ⇒ 抛 RangeError，失败方式唯一且明确；
 * - 聚合顺序确定：命中项按 sourceId 码点升序应用（与 data 表行序无关，
 *   重排表行不改变结果），同一 modifier 内按 ATTRIBUTE_KEYS 固定键序；
 * - 结果为有限整数：输入全为安全整数 + attributeFloor 为有限整数 ⇒
 *   求和必为整数，无需取整；下限用 Math.max（先求和后截断）；
 * - EffectiveCharacterAttributes 不缓存进 GameState——每次调用重建。
 */
export function aggregateCharacterAttributes(
  state: GameState,
  config: CharacterStatsConfig = CHARACTER_STATS_CONFIG,
): EffectiveCharacterAttributes {
  const errors = validateCharacterStatsConfig(config)
  if (errors.length > 0) {
    throw new RangeError(`属性配置非法：${errors.join("；")}`)
  }

  const base = state.player.innate.attributes
  for (const key of ATTRIBUTE_KEYS) {
    if (!Number.isSafeInteger(base[key])) {
      throw new RangeError(`先天属性 ${key} 必须为安全整数，收到 ${base[key]}`)
    }
  }

  const cultivation = state.player.cultivation
  // filter 产生新数组，sort 不会触碰 config（入参只读契约的一半）
  const applied = config.modifiers
    .filter((modifier) => matchesCultivation(modifier, cultivation.stage, cultivation.phase))
    .sort((a, b) => compareSourceId(a.sourceId, b.sourceId))

  const totals: Record<CharacterAttributeKey, number> = { ...base }
  const contributions: AttributeContribution[] = []
  for (const modifier of applied) {
    // 固定键序遍历：contributions 与表内字面量键序无关，只依赖 ATTRIBUTE_KEYS
    for (const key of ATTRIBUTE_KEYS) {
      const amount = modifier.attributes[key]
      if (amount === undefined) {
        continue
      }
      totals[key] += amount
      contributions.push({ sourceId: modifier.sourceId, attribute: key, amount })
    }
  }

  // 先求和后取下限：下限高于总和时下限胜出（下限语义，见类型注释）
  for (const key of ATTRIBUTE_KEYS) {
    totals[key] = Math.max(config.attributeFloor, totals[key])
  }
  // totals 以 { ...base } 起步且五键全量遍历，结构上恰好是五属性 + contributions
  return { ...totals, contributions }
}

function matchesCultivation(
  modifier: CharacterAttributeModifier,
  stage: string,
  phase: string | null,
): boolean {
  if (modifier.stage !== stage) {
    return false
  }
  // phase 未声明 ⇒ 整个大境界生效；声明 ⇒ 精确匹配（无 phase 境界的 null 不等于任何声明值）
  return modifier.phase === undefined || modifier.phase === phase
}

/** sourceId 码点序比较：不用 localeCompare（结果随环境 locale 漂移，破坏确定性） */
function compareSourceId(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}
