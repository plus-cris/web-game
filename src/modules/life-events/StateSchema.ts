/** 事件历史的唯一 Owner：LifeEvents。存档字段保持不变。 */
export interface EventOccurrence {
  readonly count: number
  readonly lastTriggeredAt: number
}

export interface EventHistoryState {
  readonly occurrences: Readonly<Record<string, EventOccurrence>>
}

/** 新模块与旧 reducer 共用的历史落地规则，不修改输入。 */
export function recordLifeEvent(state: EventHistoryState, eventId: string, year: number): EventHistoryState {
  const previous = Object.hasOwn(state.occurrences, eventId) ? state.occurrences[eventId] : undefined
  return Object.freeze({
    occurrences: Object.freeze({
      ...state.occurrences,
      [eventId]: Object.freeze({ count: (previous?.count ?? 0) + 1, lastTriggeredAt: year }),
    }),
  })
}

export function isolateHistory(state: EventHistoryState): EventHistoryState {
  const entries = Object.entries(state.occurrences).map(([id, occurrence]) => {
    if (!Number.isSafeInteger(occurrence.count) || occurrence.count < 0 ||
        !Number.isSafeInteger(occurrence.lastTriggeredAt) || occurrence.lastTriggeredAt < 0) {
      throw new RangeError(`事件历史非法：${id}`)
    }
    return [id, Object.freeze({ ...occurrence })] as const
  })
  return Object.freeze({ occurrences: Object.freeze(Object.fromEntries(entries)) })
}
