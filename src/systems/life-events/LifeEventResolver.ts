import type { GameState } from "../../engine/GameState.ts"
import type { DomainEvent } from "../../engine/DomainEvent.ts"
import { resolveEffect } from "../../engine/effects/EffectResolver.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"

/**
 * 选中 LifeEvent 后的结算：
 * 先记录 LifeEventTriggeredEvent（事实），再把内容声明的 Effect
 * 逐个交给 EffectResolver 翻译成 DomainEvent。
 */
export function resolveLifeEvent(
  state: GameState,
  definition: LifeEventDefinition,
): DomainEvent[] {
  return [
    { type: "life_event.triggered", eventId: definition.id },
    ...definition.effects.flatMap((effect) => resolveEffect(state, effect)),
  ]
}
