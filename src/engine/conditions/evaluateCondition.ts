import type { GameState } from "../GameState.ts"
import type { Condition } from "./Condition.ts"

export function evaluateCondition(condition: Condition, state: GameState): boolean {
  switch (condition.type) {
    case "age.at_least":
      return state.player.age >= condition.value
  }
}

/** 空条件列表视为恒满足（无条件门槛）。 */
export function evaluateConditions(conditions: readonly Condition[], state: GameState): boolean {
  return conditions.every((condition) => evaluateCondition(condition, state))
}
