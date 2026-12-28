export { InventoryModule } from "./Module.ts"
export type { InventoryModuleOptions } from "./Module.ts"
export {
  EQUIPMENT_SLOTS,
  EQUIPMENT_SLOT_LABELS,
  ITEM_GRADES,
  ITEM_REALM_TIERS,
  EQUIPMENT_ORIGIN_TAGS,
  EQUIPMENT_BASE_ARCHETYPES,
  createEmptyInventoryState,
  isolateInventoryState,
} from "./StateSchema.ts"
export type {
  EquipmentSlot,
  ItemGrade,
  ItemRealmTier,
  EquipmentOriginTag,
  EquipmentBaseArchetype,
  ItemCategory,
  ConsumableEffect,
  EquipmentItemDefinition,
  ConsumableItemDefinition,
  MaterialItemDefinition,
  InventoryItemDefinition,
  RecipeIngredient,
  AlchemyRecipeDefinition,
  InventoryTableConfig,
  InventoryState,
} from "./StateSchema.ts"
export {
  inventoryInitialize,
  inventoryAddItem,
  inventoryEquip,
  inventoryUnequip,
  inventoryUseConsumable,
  inventoryCraftRecipe,
  inventoryConsumeItem,
} from "./Command.ts"
export type {
  InventoryAddItemPayload,
  InventoryAddItemResult,
  InventoryEquipPayload,
  InventoryUnequipPayload,
  InventoryUseConsumablePayload,
  InventoryUseConsumableResult,
  InventoryCraftRecipePayload,
  InventoryCraftRecipeResult,
  InventoryConsumeItemPayload,
  InventoryConsumeItemResult,
} from "./Command.ts"
export {
  itemAcquired,
  equipmentChanged,
  consumableUsed,
  recipeCrafted,
  itemConsumed,
} from "./Events.ts"
export type {
  ItemAcquiredPayload,
  EquipmentChangedPayload,
  ConsumableUsedPayload,
  RecipeCraftedPayload,
  ItemConsumedPayload,
  InventoryEvent,
} from "./Events.ts"
export {
  inventoryStateQuery,
  inventoryLoadoutQuery,
  queryInventoryTable,
  queryInventoryItem,
  queryInventoryLoadout,
} from "./Query.ts"
export type { InventoryLoadoutResult } from "./Query.ts"
export { validateInventoryTable } from "./validateInventoryTable.ts"
