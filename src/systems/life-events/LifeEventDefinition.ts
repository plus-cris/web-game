import type { Condition } from "../../engine/conditions/Condition.ts"
import type { Effect } from "../../engine/effects/Effect.ts"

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
  /** 两次触发之间至少间隔多少个 tick（year - lastTriggeredAt >= cooldown 才 eligible）。undefined / <=0 = 无冷却 */
  cooldown?: number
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
}

export type LifeEventDefinition = DirectLifeEventDefinition | OutcomeLifeEventDefinition
