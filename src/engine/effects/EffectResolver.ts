import type { GameState } from "../GameState.ts"
import type { DomainEvent } from "../DomainEvent.ts"
import type { Effect } from "./Effect.ts"
import type { ResourcesConfig } from "../resources/resource.types.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import { settleResourceChange } from "../resources/settleResourceChange.ts"

/**
 * Effect → DomainEvent 的唯一转换点。
 * 只做翻译，不改 State、不产生随机。
 *
 * resource.change 的截断规则由注入的 resources 配置决定（默认生产表）：
 * 本模块不硬编码上下限——GameEngine 构造时注入、经 TickResolver
 * 一路传到这里，fixture 可覆盖。
 */
export function resolveEffect(
  state: GameState,
  effect: Effect,
  resources: ResourcesConfig = RESOURCE_CONFIG,
): DomainEvent[] {
  switch (effect.type) {
    case "cultivation.add":
      return [
        {
          type: "cultivation.gained",
          characterId: state.player.id,
          amount: effect.amount,
        },
      ]
    case "resource.change": {
      const settlement = settleResourceChange({
        current: state.player.acquired.resources[effect.resource],
        config: resources,
        resource: effect.resource,
        requestedDelta: effect.amount,
      })
      // 合法 effect 恰好一条 resource.changed：appliedDelta 为 0 也产生
      return [
        {
          type: "resource.changed",
          characterId: state.player.id,
          resource: effect.resource,
          before: settlement.before,
          requestedDelta: settlement.requestedDelta,
          appliedDelta: settlement.appliedDelta,
          after: settlement.after,
        },
      ]
    }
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
