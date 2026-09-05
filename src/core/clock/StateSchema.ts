/**
 * Clock Module 的持久 State Slice（唯一 Owner：core/clock）。
 *
 * v0.1 约定：1 tick = 1 年。year 单调递增，只能由 Clock Module
 * 在处理 core.advance_ticks 命令时推进。
 */
export interface ClockState {
  readonly year: number
}

/** 初始 Clock 状态：从第 0 年开局 */
export function createClockState(): ClockState {
  return Object.freeze({ year: 0 })
}
