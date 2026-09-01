import type { GameState } from "../engine/GameState.ts"
import type { DomainEvent } from "../engine/DomainEvent.ts"
import { GameEngine } from "../engine/GameEngine.ts"
import { createRngState } from "../engine/rng/RngState.ts"

export interface SimulationOptions {
  initialState: GameState
  /** 提供时覆盖 initialState.rng，作为本次模拟的随机起点 */
  seed?: number
  years: number
}

export interface SimulationResult {
  finalState: GameState
  events: DomainEvent[]
}

/**
 * 连续人生模拟：等价于循环 dispatch time.advance × years。
 * 用途：数值平衡 / Monte Carlo / 调试 / 自动人生测试 / 重放验证。
 */
export function runSimulation(options: SimulationOptions): SimulationResult {
  const { initialState, seed, years } = options
  const start: GameState = seed === undefined ? initialState : { ...initialState, rng: createRngState(seed) }

  const engine = new GameEngine(start)
  const events: DomainEvent[] = []
  for (let year = 0; year < years; year++) {
    const result = engine.dispatch({ type: "time.advance", amount: 1 })
    events.push(...result.events)
  }
  return { finalState: engine.currentState, events }
}
