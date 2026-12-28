import type { PublicGameEvent } from "./createGameRuntime.ts"

/** Simulator / 日志共享 Runtime 公开事件，未维护另一套事件契约。 */
export type DomainEvent = PublicGameEvent
