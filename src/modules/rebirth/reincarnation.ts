import type { RandomSource } from "../rng/index.ts"
import { calculateAffinity } from "./affinity.ts"
import { generateAttributes } from "./attributes.ts"
import { generateBazi } from "./baziGenerator.ts"
import { getStemElement } from "./elements.ts"
import { evaluateInnateTalent } from "./innateTalent.ts"
import type { RebirthResult } from "./model.ts"

export function reincarnate(rng: RandomSource): RebirthResult {
  const bazi = generateBazi(rng)
  const { sameElementCount, innateTalent } = evaluateInnateTalent(bazi)

  return {
    bazi,
    mainRootElement: getStemElement(bazi.day.stem),
    affinity: calculateAffinity(bazi),
    sameElementCount,
    innateTalent,
    attributes: generateAttributes(bazi, rng),
  }
}
