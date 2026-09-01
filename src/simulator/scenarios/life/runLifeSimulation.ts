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

/**
 * 使用真实 GameEngine 连续推进单个角色的人生，不承担 Monte Carlo 聚合。
 *
 * 单次 dispatch 推满 years：角色寿终的年份 GameEngine 会中断剩余 tick
 * 并停止产生事件，因此无需逐年循环探测死亡——终局语义完全由引擎承载，
 * 事件流中也不会出现死亡后的重复 GAME_ALREADY_ENDED 拒绝。
 */
export function runLifeSimulation(options: LifeSimulationOptions): LifeSimulationResult {
  const { initialState, seed, years } = options
  const start: GameState = seed === undefined
    ? initialState
    : { ...initialState, rng: createRngState(seed) }

  const engine = new GameEngine(start)
  const result = engine.dispatch({ type: "time.advance", amount: years })
  return { finalState: result.state, events: result.events }
}
