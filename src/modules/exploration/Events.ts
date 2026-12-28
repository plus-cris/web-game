import { defineEvent } from "../../core/index.ts"
import type { ExplorationResultSummary } from "./StateSchema.ts"

export interface ExplorationStartedPayload {
  readonly monsterId: string
  readonly monsterName: string
  readonly realmLabel: string
}
export const explorationStarted = defineEvent<"exploration.started", ExplorationStartedPayload>(
  "exploration.started",
)

export interface ExplorationCompletedPayload {
  readonly result: ExplorationResultSummary
}
export const explorationCompleted = defineEvent<
  "exploration.completed",
  ExplorationCompletedPayload
>("exploration.completed")

export type ExplorationEvent =
  | ({ readonly type: "exploration.started" } & ExplorationStartedPayload)
  | ({ readonly type: "exploration.completed" } & ExplorationCompletedPayload)
