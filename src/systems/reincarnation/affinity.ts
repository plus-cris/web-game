import {
  AFFINITY_KEY_BY_ELEMENT,
  CHARACTER_BASE_SCORE,
  DAY_AFFINITY_SCORE,
  ELEMENTS,
  PILLAR_WEIGHT,
} from "../../data/reincarnation.ts"
import { getDayPillarTier } from "./bazi.ts"
import {
  getBranchElement,
  getElementRelationCoefficient,
  getStemElement,
} from "./elements.ts"
import type { Affinity, Bazi, Element, Pillar } from "./model.ts"

function createEmptyAffinity(): Affinity {
  return { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 }
}

function addAffinity(left: Affinity, right: Affinity): Affinity {
  return {
    wood: left.wood + right.wood,
    fire: left.fire + right.fire,
    earth: left.earth + right.earth,
    metal: left.metal + right.metal,
    water: left.water + right.water,
  }
}

export function calculateElementContribution(
  sourceElement: Element,
  baseScore: number,
  pillarWeight: number,
): Affinity {
  const contribution = createEmptyAffinity()
  for (const targetElement of ELEMENTS) {
    const key = AFFINITY_KEY_BY_ELEMENT[targetElement]
    contribution[key] = baseScore
      * pillarWeight
      * getElementRelationCoefficient(sourceElement, targetElement)
  }
  return contribution
}

export function calculateDayAffinity(dayPillar: Pillar): Affinity {
  const affinity = createEmptyAffinity()
  const tierScore = DAY_AFFINITY_SCORE[getDayPillarTier(dayPillar)]
  const mainKey = AFFINITY_KEY_BY_ELEMENT[getStemElement(dayPillar.stem)]
  const branchKey = AFFINITY_KEY_BY_ELEMENT[getBranchElement(dayPillar.branch)]

  affinity[mainKey] += tierScore.main * PILLAR_WEIGHT.DAY
  affinity[branchKey] += tierScore.branch * PILLAR_WEIGHT.DAY
  return affinity
}

export function calculateAffinity(bazi: Bazi): Affinity {
  let affinity = calculateDayAffinity(bazi.day)
  const ordinaryCharacters = [
    [getStemElement(bazi.year.stem), CHARACTER_BASE_SCORE.STEM, PILLAR_WEIGHT.YEAR],
    [getBranchElement(bazi.year.branch), CHARACTER_BASE_SCORE.BRANCH, PILLAR_WEIGHT.YEAR],
    [getStemElement(bazi.month.stem), CHARACTER_BASE_SCORE.STEM, PILLAR_WEIGHT.MONTH],
    [getBranchElement(bazi.month.branch), CHARACTER_BASE_SCORE.BRANCH, PILLAR_WEIGHT.MONTH],
    [getStemElement(bazi.hour.stem), CHARACTER_BASE_SCORE.STEM, PILLAR_WEIGHT.HOUR],
    [getBranchElement(bazi.hour.branch), CHARACTER_BASE_SCORE.BRANCH, PILLAR_WEIGHT.HOUR],
  ] as const

  for (const [element, baseScore, pillarWeight] of ordinaryCharacters) {
    affinity = addAffinity(
      affinity,
      calculateElementContribution(element, baseScore, pillarWeight),
    )
  }
  return affinity
}

