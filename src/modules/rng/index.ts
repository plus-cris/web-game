/**
 * modules/rng 唯一公开出口：Public API 与注册入口。
 * 不导出 SeededRandom 内部实现（切片 5 完成物理搬家后收口）。
 */
export { RngModule, BusRandomSource } from "./Module.ts"
export { createRngState } from "./StateSchema.ts"
export type { RngState } from "./StateSchema.ts"
export { rngChance, rngInt, rngNext, rngSeed } from "./Command.ts"
export type { RngChancePayload, RngIntPayload, RngSeedPayload } from "./Command.ts"
export { rngStateQuery } from "./Query.ts"
export type { RngEvent } from "./Events.ts"

export type { RandomSource } from "../../engine/rng/RandomSource.ts"
export { weightedPick } from "../../engine/rng/weightedPick.ts"
