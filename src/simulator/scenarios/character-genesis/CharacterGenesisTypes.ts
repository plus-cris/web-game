import type { NumericSummary } from "../../stats/NumericSummary.ts"
import type {
  CharacterAttributes,
  Element,
} from "../../../systems/reincarnation/model.ts"

export type CharacterGenesisConfig = Record<string, never>

export const CHARACTER_GENESIS_GRADES = ["NORMAL", "SR", "SSR"] as const
export type CharacterGenesisGrade = (typeof CHARACTER_GENESIS_GRADES)[number]

export const CHARACTER_GENESIS_TALENT_IDS = [
  "same_element_sr",
  "same_element_ssr",
] as const
export type CharacterGenesisTalentId = (typeof CHARACTER_GENESIS_TALENT_IDS)[number]

export interface CharacterGenesisSample {
  mainRootElement: Element
  grade: CharacterGenesisGrade
  attributes: CharacterAttributes
  talents: readonly CharacterGenesisTalentId[]
  sameElementCount: number
}

export interface CountRate {
  count: number
  /** 0~1 区间的比例。 */
  rate: number
}

export interface CharacterGenesisSimulationResult {
  total: number
  /** rate 以 total 为分母。 */
  primaryElementDistribution: Record<Element, CountRate>
  /** rate 以 total 为分母。 */
  gradeDistribution: Record<CharacterGenesisGrade, CountRate>
  /** rate 以对应主元素的人数为分母。 */
  gradeByElement: Record<Element, Record<CharacterGenesisGrade, CountRate>>
  attributes: Record<keyof CharacterAttributes, NumericSummary>
  /** rate 以 total 为分母。 */
  talents: Record<CharacterGenesisTalentId, CountRate>
}
