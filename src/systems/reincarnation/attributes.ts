import {
  ATTRIBUTE_ELEMENT_MATRIX,
  ATTRIBUTE_KEYS,
  ATTRIBUTE_RANDOM_RANGE,
} from "../../data/reincarnation.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { getBaziElements } from "./bazi.ts"
import type { Bazi, CharacterAttributes } from "./model.ts"

export function generateAttributes(
  bazi: Bazi,
  rng: RandomSource,
): CharacterAttributes {
  const attributes: CharacterAttributes = {
    constitution: rng.int(ATTRIBUTE_RANDOM_RANGE.MIN, ATTRIBUTE_RANDOM_RANGE.MAX),
    intelligence: rng.int(ATTRIBUTE_RANDOM_RANGE.MIN, ATTRIBUTE_RANDOM_RANGE.MAX),
    willpower: rng.int(ATTRIBUTE_RANDOM_RANGE.MIN, ATTRIBUTE_RANDOM_RANGE.MAX),
    charisma: rng.int(ATTRIBUTE_RANDOM_RANGE.MIN, ATTRIBUTE_RANDOM_RANGE.MAX),
    luck: rng.int(ATTRIBUTE_RANDOM_RANGE.MIN, ATTRIBUTE_RANDOM_RANGE.MAX),
  }

  for (const element of getBaziElements(bazi)) {
    const modifier = ATTRIBUTE_ELEMENT_MATRIX[element]
    for (const key of ATTRIBUTE_KEYS) {
      attributes[key] += modifier[key]
    }
  }

  return attributes
}

