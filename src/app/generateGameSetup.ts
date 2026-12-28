import type { CharacterInnateProfile } from "../modules/character/index.ts"
import { SeededRandom } from "../modules/rng/index.ts"
import type { RandomSource } from "../modules/rng/index.ts"
import { generateCharacter } from "../modules/rebirth/index.ts"
import type { LifeConfig, InitialLifespanResult } from "../modules/rebirth/index.ts"
import { generateWorld } from "../modules/world/index.ts"
import type { WorldState, WorldTablesConfig } from "../modules/world/index.ts"
import { LIFE_CONFIG } from "../data/module/rebirth/index.ts"
import { WORLD_CONFIG } from "../data/module/world/index.ts"

/** 整局装配产物；角色生成归 Rebirth，世界生成归 World。 */
export interface GameSetup {
  innate: CharacterInnateProfile
  initialLifespan: InitialLifespanResult
  initialAge: number
  world: WorldState
}

/** 批量角色生成场景的装配适配：先角色、后世界，同一注入随机流。 */
export function generateGameSetup(
  rng: RandomSource,
  life: LifeConfig = LIFE_CONFIG,
  tables: WorldTablesConfig = WORLD_CONFIG,
): GameSetup {
  const { character, initialLifespan } = generateCharacter(rng, life)
  const world = generateWorld(rng, tables)
  return { innate: character.innate, initialLifespan, initialAge: character.age, world }
}

/** 纯只读预览某整数种子将生成的角色命格、寿元、开局年龄与世界参数；与新开局共用同一套生产生成链。 */
export function previewGameSetup(seed: number): GameSetup {
  return generateGameSetup(new SeededRandom(seed))
}
