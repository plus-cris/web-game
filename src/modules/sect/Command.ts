import { defineCommand } from "../../core/index.ts"
import type {
  SectMissionExecutionResult,
  SectPendingSettlementResult,
  SectPromotionResult,
  SectScriptureLearnResult,
  SectSeasonStipendResult,
  SectTreasuryPurchaseResult,
} from "./StateSchema.ts"

export const sectInitialize = defineCommand<"sect.initialize", void, void>(
  "sect.initialize",
)

export interface SectJoinPayload {
  readonly sectId: string
}
export const sectJoin = defineCommand<"sect.join", SectJoinPayload, void>("sect.join")

export const sectLeave = defineCommand<"sect.leave", void, void>("sect.leave")

export interface SectAddContributionPayload {
  readonly amount: number
}
export const sectAddContribution = defineCommand<
  "sect.add_contribution",
  SectAddContributionPayload,
  number
>("sect.add_contribution")

export const sectPromote = defineCommand<"sect.promote", void, SectPromotionResult>(
  "sect.promote",
)

export interface SectExecuteMissionPayload {
  readonly missionId: string
}
export const sectExecuteMission = defineCommand<
  "sect.execute_mission",
  SectExecuteMissionPayload,
  SectMissionExecutionResult
>("sect.execute_mission")

export const sectSettlePending = defineCommand<
  "sect.settle_pending",
  void,
  SectPendingSettlementResult | null
>("sect.settle_pending")

export interface SectBuyTreasuryPayload {
  readonly listingId: string
}
export const sectBuyTreasury = defineCommand<
  "sect.buy_treasury",
  SectBuyTreasuryPayload,
  SectTreasuryPurchaseResult
>("sect.buy_treasury")

export interface SectLearnScripturePayload {
  readonly listingId: string
}
export const sectLearnScripture = defineCommand<
  "sect.learn_scripture",
  SectLearnScripturePayload,
  SectScriptureLearnResult
>("sect.learn_scripture")

export const sectAdvanceSeason = defineCommand<
  "sect.advance_season",
  void,
  SectSeasonStipendResult
>("sect.advance_season")
