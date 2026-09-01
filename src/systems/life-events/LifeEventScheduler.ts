import type { GameState } from "../../engine/GameState.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { evaluateConditions } from "../../engine/conditions/evaluateCondition.ts"
import { weightedPick } from "../../engine/rng/weightedPick.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"
import type { LifeEventPoolDefinition } from "./LifeEventPoolDefinition.ts"

/**
 * gameplay 意义上的 eligibility：事件生命周期（maxOccurrences / cooldown）
 * + conditions。只读取最新 GameState（含 eventHistory / flags），供 selectOne
 * 与测试复用。
 *
 * rng 由调用方注入：conditions 中含 attribute.at_least 时恰好消耗一次
 * next()；确定性条件零消耗。生命周期门槛在 conditions 之前判定——
 * maxOccurrences 已满或 cooldown 未结束时，随机条件不执行、不消耗 RNG。
 *
 * 边界约定：
 * - maxOccurrences <= 0 视为内容错误 → 永不 eligible（count 0 < 0 恒假）；
 * - cooldown 从未触发过不限制；cooldown <= 0 等价无冷却。
 */
export function isLifeEventEligible(
  state: GameState,
  event: LifeEventDefinition,
  rng: RandomSource,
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
  return evaluateConditions(event.conditions, state, rng)
}

/**
 * 事件调度：在「当前」GameState 下，从单个 Pool 中选出最多一个 LifeEvent。
 *
 * 筛选顺序（RNG 契约：随机条件最后执行）：
 *   weight > 0 → replacement=false 时排除本 tick 已抽中项
 *   → 生命周期（maxOccurrences / cooldown）→ conditions。
 * 任何前置门槛失败的事件不执行 attribute.at_least，不消耗 RNG。
 * 无候选时不消耗随机数、返回 null（「无事发生」由调用方自然处理）。
 *
 * 候选资格按数据表原始顺序检查（Array.filter 保序），不使用会改变
 * 顺序的结构；随机条件通过后仍走现有 weight + weightedPick，无属性权重修正。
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
      definition.weight > 0 &&
      (allowsReplacement || !excludedEventIds.has(definition.id)) &&
      isLifeEventEligible(state, definition, rng),
  )
  return weightedPick(candidates, (definition) => definition.weight, rng)
}
