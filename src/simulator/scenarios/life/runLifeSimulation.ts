import type { GameRuntime, GameSnapshot, PublicGameEvent } from "../../../app/createGameRuntime.ts"

export interface LifeSimulationOptions {
  runtime: GameRuntime
  years: number
}

export interface LifeSimulationResult {
  finalState: GameSnapshot
  events: readonly PublicGameEvent[]
}

/** 一次推进由生产入口处理，寿终当年截断后续年份。 */
export function runLifeSimulation({ runtime, years }: LifeSimulationOptions): LifeSimulationResult {
  const { snapshot, events } = runtime.advanceTicks(years)
  return { finalState: snapshot, events }
}
