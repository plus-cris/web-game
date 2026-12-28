import { DEATH_CAUSES } from "../../../modules/character/index.ts"
import type { DeathCause } from "../../../modules/character/index.ts"
import type { LifeConfig } from "../../../modules/rebirth/index.ts"
import type { Element } from "../../../modules/character/index.ts"
import type { ResourceId } from "../../../modules/resources/index.ts"
import type { TechniqueId } from "../../../modules/techniques/index.ts"
import type { NumericSummary } from "../../stats/NumericSummary.ts"
import type { CountRate } from "../character-genesis/CharacterGenesisTypes.ts"

/**
 * full-life 场景配置：投胎 → 人生事件循环 → 死亡 的完整单局。
 * life 提供时覆盖默认生命内容表（测试注入小寿元参数加速闭环）；
 * maxYears 是循环安全上限（默认 200）：寿元由投胎动态决定，
 * 循环只以 player.life.status === "dead" 收场，达到上限仍未死亡
 * 视为配置 / 引擎缺陷，明确失败而非伪造死亡。
 */
export type BreakthroughPolicy = "annual" | "retry"
export interface FullLifeConfig {
  breakthroughPolicy?: BreakthroughPolicy
  life?: LifeConfig
  maxYears?: number
}

/**
 * 死因全集（运行时枚举），单一来源指向 modules/character 的 DEATH_CAUSES。
 */
export const FULL_LIFE_DEATH_CAUSES = DEATH_CAUSES satisfies readonly DeathCause[]

/**
 * 后天资源全集（v0.9；v0.11 增真气）：终值统计的迭代源。
 * 资源种类扩充时与 modules/resources 的 RESOURCE_IDS 同步登记。
 */
export const FULL_LIFE_RESOURCE_IDS = [
  "气血",
  "灵石",
  "声望",
  "真气",
] as const satisfies readonly ResourceId[]

/**
 * 无主修功法在动态键表中的行键（v0.15）：JSON 对象键必须是 string，
 * 用字面量 "null" 承载 null 语义；展示层译作「无功法」。
 */
export const NO_TECHNIQUE_KEY = "null"

/** 单局样本：投胎底色 + 终局事实 + 途中成就 */
export interface FullLifeSample {
  mainRootElement: Element
  /** v0.12：投胎定数的天生寿元（naturalLifespan，未经任何延寿） */
  naturalLifespan: number
  deathAge: number
  deathCause: DeathCause
  /** 最终境界键："stage"（无 phase）或 "stage:phase" */
  finalRealm: string
  finalStage: string
  finalPhase: string | null
  finalExp: number
  stageBreakthroughs: number
  phaseBreakthroughs: number
  /** 本局 life_event.triggered 次数（eventId → count） */
  eventCounts: Record<string, number>
  /** 本局真实 outcome_resolved 次数（eventId:outcomeId → count） */
  outcomeCounts: Record<string, number>
  /** 原始先天智力（未经扰动） */
  intelligence: number
  /** 本局 偶有所悟 触发次数（顿悟） */
  cultivationInsightCount: number
  /** 终局时三项后天资源的持有量（v0.9） */
  finalResources: Record<ResourceId, number>
  resourceCaps?: Record<ResourceId, number | null>
  /** v0.15：终局主修功法（从终态 acquired.techniques 读取，null = 无功法） */
  finalActiveTechniqueId: TechniqueId | null
  /**
   * 切片 4：本局 resource.changed 的只读 ledger（按资源分组的因果链）。
   * 在 scenario 的 dispatch 循环中提取，不改变事件结算本身；
   * 仅含产生过事件的资源键（缺键 = 无事件）；供聚合器逐局校验
   * after = before + appliedDelta、链衔接与终态一致。
   */
  resourceEvents: Partial<Record<ResourceId, readonly ResourceLedgerEntry[]>>
}

/**
 * 切片 4：resource.changed 的精简投影（丢 type / characterId 冗余字段）。
 * before / after / appliedDelta 为事件结算事实，requestedDelta 为内容表申请值。
 */
