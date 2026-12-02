import { createGameRuntime } from "../../../app/createGameRuntime.ts"
import { TECHNIQUE_TABLE } from "../../../data/techniques.ts"
import type { InnateTalent } from "../../../modules/character/index.ts"
import { deriveGlobalModifiers } from "../../../modules/cultivation/index.ts"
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

/** 以生产入口投胎，估算习得主灵根对应的基础功法后可达到的修炼倍率。 */
export const characterGenesisScenario: SimulationScenario<
  CharacterGenesisConfig,
  CharacterGenesisSample
> = {
  id: "character-genesis",
  run(context) {
    const { player, life, world } = createGameRuntime({ seed: context.seed }).getSnapshot()
    const { innate } = player.character
    const { grade, talents } = projectTalent(innate.innateTalent.rarity)
    const activeTechniqueId = TECHNIQUE_TABLE.mainRootTechniqueByElement[innate.mainRootElement]
    const { cultivationGain } = deriveGlobalModifiers({
      player: { innate, acquired: { techniques: { activeTechniqueId } } },
      world,
    })
    return {
      mainRootElement: innate.mainRootElement,
      grade,
      attributes: innate.attributes,
      talents,
      sameElementCount: innate.sameElementCount,
      affinity: innate.affinity,
      naturalLifespan: life.naturalLifespan,
      world,
      finalMultiplierBps: cultivationGain.multiplierBps,
      // 切片 4：生产命格的八字直接投影（零额外 RNG 消耗）
      bazi: innate.bazi,
    }
  },
}
