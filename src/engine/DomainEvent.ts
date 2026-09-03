import type { GameCommand } from "./GameCommand.ts"
import type { DeathCause } from "./GameState.ts"
import type { ResourceId } from "./resources/resource.types.ts"
import type { TechniqueId } from "./techniques/technique.types.ts"

/**
 * DomainEvent 表示「已经发生的游戏事实」——不是剧情内容，也不是 UI 指令。
 * 只允许经 applyEvent() 修改 GameState，System / Resolver 不得直接改状态。
 */
export interface TimeAdvancedEvent {
  type: "time.advanced"
  from: number
  to: number
}

export interface LifeEventTriggeredEvent {
  type: "life_event.triggered"
  eventId: string
}

/** 已选 LifeEvent 的自动结果已按声明顺序解析完成。 */
export interface LifeEventOutcomeResolvedEvent {
  type: "life_event.outcome_resolved"
  eventId: string
  outcomeId: string
}

/**
 * 修为获取（v0.14 起携带完整结算事实）：
 * - baseAmount：人生事件数据表声明的基础修为；
 * - multiplierBps：结算当时实际使用的最终倍率（BPS，10000 = ×1）；
 * - amount：取整后的实际修为，applyEvent 只累加此值。
 * 直接构造的 cultivation.gained 已是结算完成的事实，落地不得二次乘倍率。
 */
export interface CultivationGainedEvent {
  type: "cultivation.gained"
  characterId: string
  baseAmount: number
  multiplierBps: number
  amount: number
}

/**
 * 后天资源变化（v0.9）：一个 resource.change Effect 恰好产生一条。
 * requestedDelta 是内容表申请值，appliedDelta 是按注入配置上下限
 * 截断后的实际值（恰好落在界上时为 0）；applyEvent 只按 after 写入，
 * 不重新计算规则——结算事实一旦发生即不可变。
 */
export interface ResourceChangedEvent {
  type: "resource.changed"
  characterId: string
  resource: ResourceId
  before: number
  requestedDelta: number
  appliedDelta: number
  after: number
}

/**
 * 学得功法（v0.15）：一个 technique.learn Effect 恰好产生一条。
 * becameActive 由 EffectResolver 在翻译时刻从 GameState 判定
 * （当时无主修 ⇒ 本功法自动成为主修），落地只依据事件字段、不查表。
 */
export interface TechniqueLearnedEvent {
  type: "technique.learned"
  characterId: string
  techniqueId: TechniqueId
  becameActive: boolean
}

/**
 * 突破命令的稳定错误码：UI / 测试据此机器可读地分支，
 * reason 是给人看的补充描述。
 */
export type BreakthroughErrorCode =
  | "CULTIVATION_EXP_INSUFFICIENT"
  | "CULTIVATION_APEX_REACHED"
  | "CULTIVATION_STATE_INVALID"
  | "CULTIVATION_CONFIG_INVALID"

/** 终局封锁：角色死亡后一切推进类命令统一拒绝 */
export type GameErrorCode = BreakthroughErrorCode | "GAME_ALREADY_ENDED"

/** 突破尝试已发生（判定前的事实记录） */
export interface CultivationBreakthroughAttemptedEvent {
  type: "cultivation.breakthrough_attempted"
  characterId: string
  fromStage: string
  fromPhase: string | null
  toStage: string
  toPhase: string | null
  /** 本次突破类别：同境界 phase 推进 | 跨境界 stage 晋升 */
  kind: "phase" | "stage"
  exp: number
  requiredExp: number
}

/** phase 晋升（同 stage 内，必成功） */
export interface CultivationPhaseAdvancedEvent {
  type: "cultivation.phase_advanced"
  characterId: string
  stage: string
  fromPhase: string
  toPhase: string
  exp: number
}

/** stage 晋升（跨大境界，经判定成功） */
export interface CultivationStageAdvancedEvent {
  type: "cultivation.stage_advanced"
  characterId: string
  fromStage: string
  toStage: string
  /** 进入新境界后的第一个 phase（若新境界无 phase 则为 null） */
  toPhase: string | null
  exp: number
}

/** 大境界突破失败（exp / stage / phase / 时间均不受影响，仅 RNG 前进） */
export interface CultivationBreakthroughFailedEvent {
  type: "cultivation.breakthrough_failed"
  characterId: string
  fromStage: string
  fromPhase: string | null
  toStage: string
  toPhase: string | null
  exp: number
}

/**
 * 玩家死亡（v0.5 终局事件）。age / atYear 由 EffectResolver 在结算时刻
 * 从 GameState 捕获；落地后本 tick 立即终止、剩余时间推进作废。
 */
export interface CharacterDiedEvent {
  type: "character.died"
  characterId: string
  cause: DeathCause
  age: number
  atYear: number
}

export interface CommandRejectedEvent {
  type: "command.rejected"
  command: GameCommand
  reason: string
  /** 稳定错误码（可选：time.advance 非法参数等历史拒绝路径暂未编码） */
  code?: GameErrorCode
}

export interface FlagSetEvent {
  type: "flag.set"
  key: string
}

export interface FlagUnsetEvent {
  type: "flag.unset"
  key: string
}

export type DomainEvent =
  | TimeAdvancedEvent
  | LifeEventTriggeredEvent
  | LifeEventOutcomeResolvedEvent
  | CultivationGainedEvent
  | ResourceChangedEvent
  | TechniqueLearnedEvent
  | CultivationBreakthroughAttemptedEvent
  | CultivationPhaseAdvancedEvent
  | CultivationStageAdvancedEvent
  | CultivationBreakthroughFailedEvent
  | CharacterDiedEvent
  | CommandRejectedEvent
  | FlagSetEvent
  | FlagUnsetEvent
