import { defineCommand } from "../../core/index.ts"
import type { CharacterInnateProfile } from "./Profile.ts"
import type { DeathCause } from "./StateSchema.ts"

/** Rebirth 提交已生成的命格与寿元，Character 一次性接收新角色。 */
export interface CharacterInitializePayload {
  /** 投胎系统生成的先天命格（reincarnation.reincarnate 的结果） */
  readonly innate: CharacterInnateProfile
  readonly naturalLifespan: number
  readonly initialAge?: number
  /** 可选角色姓名（真随机抽取或玩家手动编辑，不消耗游戏内 RNG）。 */
  readonly name?: string
}

export const characterInitialize = defineCommand<
  "character.initialize",
  CharacterInitializePayload,
  void
>("character.initialize")

/** 调用方提供死亡原因和游戏年份；角色身份、年龄由 Owner 捕获。 */
export interface CharacterDiePayload {
  readonly cause: DeathCause
  readonly atYear: number
}
export const characterDie = defineCommand<"character.die", CharacterDiePayload, void>("character.die")

/** 突破延寿：仅在角色存活且 years 为正安全整数时增加寿元上限，不改变天生寿元。 */
export interface CharacterExtendLifespanPayload {
  readonly years: number
}
export interface CharacterExtendLifespanResult {
  readonly lifespanLimit: number
}
export const characterExtendLifespan = defineCommand<
  "character.extend_lifespan",
  CharacterExtendLifespanPayload,
  CharacterExtendLifespanResult
>("character.extend_lifespan")
