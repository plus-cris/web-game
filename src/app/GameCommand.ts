/**
 * Command：推进时间。
 * amount 必须为正整数；一次 dispatch 会循环执行 amount 个 Tick（4 Tick = 1 个月）。
 */
export interface AdvanceTimeCommand {
  type: "time.advance"
  amount: number
}

import type { BreakthroughCommand } from "../modules/cultivation/index.ts"

export type GameCommand = AdvanceTimeCommand | BreakthroughCommand
