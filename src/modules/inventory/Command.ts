import { defineCommand } from "../../core/index.ts"
import type { EquipmentSlot } from "./StateSchema.ts"

export const inventoryInitialize = defineCommand<"inventory.initialize", void, void>(
  "inventory.initialize",
)

export interface InventoryAddItemPayload {
  readonly itemId: string
  readonly amount: number
}
export interface InventoryAddItemResult {
  readonly itemId: string
  readonly amount: number
  readonly total: number
}
export const inventoryAddItem = defineCommand<
  "inventory.add_item",
  InventoryAddItemPayload,
  InventoryAddItemResult
>("inventory.add_item")

export interface InventoryEquipPayload {
  readonly itemId: string
}
export const inventoryEquip = defineCommand<"inventory.equip", InventoryEquipPayload, void>(
  "inventory.equip",
)

export interface InventoryUnequipPayload {
  readonly slot: EquipmentSlot
}
export const inventoryUnequip = defineCommand<"inventory.unequip", InventoryUnequipPayload, void>(
  "inventory.unequip",
)

export interface InventoryUseConsumablePayload {
  readonly itemId: string
}
export interface InventoryUseConsumableResult {
  readonly itemId: string
  readonly remaining: number
}
export const inventoryUseConsumable = defineCommand<
  "inventory.use_consumable",
  InventoryUseConsumablePayload,
  InventoryUseConsumableResult
>("inventory.use_consumable")

export interface InventoryCraftRecipePayload {
  readonly recipeId: string
}
export interface InventoryCraftRecipeResult {
  readonly recipeId: string
  readonly outputItemId: string
  readonly outputCount: number
  readonly total: number
}
export const inventoryCraftRecipe = defineCommand<
  "inventory.craft_recipe",
  InventoryCraftRecipePayload,
  InventoryCraftRecipeResult
>("inventory.craft_recipe")

export interface InventoryConsumeItemPayload {
  readonly itemId: string
  readonly amount: number
  readonly allowEquipped?: boolean
}
export interface InventoryConsumeItemResult {
  readonly itemId: string
  readonly amount: number
  readonly remaining: number
}
export const inventoryConsumeItem = defineCommand<
  "inventory.consume_item",
  InventoryConsumeItemPayload,
  InventoryConsumeItemResult
>("inventory.consume_item")
