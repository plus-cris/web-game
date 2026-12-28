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
  seasonAdvanced,
  tickStarted,
  tickCompleted,
  tickInterrupted,
} from "./Events.ts"
export type {
  TimeAdvancedPayload,
  SeasonAdvancedPayload,
  TickStartedPayload,
  TickCompletedPayload,
  TickInterruptedPayload,
} from "./Events.ts"
export { currentYearQuery, currentTimeQuery } from "./Query.ts"
export type { CurrentYearResult } from "./Query.ts"

export { TICKS_PER_SEASON, SEASONS_PER_YEAR, TICKS_PER_YEAR, SEASON_NAMES, formatSeason, calendarFromTicks, elapsedSeasons } from "./Calendar.ts"
export type { CalendarTime, SeasonName } from "./Calendar.ts"
