import type { DomainEvent } from "../../engine/DomainEvent.ts"
import type { GameState } from "../../engine/GameState.ts"
import { applyEvent } from "../../engine/applyEvent.ts"
import { evaluateConditions } from "../../engine/conditions/evaluateCondition.ts"
import type { Effect } from "../../engine/effects/Effect.ts"
import { resolveEffect } from "../../engine/effects/EffectResolver.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import type { ResourcesConfig } from "../../engine/resources/resource.types.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"

export interface LifeEventResolutionResult {
  state: GameState
  events: DomainEvent[]
  terminated: boolean
}

/**
 * 结算一个已经被 Scheduler 选中的 LifeEvent。
 * triggered / outcome_resolved / 每个 Effect 事件都即时落地，确保后续判定
 * 与 Effect 始终读取最新局部状态；character.died 落地后立即截断。
 *
 * resources（v0.9）：资源结算配置由调用方注入（默认生产表），
 * 决定 resource.change 的上下限截断。
 */
export function resolveLifeEvent(
  state: GameState,
  definition: LifeEventDefinition,
  rng: RandomSource,
  resources: ResourcesConfig = RESOURCE_CONFIG,
): LifeEventResolutionResult {
  const events: DomainEvent[] = []
  const triggered: DomainEvent = { type: "life_event.triggered", eventId: definition.id }
  state = applyEvent(state, triggered)
  events.push(triggered)

  let effects: readonly Effect[]
  if (definition.outcomes === undefined) {
    effects = definition.effects
  } else {
    const outcome = definition.outcomes.find((candidate) =>
      evaluateConditions(candidate.conditions, state, rng)
    )
    if (outcome === undefined) {
      throw new RangeError(`LifeEvent "${definition.id}" 没有匹配的 Outcome`)
    }

    const resolved: DomainEvent = {
      type: "life_event.outcome_resolved",
      eventId: definition.id,
      outcomeId: outcome.id,
    }
    state = applyEvent(state, resolved)
    events.push(resolved)
    effects = outcome.effects
  }

  for (const effect of effects) {
    for (const event of resolveEffect(state, effect, resources)) {
      state = applyEvent(state, event)
      events.push(event)
      if (event.type === "character.died") {
        return { state, events, terminated: true }
      }
    }
  }

  return { state, events, terminated: false }
}
