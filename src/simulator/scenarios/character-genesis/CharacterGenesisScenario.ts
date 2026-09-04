import { SeededRandom } from "../../../engine/rng/SeededRandom.ts"
import { generateCharacterGenesis } from "../../../systems/genesis/generateCharacterGenesis.ts"
import { calculatePracticeEfficiency } from "../../../systems/cultivation/practiceEfficiency.ts"
import { TECHNIQUE_TABLE } from "../../../data/techniques.ts"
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
 * v0.15 功法倍率：按主灵根从正式功法表查匹配的凡品基础功法
 * （即云游老道将传授的那本），用功法五行 / 速度上限 / 速度加成
 * 结算修为倍率——数值全部取自功法定义，不在本文件硬编码。
 */
export const characterGenesisScenario: SimulationScenario<
  CharacterGenesisConfig,
  CharacterGenesisSample
> = {
  id: "character-genesis",
  run(context) {
    const result = generateCharacterGenesis(new SeededRandom(context.seed))
    const { grade, talents } = projectTalent(result.innate.innateTalent.rarity)
    const mainRootTechniqueId =
      TECHNIQUE_TABLE.mainRootTechniqueByElement[result.innate.mainRootElement]
    const technique = TECHNIQUE_TABLE.techniques.find(
      (candidate) => candidate.id === mainRootTechniqueId,
    )
    if (technique === undefined) {
      // 生产表经 validateTechniqueTable 校验且映射五行完备，此为防御性兜底
      throw new RangeError(`主灵根 ${result.innate.mainRootElement} 无匹配功法：${mainRootTechniqueId}`)
    }
    const efficiency = calculatePracticeEfficiency({
      affinity: result.innate.affinity,
      techniqueElement: technique.element,
      world: result.world,
      baseSpeedCapBps: technique.baseSpeedCapBps,
      otherSpeedBonusBps: technique.cultivationSpeedBonusBps,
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
      // 切片 4：生产命格的八字直接投影（零额外 RNG 消耗）
      bazi: result.innate.bazi,
    }
  },
}
