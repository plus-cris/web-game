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
 * 公开游戏事件：时间已推进一个 Tick（1 年）。
 *
 * 与旧架构的 time.advanced DomainEvent 逐字段一致（from / to），
 * 是 Character（age）与 LifeEvents（tick 结算）等 Module 的驱动信号。
 * 发布前 Clock 已落地自身 year——事件是「已发生的事实」。
 */
export interface TimeAdvancedPayload {
  readonly from: number
  readonly to: number
}

export const timeAdvanced = defineEvent<"time.advanced", TimeAdvancedPayload>(
  "time.advanced",
)
