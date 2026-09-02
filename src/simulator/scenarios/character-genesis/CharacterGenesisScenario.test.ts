import { describe, expect, it } from "vitest"
import { SeededRandom } from "../../../engine/rng/SeededRandom.ts"
import { generateCharacterGenesis } from "../../../systems/genesis/generateCharacterGenesis.ts"
import { calculatePracticeEfficiency } from "../../../systems/cultivation/practiceEfficiency.ts"
import { CULTIVATION_EFFICIENCY_CONFIG } from "../../../data/cultivation-efficiency.ts"
import { characterGenesisScenario } from "./CharacterGenesisScenario.ts"
import type { CharacterGenesisGrade, CharacterGenesisTalentId } from "./CharacterGenesisTypes.ts"

const CASES = [
  { seed: 0, grade: "NORMAL", talents: [] },
  { seed: 10, grade: "SR", talents: ["same_element_sr"] },
  { seed: 108, grade: "SSR", talents: ["same_element_ssr"] },
] as const satisfies readonly {
  seed: number
  grade: CharacterGenesisGrade
  talents: readonly CharacterGenesisTalentId[]
}[]

describe("characterGenesisScenario", () => {
  it.each(CASES)("seed=$seed 通过生产生成链投影 $grade 样本", ({ seed, grade, talents }) => {
    const context = { runIndex: 7, seed }
    const productionResult = generateCharacterGenesis(new SeededRandom(seed))
    const sample = characterGenesisScenario.run(context, {})
    const expectedEfficiency = calculatePracticeEfficiency({
      affinity: productionResult.innate.affinity,
      techniqueElement: productionResult.innate.mainRootElement,
      world: productionResult.world,
      baseSpeedCapBps: CULTIVATION_EFFICIENCY_CONFIG.defaultBaseSpeedCapBps,
    })

    expect(sample).toEqual({
      mainRootElement: productionResult.innate.mainRootElement,
      grade,
      attributes: productionResult.innate.attributes,
      talents,
      sameElementCount: productionResult.innate.sameElementCount,
      affinity: productionResult.innate.affinity,
      naturalLifespan: productionResult.initialLifespan.total,
      world: productionResult.world,
      finalMultiplierBps: expectedEfficiency.finalMultiplierBps,
    })
  })

  it("v0.12：affinity 与 naturalLifespan 直接来自生产链结算结果", () => {
    const context = { runIndex: 0, seed: 42 }
    const sample = characterGenesisScenario.run(context, {})
    const productionResult = generateCharacterGenesis(new SeededRandom(42))

    expect(sample.affinity).toEqual(productionResult.innate.affinity)
    expect(sample.naturalLifespan).toBe(productionResult.initialLifespan.total)
    // 样本可 JSON 序列化（纯数据）
    expect(JSON.parse(JSON.stringify(sample))).toEqual(sample)
  })

  it("相同 context seed 产生完全相同且相互独立的 Sample", () => {
    const context = { runIndex: 0, seed: 42 }
    const first = characterGenesisScenario.run(context, {})
    const second = characterGenesisScenario.run(context, {})

    expect(first).toEqual(second)
    expect(first).not.toBe(second)
    expect(first.attributes).not.toBe(second.attributes)
    expect(first.affinity).not.toBe(second.affinity)
  })
})
