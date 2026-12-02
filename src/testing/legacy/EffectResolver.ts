import type { GameState } from "../../engine/GameState.ts"
import type { DomainEvent } from "../../engine/DomainEvent.ts"
import type { Effect } from "../../engine/effects/Effect.ts"
import type { ResourcesConfig } from "../../engine/resources/resource.types.ts"
import type { GlobalModifiers } from "../../engine/modifiers/modifier.types.ts"
import { settleCultivationGain } from "../../engine/cultivation/settleCultivationGain.ts"
import { settleResourceChange } from "../../engine/resources/settleResourceChange.ts"

/**
 * Effect 结算上下文（v0.14）：resolveEffect 的全部运行参数收束于此，
 * 不再增加位置参数。context 必须由调用方显式提供——生产链路
 * （LifeEventResolver）在每个 Effect 结算前从最新局部 state 派生
 * modifiers，遗漏倍率不允许静默回退为 1 倍。
 */
export interface EffectResolutionContext {
  readonly resources: ResourcesConfig
  readonly modifiers: GlobalModifiers
}

/**
 * Effect → DomainEvent 的唯一转换点。
 * 只做翻译，不改 State、不产生随机。
 *
 * - resource.change 的截断规则由注入的 resources 配置决定；
 * - cultivation.add 的倍率由注入的 GlobalModifiers 决定，经
 *   settleCultivationGain 恰好结算一次，事件携带完整结算事实——
 *   所有修为获取（打坐、奇遇、购药等）都经过这一统一入口。
 * 本模块不硬编码任何数值——配置与倍率全部经 context 注入。
 */
export function resolveEffect(
  state: GameState,
  effect: Effect,
  context: EffectResolutionContext,
): DomainEvent[] {
  switch (effect.type) {
    case "cultivation.add": {
      const settlement = settleCultivationGain({
        baseAmount: effect.amount,
        multiplierBps: context.modifiers.cultivationGain.multiplierBps,
      })
      return [
        {
          type: "cultivation.gained",
          characterId: state.player.id,
          baseAmount: settlement.baseAmount,
          multiplierBps: settlement.multiplierBps,
          amount: settlement.amount,
        },
      ]
    }
    case "resource.change": {
      const settlement = settleResourceChange({
        current: state.player.acquired.resources[effect.resource],
        config: context.resources,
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
    case "technique.learn":
      // becameActive 在翻译时刻读当前 state（与 character.die 捕获 age 同口径）：
      // 「当时无主修 ⇒ 本功法自动成为主修」是结算事实，落地不再回读判定
      return [
        {
          type: "technique.learned",
          characterId: state.player.id,
          techniqueId: effect.techniqueId,
          becameActive: state.player.acquired.techniques.activeTechniqueId === null,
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
