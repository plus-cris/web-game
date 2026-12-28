import { defineEvent } from "../../core/index.ts"
import type { EquipmentSlot } from "./StateSchema.ts"

export interface ItemAcquiredPayload {
  readonly itemId: string
  readonly amount: number
  readonly total: number
}
export const itemAcquired = defineEvent<"inventory.item_acquired", ItemAcquiredPayload>(
  "inventory.item_acquired",
)

export interface EquipmentChangedPayload {
  readonly slot: EquipmentSlot
  readonly previousItemId: string | null
  readonly itemId: string | null
}
export const equipmentChanged = defineEvent<"inventory.equipment_changed", EquipmentChangedPayload>(
  "inventory.equipment_changed",
)

export interface ConsumableUsedPayload {
  readonly itemId: string
  readonly remaining: number
}
export const consumableUsed = defineEvent<"inventory.consumable_used", ConsumableUsedPayload>(
  "inventory.consumable_used",
)

export interface RecipeCraftedPayload {
  readonly recipeId: string
  readonly outputItemId: string
  readonly outputCount: number
  readonly total: number
}
export const recipeCrafted = defineEvent<"inventory.recipe_crafted", RecipeCraftedPayload>(
  "inventory.recipe_crafted",
)

export interface ItemConsumedPayload {
  readonly itemId: string
  readonly amount: number
  readonly remaining: number
}
export const itemConsumed = defineEvent<"inventory.item_consumed", ItemConsumedPayload>(
  "inventory.item_consumed",
)

export type InventoryEvent =
  | ({ readonly type: "inventory.item_acquired" } & ItemAcquiredPayload)
  | ({ readonly type: "inventory.equipment_changed" } & EquipmentChangedPayload)
  | ({ readonly type: "inventory.consumable_used" } & ConsumableUsedPayload)
  | ({ readonly type: "inventory.recipe_crafted" } & RecipeCraftedPayload)
  | ({ readonly type: "inventory.item_consumed" } & ItemConsumedPayload)
