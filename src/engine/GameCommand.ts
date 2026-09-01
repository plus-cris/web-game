/**
 * v0.1 唯一的 Command：推进时间。
 * amount 必须为正整数；一次 dispatch 会循环执行 amount 个单年周期。
 */
export interface AdvanceTimeCommand {
  type: "time.advance"
  amount: number
}

export type GameCommand = AdvanceTimeCommand
