import type { Condition } from "./Condition.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"
import type { RealmGaussianConfig } from "./realmDistribution.ts"

/**
 * EventPool 回答「这一类事件每 tick 怎么参与抽取」；
 * LifeEvent 回答「这个具体事件何时 eligible、权重与 Effect」。
 * 两层职责不混：Pool 不声明 Effect，Event 不声明 draws / triggerChance / order。
 */
export interface EventPoolSelection {
  /** 当前 tick 中最多抽取多少个事件（严格上限，杜绝无限事件链） */
  draws: number
  /** 当前 Pool 在这个 tick 中参与抽取的概率，范围 0~1。默认 1 */
  triggerChance?: number
  /** 同一个 LifeEvent 是否允许在同一 tick 内被同一 Pool 重复抽中。默认 false */
  replacement?: boolean
  /** 遭遇池离散高斯正态分布权重配置（以玩家当前境界序号为均值） */
  realmGaussian?: RealmGaussianConfig
  /** 为 true 时，若池内无任何合格事件则直接跳过且不消耗 triggerChance RNG（用于终局池零 RNG 契约） */
  skipRollIfNoEligible?: boolean
}

export interface LifeEventPoolDefinition {
  id: string
  /** 同一 tick 内的执行顺序（升序）；执行不依赖内容数组原始顺序 */
  order: number
  conditions: readonly Condition[]
  selection: EventPoolSelection
  events: readonly LifeEventDefinition[]
}
