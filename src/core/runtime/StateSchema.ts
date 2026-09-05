/** Runtime 无持久游戏状态。以下仅为进程内生命周期，不进入存档。 */
export type RuntimeState = null
export type RuntimeStatus = "ready" | "dispatching" | "notifying" | "disposed"
