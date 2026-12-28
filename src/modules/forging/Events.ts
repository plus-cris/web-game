import { defineEvent } from "../../core/index.ts"
import type { ItemRealmTier } from "../inventory/index.ts"
import type {
  ForgedEquipmentImprint,
  ForgedRarity,
  ForgingCraftAction,
  ForgingCurrencyId,
} from "./StateSchema.ts"

export type ForgingEquipmentEventAction = ForgingCraftAction | "锁词" | "解锁"

export interface CurrencyChangedPayload {
  readonly currencyId: ForgingCurrencyId
  readonly delta: number
  readonly total: number
}
export const currencyChanged = defineEvent<"forging.currency_changed", CurrencyChangedPayload>(
  "forging.currency_changed",
)

export interface EquipmentForgedPayload {
  readonly baseItemId: string
  readonly action: ForgingEquipmentEventAction
  readonly rarity: ForgedRarity
  readonly temperLevel: number
  readonly imprint: ForgedEquipmentImprint
}
export const equipmentForged = defineEvent<"forging.equipment_forged", EquipmentForgedPayload>(
  "forging.equipment_forged",
)

export interface EquipmentSalvagedPayload {
  readonly baseItemId: string
  readonly count: number
  readonly realmTier: ItemRealmTier
  readonly gained: Readonly<Partial<Record<ForgingCurrencyId, number>>>
}
export const equipmentSalvaged = defineEvent<"forging.equipment_salvaged", EquipmentSalvagedPayload>(
  "forging.equipment_salvaged",
)

export type ForgingEvent =
  | ({ readonly type: "forging.currency_changed" } & CurrencyChangedPayload)
  | ({ readonly type: "forging.equipment_forged" } & EquipmentForgedPayload)
  | ({ readonly type: "forging.equipment_salvaged" } & EquipmentSalvagedPayload)
