import type { DomainEvent } from "../../engine/DomainEvent.ts"
import type { GameState } from "../../engine/GameState.ts"
import { applyEvent } from "./applyEvent.ts"
import { resolveEffect } from "./EffectResolver.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import type { ResourcesConfig } from "../../engine/resources/resource.types.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import {
  deriveGlobalModifiers,
  NEUTRAL_CULTIVATION_GAIN,
} from "../../systems/cultivation/globalModifiers.ts"
import type { GlobalModifierRuntimeOptions } from "../../systems/cultivation/globalModifiers.ts"
import type { LifeEventDefinition } from "../../systems/life-events/LifeEventDefinition.ts"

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

import { executeLifeEvent } from "../../modules/life-events/index.ts"
import type { LifeEventResolutionPorts } from "../../modules/life-events/index.ts"

/** 旧 GameState 适配器；规则由 LifeEvents 唯一实现，整体切片 5 后删除此桥。 */
export function createLegacyLifeEventPorts(
  initial: GameState, options: LifeEventRuntimeOptions = DEFAULT_RUNTIME_OPTIONS,
): { ports: LifeEventResolutionPorts; result: (terminated: boolean) => LifeEventResolutionResult } {
  let state = initial
  const events: DomainEvent[] = []
  return {
    ports: {
      read: () => state,
      emit: (event) => { state = applyEvent(state, event); events.push(event) },
      apply: (effect) => {
        const modifiers = deriveGlobalModifiers(state, options.modifiers)
        for (const event of resolveEffect(state, effect, { resources: options.resources, modifiers })) {
          state = applyEvent(state, event)
          events.push(event)
          if (event.type === "character.died") return true
        }
        return false
      },
    },
    result: (terminated) => ({ state, events, terminated }),
  }
}

export function resolveLifeEvent(
  state: GameState, definition: LifeEventDefinition, rng: RandomSource,
  options: LifeEventRuntimeOptions = DEFAULT_RUNTIME_OPTIONS,
): LifeEventResolutionResult {
  const adapter = createLegacyLifeEventPorts(state, options)
  return adapter.result(executeLifeEvent(adapter.ports, definition, rng))
}
