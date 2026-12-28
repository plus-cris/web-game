import type { Condition } from "./Condition.ts"
import type { Effect } from "./Effect.ts"
import type { LifespanUrgencyConfig } from "./breakthroughAppraisal.ts"

/** LifeEvent 自动结果分支：按声明顺序检查 conditions，首个通过项生效。 */
export interface LifeEventOutcome {
  id: string
  conditions: readonly Condition[]
  effects: readonly Effect[]
}

/** LifeEvent 是游戏「内容」，不是 DomainEvent。 */
interface LifeEventBase {
  id: string
  conditions: readonly Condition[]
  weight: number
  /** 整个游戏生命周期最多触发多少次。undefined = unlimited。不设 once，统一用本字段 */
  maxOccurrences?: number
  /** 两次触发之间至少间隔多少个季（累计季数 - lastTriggeredSeason >= cooldown 才 eligible）。undefined / <=0 = 无冷却 */
  cooldown?: number
  /** 事件对应的目标境界序号（0=凡人:根基 .. 16=元婴:大圆满），供 pool.selection.realmGaussian 正态权重计算 */
  realmIndex?: number
  /** 事件选择优先级（数值越高越先抽取，默认 0；用于终局池确保雷劫死亡优先于普通战斗失败死亡） */
  priority?: number
  /** 寿元将尽动态加权与必触发配置（例如寿尽渡劫事件）。 */
  lifespanUrgency?: LifespanUrgencyConfig
  /** 事件的修仙剧情描述文案 */
  description?: string
  /** 事件链调度说明（所属链、上游前置、读写/清除标记、下游解锁事件） */
  chainSchedule?: string
}

/**
 * 直接效果与自动结果分支在类型层互斥：空 effects 合法，分支结构由
 * validateLifeEventPools 进一步约束 fallback 与 Outcome ID。
 */
export type DirectLifeEventDefinition = LifeEventBase & {
  effects: readonly Effect[]
  outcomes?: never
}

export type OutcomeLifeEventDefinition = LifeEventBase & {
  effects?: never
  outcomes: readonly LifeEventOutcome[]
  /** 分支选择策略：默认 first_match（首项条件匹配）；phase_breakthrough_appraisal 为 5 因子 4 分支随机鉴定。 */
  outcomeResolution?: "first_match" | "phase_breakthrough_appraisal"
}

export type LifeEventDefinition = DirectLifeEventDefinition | OutcomeLifeEventDefinition
