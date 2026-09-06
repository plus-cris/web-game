import {
  AFFINITY_KEY_BY_ELEMENT,
  CHARACTER_BASE_SCORE,
  ELEMENTS,
  PILLAR_WEIGHT,
} from "../../data/module/rebirth/index.ts"
import {
  getBranchElement,
  getElementRelationCoefficient,
  getStemElement,
} from "./elements.ts"
import type { Affinity, Bazi, Element } from "./model.ts"

/**
 * 统一五行亲和度（v0.12）：四柱每个天干 / 地支用同一套公式
 * 向全部五种目标五行累积，只有柱权重不同——日柱不再有特殊评分分支。
 *
 *   affinity[target] += baseScore × pillarWeight × relationCoefficient(source, target)
 *
 * 不变式（由测试锁定）：
 * - PILLAR_WEIGHT 四柱权重总和为 1；
 * - 任意合法八字的五项亲和度总和恒为 1650
 *   = (STEM 400 + BRANCH 200) × 权重和 1 × 关系系数行和 2.75；
 * - 生克方向只由 RELATION_COEFFICIENT 表达，本函数零 RNG、零 mutation。
 */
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

export function calculateAffinity(bazi: Bazi): Affinity {
  const characters = [
    [getStemElement(bazi.year.stem), CHARACTER_BASE_SCORE.STEM, PILLAR_WEIGHT.YEAR],
    [getBranchElement(bazi.year.branch), CHARACTER_BASE_SCORE.BRANCH, PILLAR_WEIGHT.YEAR],
    [getStemElement(bazi.month.stem), CHARACTER_BASE_SCORE.STEM, PILLAR_WEIGHT.MONTH],
    [getBranchElement(bazi.month.branch), CHARACTER_BASE_SCORE.BRANCH, PILLAR_WEIGHT.MONTH],
    [getStemElement(bazi.day.stem), CHARACTER_BASE_SCORE.STEM, PILLAR_WEIGHT.DAY],
    [getBranchElement(bazi.day.branch), CHARACTER_BASE_SCORE.BRANCH, PILLAR_WEIGHT.DAY],
    [getStemElement(bazi.hour.stem), CHARACTER_BASE_SCORE.STEM, PILLAR_WEIGHT.HOUR],
    [getBranchElement(bazi.hour.branch), CHARACTER_BASE_SCORE.BRANCH, PILLAR_WEIGHT.HOUR],
  ] as const

  let affinity = createEmptyAffinity()
  for (const [element, baseScore, pillarWeight] of characters) {
    affinity = addAffinity(
      affinity,
      calculateElementContribution(element, baseScore, pillarWeight),
    )
  }
  return affinity
}
