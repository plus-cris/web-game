import { defineCommand } from "../contracts/index.ts"

/**
 * 推进若干 Tick 的命令（Core 生命周期命令）。
 *
 * - amount 必须为正安全整数，目标 ticks 也须在安全整数范围内；非法时发布 command.rejected
 *   （零状态变更、零事件池、零 RNG 消耗）；
 * - 每个 Tick：core.tick_started → 时钟落地 → 中断检测 → core.tick_completed；
 *   跨年时先发布 time.advanced 更新年龄，再于跨季时发布 time.season_advanced；
 *   两种事件的 from/to 分别为累计年数、累计季数；
 * - 中断谓词返回 true 时当前 Tick 处理完毕后停止剩余 Tick，
 *   发布 core.tick_interrupted；
 * - completed 订阅者触发的中断也会在下一 Tick 前生效；
 * - 消息订阅者内重入推进是协议错误，抛错且不启动嵌套 Tick；
 * - 结果携带实际执行 Tick 数与是否中断。
 */
export interface AdvanceTicksPayload {
  readonly amount: number
}

export interface AdvanceTicksResult {
  readonly executedTicks: number
  readonly interrupted: boolean
}

export const advanceTicksCommand = defineCommand<
  "core.advance_ticks",
  AdvanceTicksPayload,
  AdvanceTicksResult
>("core.advance_ticks")
