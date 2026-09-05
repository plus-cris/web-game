import { defineCommand } from "../../core/contracts/command.ts"
import type { DeathCause } from "./StateSchema.ts"
import type { InitialLifespanResult } from "../../systems/life/calculateInitialLifespan.ts"

/**
 * Life Module 对外命令。
 *
 * - settle_initial_lifespan：投胎链寿元结算（恰好消耗 1 次 rng.int，
 *   经 RNG Module 公开命令取数）。纯结算、不落地——Genesis 编排随后
 *   以结算结果调用 life.initialize；
 * - initialize：开局一次写入已结算寿元（naturalLifespan === lifespanLimit），
 *   重复初始化属装配期编程错误，显式抛错；
 * - die：死亡事实落地（status/death 整体写入）并发布 character.died
 *   公开事件。事实字段（characterId / age / atYear）由调用方在结算
 *   时刻捕获——与旧 EffectResolver「死亡属于现在」口径一致。
 */
export interface LifeSettleInitialLifespanPayload {
  readonly constitution: number
}

export const lifeSettleInitialLifespan = defineCommand<
  "life.settle_initial_lifespan",
  LifeSettleInitialLifespanPayload,
  InitialLifespanResult
>("life.settle_initial_lifespan")

export interface LifeInitializePayload {
  readonly naturalLifespan: number
}

export const lifeInitialize = defineCommand<"life.initialize", LifeInitializePayload, void>(
  "life.initialize",
)

export interface LifeDiePayload {
  readonly characterId: string
  readonly cause: DeathCause
  readonly age: number
  readonly atYear: number
}

export const lifeDie = defineCommand<"life.die", LifeDiePayload, void>("life.die")
