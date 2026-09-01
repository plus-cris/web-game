import type { GameState } from "../../../engine/GameState.ts"
import type { DomainEvent } from "../../../engine/DomainEvent.ts"
import { GameEngine } from "../../../engine/GameEngine.ts"
import { createRngState } from "../../../engine/rng/RngState.ts"

export interface LifeSimulationOptions {
  initialState: GameState
  /** 提供时覆盖 initialState.rng，作为本次模拟的随机起点 */
  seed?: number
  years: number
}

export interface LifeSimulationResult {
  finalState: GameState
  events: DomainEvent[]
}

/** 使用真实 GameEngine 连续推进单个角色的人生，不承担 Monte Carlo 聚合。 */
export function runLifeSimulation(options: LifeSimulationOptions): LifeSimulationResult {
  const { initialState, seed, years } = options
  const start: GameState = seed === undefined
    ? initialState
    : { ...initialState, rng: createRngState(seed) }

  const engine = new GameEngine(start)
  const events: DomainEvent[] = []
  for (let year = 0; year < years; year++) {
    const result = engine.dispatch({ type: "time.advance", amount: 1 })
    events.push(...result.events)
  }
  return { finalState: engine.currentState, events }
}

