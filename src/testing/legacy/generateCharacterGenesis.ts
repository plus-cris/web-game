import type { CharacterInnateProfile } from "../../engine/CharacterProfile.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import type { WorldState, WorldTablesConfig } from "../../engine/world/world.types.ts"
import { LIFE_CONFIG } from "../../data/life.ts"
import { WORLD_CONFIG } from "../../data/world.ts"
import type { LifeConfig } from "../../systems/life/life.types.ts"
import type { InitialLifespanResult } from "../../systems/life/calculateInitialLifespan.ts"
import { calculateInitialLifespan } from "../../systems/life/calculateInitialLifespan.ts"
import { generateWorld } from "../../systems/world/generateWorld.ts"
import { reincarnate } from "../../modules/rebirth/index.ts"

/** 生产生成链的完整产物：先天命格 + 已结算初始寿元 + 世界事实 */
export interface CharacterGenesisOutcome {
  innate: CharacterInnateProfile
  initialLifespan: InitialLifespanResult
  /** 本局世界参数（v0.13）：灵气浓度 + 世界背景 */
  world: WorldState
}

/**
 * 生产生成链（v0.12 / v0.13 唯一编排源）：
 *
 *   reincarnate(rng)                          —— 八字 / 属性 / 亲和度
 *   → calculateInitialLifespan(体质, rng, life) —— 恰好一次 rng.int
 *   → generateWorld(rng, tables)               —— 恰好两次 rng.next
 *
 * 三段在同一注入 RNG 流上按固定顺序消耗；全部结束后的状态由调用方
 * 写入 GameState.rng。createNewGame 与 character-genesis Scenario
 * 一律复用本函数，禁止各自复制公式或分叉 RNG 消耗顺序——那会破坏
 * 「同 seed ⇒ 同命格同寿元同世界」。
 */
export function generateCharacterGenesis(
  rng: RandomSource,
  life: LifeConfig = LIFE_CONFIG,
  tables: WorldTablesConfig = WORLD_CONFIG,
): CharacterGenesisOutcome {
  const innate = reincarnate(rng)
  const initialLifespan = calculateInitialLifespan(
    innate.attributes.constitution,
    rng,
    life,
  )
  const world = generateWorld(rng, tables)
  return { innate, initialLifespan, world }
}
