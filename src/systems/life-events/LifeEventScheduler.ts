import type { GameState } from "../../engine/GameState.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { evaluateConditions } from "../../engine/conditions/evaluateCondition.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"

/**
 * 事件调度：筛选（conditions 全满足才进候选池）→ 按 weight 随机选择。
 *
 * 随机一律走注入的 RandomSource；无候选时返回 null
 * （「无事发生」未来属于内容层事件，不是引擎特例）。
 */
export function selectLifeEvent(
  definitions: readonly LifeEventDefinition[],
  state: GameState,
  rng: RandomSource,
): LifeEventDefinition | null {
  const candidates = definitions.filter((definition) =>
    evaluateConditions(definition.conditions, state),
  )
  if (candidates.length === 0) {
    return null
  }

  const totalWeight = candidates.reduce((sum, definition) => sum + definition.weight, 0)
  const roll = rng.next() * totalWeight

  let acc = 0
  for (const definition of candidates) {
    acc += definition.weight
    if (roll < acc) {
      return definition
    }
  }

  // 浮点舍入兜底：roll 因精度落在最后一个权重之后时返回末位候选。
  const last = candidates[candidates.length - 1]
  return last ?? null
}
