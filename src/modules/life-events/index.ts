/** LifeEvents 唯一公开入口。纯规则端口供迁移适配和测试复用。 */
export { LifeEventsModule } from "./Module.ts"
export type { LifeEventsModuleOptions } from "./Module.ts"
export { lifeEventsResolveTick } from "./Command.ts"
export type { LifeEventsTickResult } from "./Command.ts"
export { lifeEventsStateQuery, queryLifeEventPools } from "./Query.ts"
export type { LifeEventContext, LifeEventExternalContext } from "./Query.ts"
export type { EventHistoryState, EventOccurrence } from "./StateSchema.ts"
export { recordLifeEvent } from "./StateSchema.ts"
export { lifeEventTriggered, lifeEventOutcomeResolved } from "./Events.ts"
export type { LifeEventFact } from "./Events.ts"
export type { Condition } from "./Condition.ts"
export type { Effect } from "./Effect.ts"
export type { LifeEventDefinition, LifeEventOutcome, DirectLifeEventDefinition, OutcomeLifeEventDefinition } from "./LifeEventDefinition.ts"
export type { LifeEventPoolDefinition, EventPoolSelection } from "./LifeEventPoolDefinition.ts"
export { validateLifeEventPools } from "./validateLifeEventPools.ts"
export { isLifeEventEligible, selectOne } from "./LifeEventScheduler.ts"
export { evaluateCondition, evaluateConditions } from "./evaluateCondition.ts"
export { evaluateAttributeCheck } from "./attributeCheck.ts"
export type { AttributeCheckInput, AttributeCheckResult } from "./attributeCheck.ts"
export { executeLifeEvent, executeLifeEventTick } from "./Resolution.ts"
export type { LifeEventResolutionPorts } from "./Resolution.ts"

export { lifeEventsResume, lifeEventsTriggerTerminal } from "./Command.ts"
export type { LifeEventContinuation } from "./StateSchema.ts"
export { continueLifeEventTick } from "./Resolution.ts"
export {
  REALM_NODE_ORDER,
  MAX_REALM_INDEX,
  resolveRealmIndex,
  resolveRealmUpperIndex,
  computeGaussianRealmWeight,
} from "./realmDistribution.ts"
export type { RealmGaussianConfig } from "./realmDistribution.ts"
export {
  PHASE_BREAKTHROUGH_APPRAISAL_CONFIG,
  remainingLifespanSeasons,
  computeLifespanUrgencyWeight,
  isLifespanGuaranteed,
  computePhaseBreakthroughAppraisal,
  selectPhaseBreakthroughOutcome,
} from "./breakthroughAppraisal.ts"
export type { LifespanUrgencyConfig, PhaseBreakthroughAppraisal } from "./breakthroughAppraisal.ts"
