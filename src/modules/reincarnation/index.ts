/**
 * modules/reincarnation 唯一公开出口：只导出 Public API 与注册入口，
 * 不导出内部实现细节。
 */
export { ReincarnationModule } from "./Module.ts"
export type { ReincarnationState } from "./StateSchema.ts"
export { reincarnationReincarnate } from "./Command.ts"
export type { ReincarnationEvent } from "./Events.ts"
export type { ReincarnationQuery } from "./Query.ts"
