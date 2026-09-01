/**
 * v0.1 Command：推进时间。
 * amount 必须为正整数；一次 dispatch 会循环执行 amount 个单年周期。
 */
export interface AdvanceTimeCommand {
  type: "time.advance"
  amount: number
}

/**
 * v0.4 Command：玩家手动突破。
 *
 * 突破只能由本命令触发——达到 exp 阈值不会自动突破；每次命令最多推进
 * 一个 phase 或一个 stage（禁止连跳）。无参数，全部上下文来自 GameState
 * 与注入的修炼配置。
 */
export interface BreakthroughCommand {
  type: "cultivation.breakthrough"
}

export type GameCommand = AdvanceTimeCommand | BreakthroughCommand
