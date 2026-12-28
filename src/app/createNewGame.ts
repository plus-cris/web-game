import { createGameRuntime } from "./createGameRuntime.ts"
import { toGameState } from "./gameStateProjection.ts"
import type { GameState } from "./GameState.ts"
import type { LifeConfig } from "../modules/rebirth/index.ts"
import type { WorldTablesConfig } from "../modules/world/index.ts"

export interface NewGameOptions {
  seed: number
  characterName?: string
  life?: LifeConfig
  world?: WorldTablesConfig
}

/** 新开局统一经生产 Runtime 的 Owner 初始化，再投影给统计/回放消费者。 */
export function createNewGame(options: NewGameOptions): GameState {
  const runtime = createGameRuntime(options)
  try { return toGameState(runtime.getSnapshot()) } finally { runtime.dispose() }
}
