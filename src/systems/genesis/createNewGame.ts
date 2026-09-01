import { createInitialState } from "../../engine/GameState.ts"
import type { GameState } from "../../engine/GameState.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { reincarnate } from "../reincarnation/reincarnation.ts"
import type { LifeConfig } from "../life/life.types.ts"
import { LIFE_CONFIG } from "../../data/life.ts"

export interface NewGameOptions {
  /** 本局原始种子：投胎与人生共用从它起步的同一条 RNG 流 */
  seed: number
  /** 提供时覆盖默认生命内容表 */
  life?: LifeConfig
}

/**
 * 生产级新游戏工厂（v0.6）：投胎 → 先天资料入局 → 人生开局。
 *
 * 随机流契约：先用 seed 创建 SeededRandom，投胎在同一流上消耗；
 * 投胎结束后的 rng.getState() 直接作为人生起点写入 GameState.rng。
 * 不允许投胎与人生各自从同一原始 seed 启动两条流——那会让
 * 「投胎决定命运」在数据上断裂，并引入两段序列的相关性。
 *
 * 依赖方向：systems → engine / reincarnation system（engine 不反向
 * 依赖任何 system），因此工厂放在 systems 层。
 */
export function createNewGame(options: NewGameOptions): GameState {
  const rng = new SeededRandom(options.seed)
  const innate = reincarnate(rng)

  return createInitialState({
    seed: rng.getState(),
    innate,
    life: options.life ?? LIFE_CONFIG,
  })
}
