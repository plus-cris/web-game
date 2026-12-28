/** 剧情标记的唯一持久状态；false 保留已清除的事实。 */
export type FlagsState = Readonly<Record<string, boolean>>

export function isolateFlags(state: FlagsState): FlagsState {
  if (state === null || typeof state !== "object" || Array.isArray(state)
    || Object.entries(state).some(([key, value]) => key.length === 0 || typeof value !== "boolean")) {
    throw new RangeError("剧情标记存档非法")
  }
  return Object.freeze({ ...state })
}
