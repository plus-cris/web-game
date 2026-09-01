import type { GameState } from "../GameState.ts"
import type { Condition } from "./Condition.ts"

/** 条件求值只读取 State，不修改 State。 */
export function evaluateCondition(condition: Condition, state: GameState): boolean {
  switch (condition.type) {
    case "age.at_least":
      return state.player.age >= condition.value
    case "life.alive":
      return state.player.life.status === "alive"
    case "life.lifespan_reached":
      // 寿命是本局常量但存在 GameState 中：条件只读状态，不回读内容表
      return state.player.age >= state.player.life.lifespan
    case "cultivation.at_least":
      // 语义是累计修为下限：比较 cultivation.exp（v0.4 起 cultivation 是结构化状态）
      return state.player.cultivation.exp >= condition.value
    case "flag.exists":
      return state.flags[condition.key] === true
    case "flag.not_exists":
      return state.flags[condition.key] !== true
    case "event.occurred":
      return (
        (state.eventHistory.occurrences[condition.eventId]?.count ?? 0) >=
        (condition.minCount ?? 1)
      )
    case "event.not_occurred":
      return (state.eventHistory.occurrences[condition.eventId]?.count ?? 0) === 0
  }
}

/** 空条件列表视为恒满足（无条件门槛）。 */
export function evaluateConditions(conditions: readonly Condition[], state: GameState): boolean {
  return conditions.every((condition) => evaluateCondition(condition, state))
}
