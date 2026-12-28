import { defineCommand } from "../../core/index.ts"
import type { ItemRealmTier } from "../inventory/index.ts"
import type {
  ForgedEquipmentImprint,
  ForgingCraftAction,
  ForgingCurrencyId,
} from "./StateSchema.ts"

export const forgingInitialize = defineCommand<"forging.initialize", void, void>(
  "forging.initialize",
)

export interface ForgingAddCurrencyPayload {
  readonly currencyId: ForgingCurrencyId
  readonly amount: number
}
export interface ForgingAddCurrencyResult {
  readonly currencyId: ForgingCurrencyId
  readonly amount: number
  readonly total: number
}
export const forgingAddCurrency = defineCommand<
  "forging.add_currency",
  ForgingAddCurrencyPayload,
  ForgingAddCurrencyResult
>("forging.add_currency")

export interface ForgingCraftPayload {
  readonly baseItemId: string
  readonly action: ForgingCraftAction
}
export interface ForgingCraftResult {
  readonly baseItemId: string
  readonly action: ForgingCraftAction
  readonly imprint: ForgedEquipmentImprint
  readonly spent: Readonly<Partial<Record<ForgingCurrencyId, number>>>
}
export const forgingCraft = defineCommand<
  "forging.craft",
  ForgingCraftPayload,
  ForgingCraftResult
>("forging.craft")

export interface ForgingToggleLockPayload {
  readonly baseItemId: string
  readonly affixUid: string | null
}
export interface ForgingToggleLockResult {
  readonly baseItemId: string
  readonly lockedAffixUid: string | null
  readonly spent: Readonly<Partial<Record<ForgingCurrencyId, number>>>
}
export const forgingToggleLock = defineCommand<
  "forging.toggle_lock",
  ForgingToggleLockPayload,
  ForgingToggleLockResult
>("forging.toggle_lock")

export interface ForgingSalvageDuplicatePayload {
  readonly baseItemId: string
  readonly count: number
}
export interface ForgingSalvageDuplicateResult {
  readonly baseItemId: string
  readonly count: number
  readonly realmTier: ItemRealmTier
  readonly gained: Readonly<Partial<Record<ForgingCurrencyId, number>>>
}
export const forgingSalvageDuplicate = defineCommand<
  "forging.salvage_duplicate",
  ForgingSalvageDuplicatePayload,
  ForgingSalvageDuplicateResult
>("forging.salvage_duplicate")
