import { defineCommand } from "../../core/contracts/command.ts"
import type { CharacterInnateProfile } from "../../engine/CharacterProfile.ts"
import type { WorldState } from "../world/index.ts"
import type { InitialLifespanResult } from "../../systems/life/calculateInitialLifespan.ts"

/**
 * Genesis Module 对外命令。
 *
 * - new_game：投胎编排（顺序与旧 generateCharacterGenesis 逐点一致，
 *   RNG 消耗序严格保持）：
 *
 *     reincarnation.reincarnate        （若干次 RNG）
 *     life.settle_initial_lifespan     （恰好 1 次 rng.int）
 *     character.initialize             （零 RNG）
 *     life.initialize                  （零 RNG）
 *     world.generate                   （恰好 2 次 rng.next）
 *
 *   种子不在命令里——RNG Module 由 Composition Root 按种子构造，
 *   一个 Runtime 实例即一局游戏。
 */
export interface GenesisNewGameResult {
  readonly innate: CharacterInnateProfile
  readonly initialLifespan: InitialLifespanResult
  readonly world: WorldState
}

export const genesisNewGame = defineCommand<"genesis.new_game", void, GenesisNewGameResult>(
  "genesis.new_game",
)
