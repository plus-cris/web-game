import type { DomainEvent } from "../../engine/DomainEvent.ts"
import type { GameState } from "../../engine/GameState.ts"
import { applyEvent } from "../../engine/applyEvent.ts"
import { evaluateConditions } from "../../engine/conditions/evaluateCondition.ts"
import type { Effect } from "../../engine/effects/Effect.ts"
import { resolveEffect } from "../../engine/effects/EffectResolver.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import type { ResourcesConfig } from "../../engine/resources/resource.types.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import {
  deriveGlobalModifiers,
  NEUTRAL_CULTIVATION_GAIN,
} from "../cultivation/globalModifiers.ts"
import type { GlobalModifierRuntimeOptions } from "../cultivation/globalModifiers.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"

export interface LifeEventResolutionResult {
  state: GameState
  events: DomainEvent[]
  terminated: boolean
}

/**
 * 人生事件结算的运行参数（v0.14）：资源截断配置 + 全局修正派生选项。
 * 生产链路由 GameEngine 显式注入（倍率真实派生）；直接调用 resolver
 * 层的缺省口径是中性 ×1 修正 + 生产资源表——仅供测试聚焦事件机制
 * 本身，生产调用不得依赖该缺省。
 */
export interface LifeEventRuntimeOptions {
  readonly resources: ResourcesConfig
  readonly modifiers: GlobalModifierRuntimeOptions
}

const DEFAULT_RUNTIME_OPTIONS: LifeEventRuntimeOptions = {
  resources: RESOURCE_CONFIG,
  modifiers: { cultivationGain: NEUTRAL_CULTIVATION_GAIN },
}

/**
 * 结算一个已经被 Scheduler 选中的 LifeEvent。
 * triggered / outcome_resolved / 每个 Effect 事件都即时落地，确保后续判定
 * 与 Effect 始终读取最新局部状态；character.died 落地后立即截断。
 *
 * v0.14 修为倍率：每个 Effect 结算前用「此刻」的局部 state 派生
 * GlobalModifiers 快照（顺序结算读到最新修正来源），再作为纯数据
 * 传入 resolveEffect——倍率只在 Effect → DomainEvent 边界应用一次。
 */
export function resolveLifeEvent(
  state: GameState,
  definition: LifeEventDefinition,
  rng: RandomSource,
  options: LifeEventRuntimeOptions = DEFAULT_RUNTIME_OPTIONS,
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
      evaluateConditions(candidate.conditions, state, rng),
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
    const modifiers = deriveGlobalModifiers(state, options.modifiers)
    for (const event of resolveEffect(state, effect, {
      resources: options.resources,
      modifiers,
    })) {
      state = applyEvent(state, event)
      events.push(event)
      if (event.type === "character.died") {
        return { state, events, terminated: true }
      }
    }
  }

  return { state, events, terminated: false }
}
