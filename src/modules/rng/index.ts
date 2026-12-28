/**
 * modules/rng 唯一公开出口：Public API 与注册入口。
 * SeededRandom 供独立模拟场景和纯规则测试注入；在局模块使用 BusRandomSource。
 */
export { RngModule, BusRandomSource } from "./Module.ts"
export { createRngState } from "./StateSchema.ts"
export type { RngState } from "./StateSchema.ts"
export { rngChance, rngInt, rngNext, rngSeed } from "./Command.ts"
export type { RngChancePayload, RngIntPayload, RngSeedPayload } from "./Command.ts"
export { rngStateQuery } from "./Query.ts"
export type { RngEvent } from "./Events.ts"

export type { RandomSource } from "./RandomSource.ts"
export { weightedPick } from "./weightedPick.ts"

export { SeededRandom } from "./SeededRandom.ts"
