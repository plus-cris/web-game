/** Clock 唯一持有累计 Tick；年季通过公开查询派生，不重复持久化。 */
export interface ClockState {
  readonly ticks: number
}

/** 从第 0 年春季开局。 */
export function createClockState(): ClockState {
  return Object.freeze({ ticks: 0 })
}
