import { createRngState } from "./rng/RngState.ts"
import type { RngState } from "./rng/RngState.ts"

/**
 * GameState 只包含纯数据：可序列化、structured-clone friendly、
 * 无函数 / DOM / 浏览器 API。规则一律放在 System / Resolver 中。
 *
 * v0.1 约定：1 tick = 1 年。
 */
export interface GameTime {
  year: number
}

export interface CharacterState {
  id: string
  age: number
  cultivation: number
}

export interface GameState {
  time: GameTime
  player: CharacterState
  /** 随机源状态，随存档序列化；缺少它则局面不完整、无法复现 */
  rng: RngState
}

export function createInitialState(seed: number): GameState {
  return {
    time: { year: 0 },
    player: { id: "player", age: 0, cultivation: 0 },
    rng: createRngState(seed),
  }
}
