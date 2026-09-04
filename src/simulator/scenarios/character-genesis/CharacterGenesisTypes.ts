import type { NumericSummary } from "../../stats/NumericSummary.ts"
import type {
  Affinity,
  Bazi,
  CharacterAttributes,
  Element,
} from "../../../engine/CharacterProfile.ts"
import type {
  QiConcentrationId,
  WorldBackgroundId,
  WorldState,
} from "../../../engine/world/world.types.ts"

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
  /** v0.12：五项亲和度原始值（统一四柱公式结算） */
  affinity: Affinity
  /** v0.12：初始寿元（base ± 随机偏移 + 先天体质加成） */
  naturalLifespan: number
  /** v0.13：本局世界事实（灵气浓度 + 世界背景，投胎链抽取） */
  world: WorldState
  /**
   * v0.15：按主灵根匹配的凡品基础功法（正式功法表查定义）结算的
   * 最终修炼速度倍率（BPS）——功法五行 / 上限 / 加成全部取自功法定义。
   */
  finalMultiplierBps: number
  /**
   * 切片 4：生产结果中的 innate.bazi 直接投影（引用生成产物，不重新生成、
   * 不旁路消费 RNG）。供结构合法性统计与 scan 判据使用。
   */
  bazi: Bazi
}

/** 按先天体质分组的初始寿元统计（v0.12）；average 在 finalize 计算 */
export interface LifespanByConstitutionEntry {
  /** 该体质值的局数 */
  runs: number
  /** 该组寿元总和 */
  totalLifespan: number
  /** totalLifespan / runs */
  averageLifespan: number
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
  /** v0.12：五项亲和度分布（功法速度 / 倍率上限 / 抗性等消费规则的设计依据） */
  affinity: Record<keyof Affinity, NumericSummary>
  /** v0.12：五项亲和度之和的分布——不变式锁（恒为 1650） */
  affinityTotal: NumericSummary
  /** v0.12：初始寿元分布 */
  naturalLifespan: NumericSummary
  /** v0.12：先天体质（十进制字符串键）→ 平均初始寿元 */
  lifespanByConstitution: Record<string, LifespanByConstitutionEntry>
  /** v0.13：rate 以 total 为分母。 */
  qiConcentrationDistribution: Record<QiConcentrationId, CountRate>
  /** v0.13：rate 以 total 为分母。 */
  backgroundDistribution: Record<WorldBackgroundId, CountRate>
  /** v0.15：主灵根匹配功法下的最终修炼速度倍率分布（BPS） */
  finalMultiplierBps: NumericSummary
  /**
   * 切片 4：四柱地支五行分布——rate 分母为 total × 4（每局四个地支）。
   * 迁移自 reincarnation.sanity.test.ts 的分布统计。
   */
  branchElementDistribution: Record<Element, CountRate>
  /**
   * 切片 4：八字结构非法局数（四柱 ∉ 六十甲子 / 五虎遁 / 五鼠遁
   * 推导不成立）。生产链正常时应恒为 0——原 baziGenerator.test.ts
   * 的万次循环统计职责迁移至此。
   */
  invalidBaziRuns: number
}
