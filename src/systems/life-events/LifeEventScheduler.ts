import type { GameState } from "../../engine/GameState.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { evaluateConditions } from "../../engine/conditions/evaluateCondition.ts"
import { weightedPick } from "../../engine/rng/weightedPick.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"

/**
 * gameplay 意义上的 eligibility：conditions + 事件生命周期（maxOccurrences / cooldown）。
 * 只读取最新 GameState（含 eventHistory / flags），供 selectOne 与测试复用。
 *
 * 边界约定：
 * - maxOccurrences <= 0 视为内容错误 → 永不 eligible（count 0 < 0 恒假）；
 * - cooldown 从未触发过不限制；cooldown <= 0 等价无冷却。
 */
export function isLifeEventEligible(
  state: GameState,
  event: LifeEventDefinition,
): boolean {
  const occurrence = state.eventHistory.occurrences[event.id]

  if (event.maxOccurrences !== undefined && (occurrence?.count ?? 0) >= event.maxOccurrences) {
    return false
  }
  if (event.cooldown !== undefined && event.cooldown > 0 && occurrence !== undefined) {
    if (state.time.year - occurrence.lastTriggeredAt < event.cooldown) {
      return false
    }
  }
  return evaluateConditions(event.conditions, state)
}

/**
 * 事件调度：在「当前」GameState 下，从单个 Pool 中选出最多一个 LifeEvent。
 *
 * 筛选：eligibility（conditions / maxOccurrences / cooldown，全部读取最新
 * history 与 flags）→ weight > 0 → replacement=false 时排除本 tick 已抽中项。
 * 无候选时不消耗随机数、返回 null（「无事发生」由调用方自然处理）。
 *
 * Scheduler 只做选择：不负责 Effect / DomainEvent / 修改 State（含历史）/
 * draws 循环 / Pool 顺序 / Tick 生命周期。
 */
export function selectOne(
  state: GameState,
  pool: LifeEventPoolDefinition,
  excludedEventIds: ReadonlySet<string>,
  rng: RandomSource,
): LifeEventDefinition | null {
  const allowsReplacement = pool.selection.replacement ?? false
  const candidates = pool.events.filter(
    (definition) =>
      isLifeEventEligible(state, definition) &&
      definition.weight > 0 &&
      (allowsReplacement || !excludedEventIds.has(definition.id)),
  )
  return weightedPick(candidates, (definition) => definition.weight, rng)
}
