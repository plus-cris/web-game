import { defineQuery } from "../contracts/index.ts"

/** 只读查询：当前年份（游戏时间）。 */
export interface CurrentYearResult {
  readonly year: number
}

export const currentYearQuery = defineQuery<"clock.current_year", void, CurrentYearResult>(
  "clock.current_year",
)
