import { defineEvent } from "../../core/index.ts"

/** triggered 在历史已落地后发布；Outcome 是事实日志，不持久化。 */
export const lifeEventTriggered = defineEvent<"life_event.triggered", { readonly eventId: string }>("life_event.triggered")
export const lifeEventOutcomeResolved = defineEvent<"life_event.outcome_resolved", {
  readonly eventId: string
  readonly outcomeId: string
}>("life_event.outcome_resolved")

export type LifeEventFact =
  | { readonly type: "life_event.triggered"; readonly eventId: string }
  | { readonly type: "life_event.outcome_resolved"; readonly eventId: string; readonly outcomeId: string }
