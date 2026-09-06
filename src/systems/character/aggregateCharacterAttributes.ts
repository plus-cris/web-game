import type { GameState } from "../../engine/GameState.ts"
import { queryCharacterAttributes } from "../../modules/character/index.ts"
import type { CharacterStatsConfig, EffectiveCharacterAttributes } from "../../modules/character/index.ts"

/** 旧 GameState 适配；所有聚合规则复用 Character 的公开纯查询。 */
export function aggregateCharacterAttributes(
  state: GameState,
  config?: CharacterStatsConfig,
): EffectiveCharacterAttributes {
  return queryCharacterAttributes({
    attributes: state.player.innate.attributes,
    cultivation: state.player.cultivation,
  }, config)
}
