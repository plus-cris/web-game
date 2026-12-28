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

export { ATTRIBUTE_KEYS } from "./Profile.ts"
export type { Element, HeavenlyStem, EarthlyBranch, Pillar, Bazi, Affinity, InnateTalent, CharacterAttributes, CharacterAttributeKey, CharacterInnateProfile } from "./Profile.ts"
export type { AttributeContribution, CharacterAttributeModifier, CharacterStatsConfig, EffectiveCharacterAttributes } from "./StatsSchema.ts"
export { queryCharacterAttributes } from "./aggregateCharacterAttributes.ts"
export { validateCharacterStatsConfig } from "./validateCharacterStatsConfig.ts"
export { characterAttributesQuery } from "./Query.ts"
export type { CharacterAttributesInput, CharacterCultivationContext } from "./Query.ts"
export type { CharacterModuleOptions } from "./Module.ts"

export { characterDie, characterExtendLifespan } from "./Command.ts"
export type { CharacterDiePayload, CharacterExtendLifespanPayload, CharacterExtendLifespanResult } from "./Command.ts"
export { characterDied } from "./Events.ts"
export type { CharacterDiedPayload } from "./Events.ts"
export { characterLifeQuery, characterEndgameBlockerQuery, queryCharacterEndgameBlocker, queryRealmLifespanBonus } from "./Query.ts"
export type { CharacterEndgameBlocker } from "./Query.ts"
export { createLifeState, applyCharacterDeath, DEATH_CAUSES } from "./StateSchema.ts"
export type { LifeState, DeathCause, DeathRecord } from "./StateSchema.ts"
