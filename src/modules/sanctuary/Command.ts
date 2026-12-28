import { defineCommand } from "../../core/index.ts"
import type { BattleElement } from "../battle/index.ts"
import type {
  NatalTreasureForm,
  NatalTreasureState,
  SanctuaryFacilityId,
  SanctuarySeasonalCurrencyYield,
  SanctuarySeasonalItemYield,
} from "./StateSchema.ts"

export const sanctuaryInitialize = defineCommand<"sanctuary.initialize", void, void>(
  "sanctuary.initialize",
)

export interface SanctuaryUpgradeFacilityPayload {
  readonly facilityId: SanctuaryFacilityId
}
export interface SanctuaryUpgradeFacilityResult {
  readonly facilityId: SanctuaryFacilityId
  readonly previousLevel: number
  readonly level: number
}
export const sanctuaryUpgradeFacility = defineCommand<
  "sanctuary.upgrade_facility",
  SanctuaryUpgradeFacilityPayload,
  SanctuaryUpgradeFacilityResult
>("sanctuary.upgrade_facility")

export interface SanctuaryUnlockBeastPayload {
  readonly beastId: string
  readonly free?: boolean
}
export interface SanctuaryUnlockBeastResult {
  readonly beastId: string
  readonly free: boolean
}
export const sanctuaryUnlockBeast = defineCommand<
  "sanctuary.unlock_beast",
  SanctuaryUnlockBeastPayload,
  SanctuaryUnlockBeastResult
>("sanctuary.unlock_beast")

export interface SanctuaryFeedBeastPayload {
  readonly beastId: string
}
export interface SanctuaryFeedBeastResult {
  readonly beastId: string
  readonly level: number
  readonly stageIndex: number
  readonly evolved: boolean
}
export const sanctuaryFeedBeast = defineCommand<
  "sanctuary.feed_beast",
  SanctuaryFeedBeastPayload,
  SanctuaryFeedBeastResult
>("sanctuary.feed_beast")

export interface SanctuaryDeployBeastPayload {
  readonly beastId: string | null
}
export interface SanctuaryDeployBeastResult {
  readonly activeBeastId: string | null
}
export const sanctuaryDeployBeast = defineCommand<
  "sanctuary.deploy_beast",
  SanctuaryDeployBeastPayload,
  SanctuaryDeployBeastResult
>("sanctuary.deploy_beast")

export interface SanctuaryCondenseNatalPayload {
  readonly form: NatalTreasureForm
  readonly element: BattleElement
}
export interface SanctuaryCondenseNatalResult {
  readonly natalTreasure: NatalTreasureState
}
export const sanctuaryCondenseNatal = defineCommand<
  "sanctuary.condense_natal",
  SanctuaryCondenseNatalPayload,
  SanctuaryCondenseNatalResult
>("sanctuary.condense_natal")

export interface SanctuaryTemperNatalResult {
  readonly natalTreasure: NatalTreasureState
  readonly unlockedUltimate: boolean
}
export const sanctuaryTemperNatal = defineCommand<
  "sanctuary.temper_natal",
  void,
  SanctuaryTemperNatalResult
>("sanctuary.temper_natal")

export interface SanctuaryAdvanceSeasonResult {
  readonly season: number
  readonly expGained: number
  readonly items: readonly SanctuarySeasonalItemYield[]
  readonly currencies: readonly SanctuarySeasonalCurrencyYield[]
}
/** 推进一季洞府产出（纯确定性，无随机）。 */
export const sanctuaryAdvanceSeason = defineCommand<
  "sanctuary.advance_season",
  void,
  SanctuaryAdvanceSeasonResult
>("sanctuary.advance_season")
