/**
 * modules/life 唯一公开出口：只导出 Public API 与注册入口，
 * 不导出内部实现细节。
 */
export { LifeModule } from "./Module.ts"
export type { LifeModuleOptions } from "./Module.ts"
export { createLifeState } from "./StateSchema.ts"
export type { DeathCause, DeathRecord, LifeState } from "./StateSchema.ts"
export {
  lifeDie,
  lifeInitialize,
  lifeSettleInitialLifespan,
} from "./Command.ts"
export type {
  LifeDiePayload,
  LifeInitializePayload,
  LifeSettleInitialLifespanPayload,
} from "./Command.ts"
export { characterDied } from "./Events.ts"
export type { CharacterDiedPayload } from "./Events.ts"
export { lifeEndgameBlockerQuery, lifeStateQuery } from "./Query.ts"
export type { LifeEndgameBlocker } from "./Query.ts"

export type { LifeConfig } from "../../systems/life/life.types.ts"
export type { InitialLifespanResult } from "../../systems/life/calculateInitialLifespan.ts"
