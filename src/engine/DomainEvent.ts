import type { GameCommand } from "./GameCommand.ts"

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

export interface CultivationGainedEvent {
  type: "cultivation.gained"
  characterId: string
  amount: number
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

export interface CommandRejectedEvent {
  type: "command.rejected"
  command: GameCommand
  reason: string
  /** 稳定错误码（可选：time.advance 等历史拒绝路径暂未编码） */
  code?: BreakthroughErrorCode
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
  | CultivationGainedEvent
  | CultivationBreakthroughAttemptedEvent
  | CultivationPhaseAdvancedEvent
  | CultivationStageAdvancedEvent
  | CultivationBreakthroughFailedEvent
  | CommandRejectedEvent
  | FlagSetEvent
  | FlagUnsetEvent
