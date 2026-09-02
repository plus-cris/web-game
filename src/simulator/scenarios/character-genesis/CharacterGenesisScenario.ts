import { SeededRandom } from "../../../engine/rng/SeededRandom.ts"
import { generateCharacterGenesis } from "../../../systems/genesis/generateCharacterGenesis.ts"
import { calculatePracticeEfficiency } from "../../../systems/cultivation/practiceEfficiency.ts"
import { CULTIVATION_EFFICIENCY_CONFIG } from "../../../data/cultivation-efficiency.ts"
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
 * v0.12 / v0.13：经 generateCharacterGenesis 生产链生成样本——
 * 投胎 + 初始寿元 + 世界抽取共用同一 RNG 流（寿元一次 rng.int、
 * 世界两次 next），与 createNewGame 完全同源，统计口径即生产口径。
 *
 * v0.13 假想功法倍率：主灵根当功法五行、默认基础上限，仅作观察口径
 * 的效率结算，不建立功法持有状态（功法系统接入前的过渡统计）。
 */
export const characterGenesisScenario: SimulationScenario<
  CharacterGenesisConfig,
  CharacterGenesisSample
> = {
  id: "character-genesis",
  run(context) {
    const result = generateCharacterGenesis(new SeededRandom(context.seed))
    const { grade, talents } = projectTalent(result.innate.innateTalent.rarity)
    const efficiency = calculatePracticeEfficiency({
      affinity: result.innate.affinity,
      techniqueElement: result.innate.mainRootElement,
      world: result.world,
      baseSpeedCapBps: CULTIVATION_EFFICIENCY_CONFIG.defaultBaseSpeedCapBps,
    })
    return {
      mainRootElement: result.innate.mainRootElement,
      grade,
      attributes: result.innate.attributes,
      talents,
      sameElementCount: result.innate.sameElementCount,
      affinity: result.innate.affinity,
      naturalLifespan: result.initialLifespan.total,
      world: result.world,
      finalMultiplierBps: efficiency.finalMultiplierBps,
    }
  },
}
