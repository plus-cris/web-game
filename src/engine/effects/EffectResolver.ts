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
    case "character.die":
      // age / atYear 取 Effect 结算此刻的 GameState——
      // 死亡事实属于「现在」，不是事件定义时预知的未来
      return [
        {
          type: "character.died",
          characterId: state.player.id,
          cause: effect.cause,
          age: state.player.age,
          atYear: state.time.year,
        },
      ]
  }
}
