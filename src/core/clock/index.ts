/**
 * core/clock 唯一公开出口：只导出 Public API 与注册入口，
 * 不导出内部实现细节。
 */
export { ClockModule } from "./Module.ts"
export type { ClockModuleOptions, AdvanceBlockReason } from "./Module.ts"
export { createClockState } from "./StateSchema.ts"
export type { ClockState } from "./StateSchema.ts"
export { advanceTicksCommand } from "./Command.ts"
export type { AdvanceTicksPayload, AdvanceTicksResult } from "./Command.ts"
export {
  timeAdvanced,
  tickStarted,
  tickCompleted,
  tickInterrupted,
} from "./Events.ts"
export type {
  TimeAdvancedPayload,
  TickStartedPayload,
  TickCompletedPayload,
  TickInterruptedPayload,
} from "./Events.ts"
export { currentYearQuery } from "./Query.ts"
export type { CurrentYearResult } from "./Query.ts"
