/** 事件历史的唯一 Owner：LifeEvents。存档字段保持不变。 */
export interface EventOccurrence {
  readonly count: number
  readonly lastTriggeredSeason: number
}

import type { Effect } from "./Effect.ts"
export interface LifeEventContinuation {
  readonly poolIndex: number
  readonly draw: number
  readonly entered: boolean
  readonly excluded: readonly string[]
  readonly effects: readonly Effect[]
  readonly remainingTicks: number
}
export interface EventHistoryState {
  readonly occurrences: Readonly<Record<string, EventOccurrence>>
  readonly pending?: LifeEventContinuation | null
}

/** 新模块与旧 reducer 共用的历史落地规则，不修改输入。 */
export function recordLifeEvent(state: EventHistoryState, eventId: string, season: number): EventHistoryState {
  const previous = Object.hasOwn(state.occurrences, eventId) ? state.occurrences[eventId] : undefined
  return Object.freeze({
    ...state,
    occurrences: Object.freeze({
      ...state.occurrences,
      [eventId]: Object.freeze({ count: (previous?.count ?? 0) + 1, lastTriggeredSeason: season }),
    }),
  })
}

export function isolateHistory(state: EventHistoryState): EventHistoryState {
  const entries = Object.entries(state.occurrences).map(([id, occurrence]) => {
    if (!Number.isSafeInteger(occurrence.count) || occurrence.count < 0 ||
        !Number.isSafeInteger(occurrence.lastTriggeredSeason) || occurrence.lastTriggeredSeason < 0) {
      throw new RangeError(`事件历史非法：${id}`)
    }
    return [id, Object.freeze({ ...occurrence })] as const
  })
  if (state.pending) {
    for (const value of [state.pending.poolIndex, state.pending.draw, state.pending.remainingTicks]) if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("事件续接计数非法")
  }
  const pending = state.pending === undefined ? {} : { pending: state.pending === null ? null : structuredClone(state.pending) }
  const freeze = (value: unknown): void => {
    if (value === null || typeof value !== "object") return
    Object.values(value).forEach(freeze); Object.freeze(value)
  }
  freeze(pending)
  return Object.freeze({ ...pending, occurrences: Object.freeze(Object.fromEntries(entries)) })
}

/** 续接位置只由 LifeEvents 写入；旧桥接调用相同公开 Owner 操作。 */
export function setLifeEventContinuation(state: EventHistoryState, pending: LifeEventContinuation | null): EventHistoryState {
  if (pending === null && state.pending == null) return state
  return isolateHistory({ ...state, pending })
}
