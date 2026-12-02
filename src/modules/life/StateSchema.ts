/**
 * Life Module 的持久 State Slice（唯一 Owner：modules/life）。
 *
 * - status 决定终局封锁与 Tick 中断；
 * - naturalLifespan：投胎时确定、终身不变；
 * - lifespanLimit：当前死亡年龄上限（未来境界延寿只修改它），
 *   开局时 === naturalLifespan；
 * - death：null 表示尚存活；死亡事实只能经 life.die 整体写入；
 * - 剩余寿元 = lifespanLimit - age，属派生值，不持久化。
 */
export interface LifeState {
  status: "alive" | "dead"
  naturalLifespan: number
  lifespanLimit: number
  death: DeathRecord | null
}

export type DeathCause = "寿尽"

export interface DeathRecord {
  cause: DeathCause
  age: number
  atYear: number
}

/** 开局构建：naturalLifespan 必须为正有限整数（与旧 createInitialState 同口径） */
export function createLifeState(naturalLifespan: number): LifeState {
  if (!Number.isInteger(naturalLifespan) || naturalLifespan <= 0) {
    throw new RangeError(`naturalLifespan 必须为正有限整数，收到 ${naturalLifespan}`)
  }
  return {
    status: "alive",
    naturalLifespan,
    lifespanLimit: naturalLifespan,
    death: null,
  }
}
