import { defineQuery } from "../../core/index.ts"
import { REALM_LIFESPAN_BONUSES } from "../../data/module/character/index.ts"
import type { CharacterInnateProfile } from "./Profile.ts"
import type { CharacterState, LifeState } from "./StateSchema.ts"

/**
 * Character Module 只读查询。
 *
 * - snapshot：公开快照（null = 尚未开局）——Rebirth 以此做
 *   开局前置检查，保证失败路径零 RNG 消耗；
 * - age：当前年龄（派生场景一律读查询，不得缓存副本）；
 * - innate：先天命格（八字 / 属性 / 亲和 / 主灵根，终身不变）——
 *   事件条件（attribute.at_least 等）与模拟统计从这里读取。
 *
 * Query 不修改 State、不消费 RNG、不产生 Event。
 */
export const characterSnapshotQuery = defineQuery<
  "character.snapshot",
  void,
  CharacterState | null
>("character.snapshot")

export const characterAgeQuery = defineQuery<"character.age", void, CharacterAgeResult>(
  "character.age",
)

export interface CharacterAgeResult {
  readonly age: number
}

export const characterInnateQuery = defineQuery<
  "character.innate",
  void,
  CharacterInnateProfile
>("character.innate")

/** 境界由调用方经所属 Owner 的公开查询提供；Character 不持久化它。 */
export interface CharacterCultivationContext {
  readonly stage: string
  readonly phase: string | null
}

/** 旧引擎与离线调用的纯查询输入，不依赖根 GameState。 */
export interface CharacterAttributesInput {
  readonly attributes: Readonly<import("./Profile.ts").CharacterAttributes>
  readonly cultivation: CharacterCultivationContext
}

/** 从 Owner 先天属性派生；未初始化抛 RangeError，不缓存、不消耗 RNG。 */
export const characterAttributesQuery = defineQuery<
  "character.attributes",
  CharacterCultivationContext,
  import("./StatsSchema.ts").EffectiveCharacterAttributes
>("character.attributes")

export const characterLifeQuery = defineQuery<"character.life", void, LifeState>("character.life")
export interface CharacterEndgameBlocker {
  readonly code: "GAME_ALREADY_ENDED"
  readonly reason: string
}
export const characterEndgameBlockerQuery = defineQuery<
  "character.endgame_blocker", void, CharacterEndgameBlocker | null
>("character.endgame_blocker")

/** 终局文案与判定的唯一规则，供旧引擎兼容适配复用。 */
export function queryCharacterEndgameBlocker(life: LifeState): CharacterEndgameBlocker | null {
  return life.status !== "dead" ? null : {
    code: "GAME_ALREADY_ENDED",
    reason: `角色已于第 ${life.death?.atYear ?? "?"} 年死亡（${life.death?.cause ?? "unknown"}），本局已结束`,
  }
}

/** 查询跨大境界突破时的寿元上限增量（年）。 */
export function queryRealmLifespanBonus(stage: string): number {
  return REALM_LIFESPAN_BONUSES[stage] ?? 0
}
