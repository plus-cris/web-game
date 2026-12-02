import { createInitialState } from "../../engine/GameState.ts"
import type { GameState } from "../../engine/GameState.ts"
import type { WorldTablesConfig } from "../../engine/world/world.types.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { LIFE_CONFIG } from "../../data/life.ts"
import { WORLD_CONFIG } from "../../data/world.ts"
import type { LifeConfig } from "../../systems/life/life.types.ts"
import { generateCharacterGenesis } from "./generateCharacterGenesis.ts"

export interface NewGameOptions {
  /** 本局原始种子：投胎、寿元、世界与人生共用从它起步的同一条 RNG 流 */
  seed: number
  /** 提供时覆盖默认生命内容表（测试注入小寿元参数加速终局） */
  life?: LifeConfig
  /** 提供时覆盖默认世界参数表（测试注入小表验证抽取与分布） */
  world?: WorldTablesConfig
}

/**
 * 生产级新游戏工厂（v0.6 / v0.12 / v0.13）：投胎 → 初始寿元结算
 * → 世界抽取 → 人生开局。
 *
 * 随机流契约：先用 seed 创建 SeededRandom，投胎、寿元抽取
 * （calculateInitialLifespan 恰好一次 rng.int）与世界抽取
 * （generateWorld 恰好两次 rng.next）在同一流上依次消耗；
 * 全部消耗结束后的 rng.getState() 直接作为人生起点写入 GameState.rng。
 * 不允许投胎与人生各自从同一原始 seed 启动两条流——那会让
 * 「投胎决定命运」在数据上断裂，并引入两段序列的相关性。
 *
 * 生成链本体在 generateCharacterGenesis（与 character-genesis 场景
 * 共享），本函数只补上「开局状态落盘」这一步。
 */
export function createNewGame(options: NewGameOptions): GameState {
  const rng = new SeededRandom(options.seed)
  const { innate, initialLifespan, world } = generateCharacterGenesis(
    rng,
    options.life ?? LIFE_CONFIG,
    options.world ?? WORLD_CONFIG,
  )

  return createInitialState({
    seed: rng.getState(),
    innate,
    naturalLifespan: initialLifespan.total,
    world,
  })
}