export interface ResourceLedgerEntry {
  readonly maximum?: number | null
  readonly before: number
  readonly requestedDelta: number
  readonly appliedDelta: number
  readonly after: number
}

/** 切片 4：单条资源守恒违规（runIndex 定位局、eventIndex 定位链上位置） */
export interface ResourceConservationViolation {
  readonly runIndex: number
  readonly resource: ResourceId
  /** 链上事件序号；-1 表示非事件级违规（首链 / 终态 / 无事件类） */
  readonly eventIndex: number
  readonly reason: string
  readonly detail: string
}

/**
 * 切片 4：跨局资源守恒观测——聚合器在统计循环内逐局校验 ledger，
 * 正常应为 checkedRuns = total 且零违规。violations 截断上限
 * MAX_RESOURCE_VIOLATIONS，violationCount 永远是真实总数。
 */
export interface ResourceConservationReport {
  checkedRuns: number
  violationCount: number
  violations: ResourceConservationViolation[]
}

export const MAX_RESOURCE_VIOLATIONS = 16

/** 按原始智力分组的顿悟统计（v0.6） */
export interface IntelligenceInsightEntry {
  /** 该智力值的局数 */
  runs: number
  /** 该智力值全部局的顿悟总次数 */
  occurrences: number
  /** occurrences / runs（finalize 时计算） */
  averagePerRun: number
}

export interface FullLifeSimulationResult {
  resourceCapMaxima?: Record<ResourceId, number | null>
  total: number
  /** v0.12：投胎定数寿元分布（与 deathAge 对照可观察延寿类内容的未来效果） */
  naturalLifespan: NumericSummary
  deathAge: NumericSummary
  /** rate 以 total 为分母 */
  deathCause: Record<DeathCause, CountRate>
  /** 动态键（出现过的境界）；rate 以 total 为分母 */
  finalRealm: Record<string, CountRate>
  finalExp: NumericSummary
  stageBreakthroughs: NumericSummary
  phaseBreakthroughs: NumericSummary
  /** 全部局累计触发次数（eventId → count），不折算 rate */
  eventTotals: Record<string, number>
  /** 全部局累计 Outcome 次数（eventId:outcomeId → count），不折算 rate */
  outcomeTotals: Record<string, number>
  /** 主灵根 × 最终境界交叉；rate 以该主灵根人数为分母 */
  realmByElement: Record<Element, Record<string, CountRate>>
  /** 原始智力分布（NumericSummary） */
  intelligence: NumericSummary
  /** 每局顿悟次数分布（NumericSummary） */
  cultivationInsightCount: NumericSummary
  /** 原始智力（十进制字符串键）→ 顿悟分组统计 */
  insightByIntelligence: Record<string, IntelligenceInsightEntry>
  /** 终局后天资源分布（v0.9）：每种资源一项 NumericSummary */
  resources: Record<ResourceId, NumericSummary>
  /**
   * v0.15：最终主修功法分布（动态键：出现过的功法 ID + "null"=无功法）；
   * rate 以 total 为分母——"null" 行即无功法结局数量与占比
   */
  finalTechnique: Record<string, CountRate>
  /** v0.15：按主修功法的最终修为统计（动态键同上）；averageExp 在 finalize 计算 */
  finalExpByTechnique: Record<string, TechniqueExpEntry>
  /**
   * v0.15：主灵根 → 最终主修功法（含 "null"=无功法）→ 局数。
   * 用于验证生产内容映射始终匹配（木→青木引气诀 等）
   */
  techniqueByMainRoot: Record<Element, Record<string, number>>
  /**
   * 切片 4：按局资源守恒观测（after = before + appliedDelta、
   * 链衔接、终态一致）。正常状态 checkedRuns === total 且零违规。
   */
  resourceConservation: ResourceConservationReport
}

/** 按主修功法的最终修为统计行（v0.15）：averageExp 在 finalize 计算 */
export interface TechniqueExpEntry {
  /** 该功法的局数 */
  runs: number
  /** 该功法全部局的最终修为之和 */
  totalExp: number
  /** totalExp / runs */
  averageExp: number
}
