import { defineEvent } from "../../core/index.ts"
import type { BattleElement } from "../battle/index.ts"
import type {
  NatalTreasureForm,
  SanctuaryFacilityId,
  SanctuarySeasonalCurrencyYield,
  SanctuarySeasonalItemYield,
  SpiritBeastStageLabel,
} from "./StateSchema.ts"

export interface SanctuaryFacilityUpgradedPayload {
  readonly facilityId: SanctuaryFacilityId
  readonly previousLevel: number
  readonly level: number
}
export const sanctuaryFacilityUpgraded = defineEvent<
  "sanctuary.facility_upgraded",
  SanctuaryFacilityUpgradedPayload
>("sanctuary.facility_upgraded")

export interface SanctuaryBeastUnlockedPayload {
  readonly beastId: string
  readonly free: boolean
}
export const sanctuaryBeastUnlocked = defineEvent<
  "sanctuary.beast_unlocked",
  SanctuaryBeastUnlockedPayload
>("sanctuary.beast_unlocked")

export interface SanctuaryBeastEvolvedPayload {
  readonly beastId: string
  readonly level: number
  readonly previousStageIndex: number
  readonly stageIndex: number
  readonly stageLabel: SpiritBeastStageLabel
}
export const sanctuaryBeastEvolved = defineEvent<
  "sanctuary.beast_evolved",
  SanctuaryBeastEvolvedPayload
>("sanctuary.beast_evolved")

export interface SanctuaryBeastDeployedPayload {
  readonly previousBeastId: string | null
  readonly beastId: string | null
}
export const sanctuaryBeastDeployed = defineEvent<
  "sanctuary.beast_deployed",
  SanctuaryBeastDeployedPayload
>("sanctuary.beast_deployed")

export interface SanctuaryNatalCondensedPayload {
  readonly form: NatalTreasureForm
  readonly element: BattleElement
  readonly name: string
  readonly rank: number
}
export const sanctuaryNatalCondensed = defineEvent<
  "sanctuary.natal_condensed",
  SanctuaryNatalCondensedPayload
>("sanctuary.natal_condensed")

export interface SanctuaryNatalTemperedPayload {
  readonly form: NatalTreasureForm
  readonly element: BattleElement
  readonly name: string
  readonly previousRank: number
  readonly rank: number
  readonly unlockedUltimate: boolean
}
export const sanctuaryNatalTempered = defineEvent<
  "sanctuary.natal_tempered",
  SanctuaryNatalTemperedPayload
>("sanctuary.natal_tempered")

export interface SanctuaryPeriodicYieldPayload {
  readonly season: number
  readonly exp: number
  readonly items: readonly SanctuarySeasonalItemYield[]
  readonly currencies: readonly SanctuarySeasonalCurrencyYield[]
}
export const sanctuaryPeriodicYield = defineEvent<
  "sanctuary.periodic_yield",
  SanctuaryPeriodicYieldPayload
>("sanctuary.periodic_yield")

export type SanctuaryEvent =
  | ({ readonly type: "sanctuary.facility_upgraded" } & SanctuaryFacilityUpgradedPayload)
  | ({ readonly type: "sanctuary.beast_unlocked" } & SanctuaryBeastUnlockedPayload)
  | ({ readonly type: "sanctuary.beast_evolved" } & SanctuaryBeastEvolvedPayload)
  | ({ readonly type: "sanctuary.beast_deployed" } & SanctuaryBeastDeployedPayload)
  | ({ readonly type: "sanctuary.natal_condensed" } & SanctuaryNatalCondensedPayload)
  | ({ readonly type: "sanctuary.natal_tempered" } & SanctuaryNatalTemperedPayload)
  | ({ readonly type: "sanctuary.periodic_yield" } & SanctuaryPeriodicYieldPayload)
