import { useSyncExternalStore } from "react"
import type { GameSession, SessionView } from "./GameSession.ts"

/**
 * 订阅会话视图。getSnapshot 返回适配层缓存引用（同一引用 ⇒ 不触发重渲染），
 * 天然满足 useSyncExternalStore 对引用稳定性的要求；StrictMode 的
 * 重复挂载只会增删订阅，不会重复创建 Runtime 或重复消费事件。
 */
export function useSessionView(session: GameSession): SessionView {
  return useSyncExternalStore(session.subscribe, () => session.getView())
}
