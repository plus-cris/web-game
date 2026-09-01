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
}
