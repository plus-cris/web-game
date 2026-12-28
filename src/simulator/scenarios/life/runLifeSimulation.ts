import { TICKS_PER_YEAR } from "../../../core/index.ts"
import type { GameState } from "../../../app/GameState.ts"
import type { DomainEvent } from "../../../app/GameEvent.ts"
import { RuntimeGame } from "../../../app/RuntimeGame.ts"
import { createRngState } from "../../../modules/rng/index.ts"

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
 * 使用真实 RuntimeGame 连续推进单个角色的人生，不承担 Monte Carlo 聚合。
 *
 * 单次 dispatch 推满 years：角色寿终的年份 RuntimeGame 会中断剩余 tick
 * 并停止产生事件，因此无需逐年循环探测死亡——终局语义完全由引擎承载，
 * 事件流中也不会出现死亡后的重复 GAME_ALREADY_ENDED 拒绝。
 */
export function runLifeSimulation(options: LifeSimulationOptions): LifeSimulationResult {
  const { initialState, seed, years } = options
  const start: GameState = seed === undefined
    ? initialState
    : { ...initialState, rng: createRngState(seed) }

  const engine = new RuntimeGame(start)
  const result = engine.dispatch({ type: "time.advance", amount: years * TICKS_PER_YEAR })
  return { finalState: result.state, events: result.events }
}
