/**
 * modules/character 唯一公开出口：只导出 Public API 与注册入口，
 * 不导出内部实现细节。
 */
export { CharacterModule } from "./Module.ts"
export { createCharacterState } from "./StateSchema.ts"
export type { CharacterState } from "./StateSchema.ts"
export { characterInitialize } from "./Command.ts"
export type { CharacterInitializePayload } from "./Command.ts"
export type { CharacterEvent } from "./Events.ts"
export { characterAgeQuery, characterInnateQuery, characterSnapshotQuery } from "./Query.ts"
export type { CharacterAgeResult } from "./Query.ts"
