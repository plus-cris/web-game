/** 旧生产入口，仅适配 GameState；调度规则由 LifeEvents 模块复用。 */
import type { GameState } from "../../engine/GameState.ts"
import type { RandomSource } from "../../modules/rng/index.ts"
import { executeLifeEventTick } from "../../modules/life-events/index.ts"
import type { LifeEventPoolDefinition } from "../../modules/life-events/index.ts"
import { createLegacyLifeEventPorts } from "./LifeEventResolver.ts"
import type { LifeEventRuntimeOptions, LifeEventResolutionResult } from "./LifeEventResolver.ts"

export type TickResolutionResult = LifeEventResolutionResult

export function resolveTick(
  state: GameState, pools: readonly LifeEventPoolDefinition[], rng: RandomSource,
  options?: LifeEventRuntimeOptions,
): TickResolutionResult {
  const adapter = createLegacyLifeEventPorts(state, options)
  return adapter.result(executeLifeEventTick(adapter.ports, pools, rng))
}
