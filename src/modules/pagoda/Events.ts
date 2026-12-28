import { defineEvent } from "../../core/index.ts"
import type { PagodaChallengeSummary, PagodaSweepSummary } from "./StateSchema.ts"

export interface PagodaChallengeStartedPayload {
  readonly floor: number
  readonly guardianId: string
  readonly guardianName: string
  readonly stageLabel: string
  readonly isFirstClear: boolean
}

export const pagodaChallengeStarted = defineEvent<
  "pagoda.challenge_started",
  PagodaChallengeStartedPayload
>("pagoda.challenge_started")

export interface PagodaFloorClearedPayload {
  readonly result: PagodaChallengeSummary
}

export const pagodaFloorCleared = defineEvent<
  "pagoda.floor_cleared",
  PagodaFloorClearedPayload
>("pagoda.floor_cleared")

export interface PagodaChallengeFailedPayload {
  readonly result: PagodaChallengeSummary
}

export const pagodaChallengeFailed = defineEvent<
  "pagoda.challenge_failed",
  PagodaChallengeFailedPayload
>("pagoda.challenge_failed")

export const pagodaSwept = defineEvent<
  "pagoda.swept",
  PagodaSweepSummary
>("pagoda.swept")

export type PagodaEvent =
  | ({ readonly type: "pagoda.challenge_started" } & PagodaChallengeStartedPayload)
  | ({ readonly type: "pagoda.floor_cleared" } & PagodaFloorClearedPayload)
  | ({ readonly type: "pagoda.challenge_failed" } & PagodaChallengeFailedPayload)
  | ({ readonly type: "pagoda.swept" } & PagodaSweepSummary)
