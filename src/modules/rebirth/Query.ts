import {
  ELEMENTS,
  AFFINITY_KEY_BY_ELEMENT,
  CHARACTER_NAME_MAX_LENGTH,
  CHARACTER_SURNAMES,
  CHARACTER_GIVEN_NAMES,
} from "../../data/module/rebirth/index.ts"
import type { Affinity, Element } from "../character/index.ts"
/** 无持久事实查询；随机生成必须使用 Command。以下为公开纯派生查询。 */
export type RebirthQuery = never
export { calculateAffinity, calculateElementContribution } from "./affinity.ts"
export { deriveMonthPillar, deriveHourPillar, getBaziElements } from "./bazi.ts"
export { getStemElement, getBranchElement, generates, controls, getElementRelationCoefficient } from "./elements.ts"
export { evaluateInnateTalent } from "./innateTalent.ts"
export { getStemRelation } from "./stemRelation.ts"
export type { StemRelation } from "./stemRelation.ts"

/** 五行全集与亲和键映射归 Rebirth；其他模块通过纯查询读取。 */
export function queryElements(): readonly Element[] { return Object.freeze([...ELEMENTS]) }
export function queryAffinityScore(affinity: Affinity, element: Element): number {
  return affinity[AFFINITY_KEY_BY_ELEMENT[element]]
}
/** 只读查询修仙姓名库与长度上限，供界面层真随机取名。 */
export function queryCharacterNamePool(): {
  readonly surnames: readonly string[]
  readonly givenNames: readonly string[]
  readonly maxLength: number
} {
  return {
    surnames: CHARACTER_SURNAMES,
    givenNames: CHARACTER_GIVEN_NAMES,
    maxLength: CHARACTER_NAME_MAX_LENGTH,
  }
}
