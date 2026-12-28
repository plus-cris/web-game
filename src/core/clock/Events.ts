import { defineEvent } from "../contracts/index.ts"

/**
 * Tick 生命周期协议事件（基础设施消息，不进入公开游戏事件流，
 * 由 Runtime 的 isPublicGameEvent 过滤；可经 subscribeRaw 订阅）。
 */
export interface TickStartedPayload {
  readonly tickIndex: number
}

export interface TickCompletedPayload {
  readonly tickIndex: number
}

export interface TickInterruptedPayload {
  readonly tickIndex: number
  /** 已实际执行的 Tick 数（含被中断的这一 Tick） */
  readonly executedTicks: number
  readonly remainingTicks: number
}

export const tickStarted = defineEvent<"core.tick_started", TickStartedPayload>(
  "core.tick_started",
)
export const tickCompleted = defineEvent<"core.tick_completed", TickCompletedPayload>(
  "core.tick_completed",
)
export const tickInterrupted = defineEvent<"core.tick_interrupted", TickInterruptedPayload>(
  "core.tick_interrupted",
)

/**
 * 公开游戏事件：时间已跨入下一年（16 Tick = 4 个季）。
 *
 * 与旧架构的 time.advanced DomainEvent 逐字段一致（from / to），
 * 是 Character（age）等 Module 的驱动信号。
 * 发布前 Clock 已落地自身 ticks——事件是「已发生的事实」。
 */
export interface TimeAdvancedPayload {
  readonly from: number
  readonly to: number
}

export const timeAdvanced = defineEvent<"time.advanced", TimeAdvancedPayload>(
  "time.advanced",
)

/** 已跨季；from/to 为开局以来已度过的完整季数，不是年内季节。 */
export interface SeasonAdvancedPayload {
  readonly from: number
  readonly to: number
}
export const seasonAdvanced = defineEvent<"time.season_advanced", SeasonAdvancedPayload>("time.season_advanced")
