import type { GameState } from "../GameState.ts"
import type { DomainEvent } from "../DomainEvent.ts"
import type { Effect } from "./Effect.ts"

/**
 * Effect → DomainEvent 的唯一转换点。
 * 只做翻译，不改 State、不产生随机。
 */
export function resolveEffect(state: GameState, effect: Effect): DomainEvent[] {
  switch (effect.type) {
    case "cultivation.add":
      return [
        {
          type: "cultivation.gained",
          characterId: state.player.id,
          amount: effect.amount,
        },
      ]
    case "flag.set":
      return [{ type: "flag.set", key: effect.key }]
    case "flag.unset":
      return [{ type: "flag.unset", key: effect.key }]
  }
}
