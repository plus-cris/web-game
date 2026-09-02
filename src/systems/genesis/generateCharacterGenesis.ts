import type { CharacterInnateProfile } from "../../engine/CharacterProfile.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { LIFE_CONFIG } from "../../data/life.ts"
import type { LifeConfig } from "../life/life.types.ts"
import type { InitialLifespanResult } from "../life/calculateInitialLifespan.ts"
import { calculateInitialLifespan } from "../life/calculateInitialLifespan.ts"
import { reincarnate } from "../reincarnation/reincarnation.ts"

/** 生产生成链的完整产物：先天命格 + 已结算初始寿元 */
export interface CharacterGenesisOutcome {
  innate: CharacterInnateProfile
  initialLifespan: InitialLifespanResult
}

/**
 * 生产生成链（v0.12 唯一编排源）：
 *
 *   reincarnate(rng)
 *   → calculateInitialLifespan(innate.attributes.constitution, rng, life)
 *
 * 投胎与寿元抽取消耗同一条注入 RNG 流；ReincarnationResult 保持
 * CharacterInnateProfile 语义（寿元不塞进先天资料）。createNewGame
 * 与 character-genesis Scenario 一律复用本函数，禁止各自复制寿元公式
 * 或分叉 RNG 消耗顺序——那会破坏「同 seed ⇒ 同命格同寿元」。
 */
export function generateCharacterGenesis(
  rng: RandomSource,
  life: LifeConfig = LIFE_CONFIG,
): CharacterGenesisOutcome {
  const innate = reincarnate(rng)
  const initialLifespan = calculateInitialLifespan(
    innate.attributes.constitution,
    rng,
    life,
  )
  return { innate, initialLifespan }
}
