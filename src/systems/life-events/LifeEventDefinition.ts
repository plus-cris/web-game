import type { Condition } from "../../engine/conditions/Condition.ts"
import type { Effect } from "../../engine/effects/Effect.ts"

/**
 * LifeEvent 是游戏「内容」，不是 DomainEvent。
 * 定义放在 src/data 数据表，本文件只描述结构。
 */
export interface LifeEventDefinition {
  id: string
  conditions: readonly Condition[]
  weight: number
  effects: readonly Effect[]
  /** 整个游戏生命周期最多触发多少次。undefined = unlimited。不设 once，统一用本字段 */
  maxOccurrences?: number
  /** 两次触发之间至少间隔多少个 tick（year - lastTriggeredAt >= cooldown 才 eligible）。undefined / <=0 = 无冷却 */
  cooldown?: number
}
