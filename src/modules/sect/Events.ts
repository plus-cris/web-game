import { defineEvent } from "../../core/index.ts"
import type { BattleOutcome } from "../battle/index.ts"
import type { SectRank, SectTreasuryCategory } from "./StateSchema.ts"

export interface SectJoinedPayload {
  readonly sectId: string
  readonly sectName: string
  readonly rankIndex: number
  readonly rankName: SectRank
  readonly joinedSeason: number
}
export const sectJoined = defineEvent<"sect.joined", SectJoinedPayload>("sect.joined")

export interface SectLeftPayload {
  readonly previousSectId: string
  readonly previousRankIndex: number
}
export const sectLeft = defineEvent<"sect.left", SectLeftPayload>("sect.left")

export interface SectPromotedPayload {
  readonly sectId: string
  readonly fromRankIndex: number
  readonly toRankIndex: number
  readonly rankName: SectRank
}
export const sectPromoted = defineEvent<"sect.promoted", SectPromotedPayload>("sect.promoted")

export interface SectContributionChangedPayload {
  readonly sectId: string
  readonly delta: number
  readonly after: number
  readonly reason: string
}
export const sectContributionChanged = defineEvent<
  "sect.contribution_changed",
  SectContributionChangedPayload
>("sect.contribution_changed")

export interface SectMissionCompletedPayload {
  readonly sectId: string
  readonly missionId: string
  readonly outcome: BattleOutcome
  readonly contributionGained: number
  readonly stonesGained: number
  readonly expGained: number
}
export const sectMissionCompleted = defineEvent<
  "sect.mission_completed",
  SectMissionCompletedPayload
>("sect.mission_completed")

export interface SectTreasuryPurchasedPayload {
  readonly sectId: string
  readonly listingId: string
  readonly category: SectTreasuryCategory | "scripture"
  readonly targetId: string
  readonly amount: number
  readonly costContribution: number
}
export const sectTreasuryPurchased = defineEvent<
  "sect.treasury_purchased",
  SectTreasuryPurchasedPayload
>("sect.treasury_purchased")

export type SectEvent =
  | ({ readonly type: "sect.joined" } & SectJoinedPayload)
  | ({ readonly type: "sect.left" } & SectLeftPayload)
  | ({ readonly type: "sect.promoted" } & SectPromotedPayload)
  | ({ readonly type: "sect.contribution_changed" } & SectContributionChangedPayload)
  | ({ readonly type: "sect.mission_completed" } & SectMissionCompletedPayload)
  | ({ readonly type: "sect.treasury_purchased" } & SectTreasuryPurchasedPayload)
