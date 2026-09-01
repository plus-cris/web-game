import { describe, expect, it } from "vitest"
import { SeededRandom } from "../../../engine/rng/SeededRandom.ts"
import { reincarnate } from "../../../systems/reincarnation/reincarnation.ts"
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
  it.each(CASES)("seed=$seed 通过真实 reincarnate 投影 $grade 样本", ({ seed, grade, talents }) => {
    const context = { runIndex: 7, seed }
    const productionResult = reincarnate(new SeededRandom(seed))
    const sample = characterGenesisScenario.run(context, {})

    expect(sample).toEqual({
      mainRootElement: productionResult.mainRootElement,
      grade,
      attributes: productionResult.attributes,
      talents,
      sameElementCount: productionResult.sameElementCount,
    })
  })

  it("相同 context seed 产生完全相同且相互独立的 Sample", () => {
    const context = { runIndex: 0, seed: 42 }
    const first = characterGenesisScenario.run(context, {})
    const second = characterGenesisScenario.run(context, {})

    expect(first).toEqual(second)
    expect(first).not.toBe(second)
    expect(first.attributes).not.toBe(second.attributes)
  })
})
