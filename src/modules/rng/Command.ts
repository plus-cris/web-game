import { defineCommand } from "../../core/contracts/command.ts"

/**
 * RNG 取数命令（有状态转移——因此是 Command 而非 Query）。
 *
 * 全部随机结果必须经本模块 Public API 获取；每个命令同步返回
 * 随机结果并推进内部状态。拒绝的游戏命令与只读 Query 不得调用。
 */
export const rngNext = defineCommand<"rng.next", void, number>("rng.next")

export interface RngIntPayload {
  readonly min: number
  readonly max: number
}

export const rngInt = defineCommand<"rng.int", RngIntPayload, number>("rng.int")

export interface RngChancePayload {
  readonly probability: number
}

export const rngChance = defineCommand<"rng.chance", RngChancePayload, boolean>("rng.chance")

/** 重建随机流：投胎链与存档恢复用（整流重置内部状态） */
export interface RngSeedPayload {
  readonly seed: number
}

export const rngSeed = defineCommand<"rng.seed", RngSeedPayload, void>("rng.seed")
