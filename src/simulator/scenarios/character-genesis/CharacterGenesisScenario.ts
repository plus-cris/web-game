import { SeededRandom } from "../../../engine/rng/SeededRandom.ts"
import { generateCharacterGenesis } from "../../../systems/genesis/generateCharacterGenesis.ts"
import type { InnateTalent } from "../../../engine/CharacterProfile.ts"
import type { SimulationScenario } from "../../core/SimulationTypes.ts"
import type {
  CharacterGenesisConfig,
  CharacterGenesisGrade,
  CharacterGenesisSample,
  CharacterGenesisTalentId,
} from "./CharacterGenesisTypes.ts"

function projectTalent(rarity: InnateTalent["rarity"]): {
  grade: CharacterGenesisGrade
  talents: readonly CharacterGenesisTalentId[]
} {
  switch (rarity) {
    case "NONE":
      return { grade: "NORMAL", talents: [] }
    case "SR":
      return { grade: "SR", talents: ["same_element_sr"] }
    case "SSR":
      return { grade: "SSR", talents: ["same_element_ssr"] }
  }
}

/**
 * v0.12：经 generateCharacterGenesis 生产链生成样本——
 * 投胎 + 初始寿元共用同一 RNG 流（寿元抽取恰好一次 rng.int），
 * 与 createNewGame 完全同源，统计口径即生产口径。
 */
export const characterGenesisScenario: SimulationScenario<
  CharacterGenesisConfig,
  CharacterGenesisSample
> = {
  id: "character-genesis",
  run(context) {
    const result = generateCharacterGenesis(new SeededRandom(context.seed))
    const { grade, talents } = projectTalent(result.innate.innateTalent.rarity)
    return {
      mainRootElement: result.innate.mainRootElement,
      grade,
      attributes: result.innate.attributes,
      talents,
      sameElementCount: result.innate.sameElementCount,
      affinity: result.innate.affinity,
      naturalLifespan: result.initialLifespan.total,
    }
  },
}
