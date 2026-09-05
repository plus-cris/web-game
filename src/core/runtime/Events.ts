import type { Unsubscribe } from "../contracts/index.ts"

export type GameEventListener<TGameEvent> = (event: TGameEvent) => void
export type SnapshotListener<TSnapshot> = (snapshot: TSnapshot) => void
export type RawEventListener = (type: string, payload: unknown) => void

/** Runtime 的 UI 通知不发布回业务总线；全部在命令与嵌套事件落地后交付。 */
export interface RuntimeSubscriptions<TSnapshot, TGameEvent> {
  subscribe(listener: GameEventListener<TGameEvent>): Unsubscribe
  subscribeRaw(listener: RawEventListener): Unsubscribe
  /** 每次成功 dispatch 通知一次，包括拒绝命令与不产生事件的命令。 */
  subscribeSnapshot(listener: SnapshotListener<TSnapshot>): Unsubscribe
}
