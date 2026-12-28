import type { CalendarTime } from "./Calendar.ts"
import { defineQuery } from "../contracts/index.ts"

/** 只读查询：当前年份（游戏时间）。 */
export interface CurrentYearResult {
  readonly year: number
}

export const currentYearQuery = defineQuery<"clock.current_year", void, CurrentYearResult>(
  "clock.current_year",
)

/** 当前历法与累计 Tick；年季是只读派生值。 */
export const currentTimeQuery = defineQuery<"clock.current_time", void, CalendarTime>("clock.current_time")
