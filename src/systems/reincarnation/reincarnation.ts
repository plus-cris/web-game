import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { calculateAffinity } from "./affinity.ts"
import { generateAttributes } from "./attributes.ts"
import { getDayPillarTier } from "./bazi.ts"
import { generateBazi } from "./baziGenerator.ts"
import { getStemElement } from "./elements.ts"
import { evaluateInnateTalent } from "./innateTalent.ts"
import type { ReincarnationResult } from "./model.ts"

export function reincarnate(rng: RandomSource): ReincarnationResult {
  const bazi = generateBazi(rng)
  const { sameElementCount, innateTalent } = evaluateInnateTalent(bazi)

  return {
    bazi,
    dayTier: getDayPillarTier(bazi.day),
    mainRootElement: getStemElement(bazi.day.stem),
    affinity: calculateAffinity(bazi),
    sameElementCount,
    innateTalent,
    attributes: generateAttributes(bazi, rng),
  }
}
