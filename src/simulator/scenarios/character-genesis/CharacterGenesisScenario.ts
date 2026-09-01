import { SeededRandom } from "../../../engine/rng/SeededRandom.ts"
import { reincarnate } from "../../../systems/reincarnation/reincarnation.ts"
import type { InnateTalent } from "../../../systems/reincarnation/model.ts"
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

export const characterGenesisScenario: SimulationScenario<
  CharacterGenesisConfig,
  CharacterGenesisSample
> = {
  id: "character-genesis",
  run(context) {
    const result = reincarnate(new SeededRandom(context.seed))
    const { grade, talents } = projectTalent(result.innateTalent.rarity)
    return {
      mainRootElement: result.mainRootElement,
      grade,
      attributes: result.attributes,
      talents,
      sameElementCount: result.sameElementCount,
    }
  },
}
