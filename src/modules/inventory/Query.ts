import { defineQuery } from "../../core/index.ts"
import type { BattleElement, ShieldSource, StatModifier, WeaponType } from "../battle/index.ts"
import { INVENTORY_TABLE } from "../../data/module/inventory/index.ts"
import { EQUIPMENT_SLOTS } from "./StateSchema.ts"
import type {
  InventoryItemDefinition,
  InventoryState,
  InventoryTableConfig,
} from "./StateSchema.ts"

export const inventoryStateQuery = defineQuery<"inventory.state", void, InventoryState>(
  "inventory.state",
)

export interface InventoryLoadoutResult {
  readonly modifiers: readonly StatModifier[]
  readonly shields: readonly ShieldSource[]
  /** 当前已穿戴武器类型（空手为 null），供武技装配与战斗施展校验。 */
  readonly weaponType: WeaponType | null
  /** 当前已穿戴「异质」武器的五行属性（常规武器或空手为 null）。 */
  readonly weaponElement: BattleElement | null
}

export const inventoryLoadoutQuery = defineQuery<
  "inventory.loadout",
  void,
  InventoryLoadoutResult
>("inventory.loadout")

/** 默认物品与配方配置只读查询，供跨模块校验与界面展示复用。 */
export function queryInventoryTable(): InventoryTableConfig {
  return INVENTORY_TABLE
}

const itemsByIdCache = new WeakMap<
  InventoryTableConfig,
  ReadonlyMap<string, InventoryItemDefinition>
>()

function getItemsById(
  table: InventoryTableConfig,
): ReadonlyMap<string, InventoryItemDefinition> {
  let byId = itemsByIdCache.get(table)
  if (!byId) {
    byId = new Map(table.items.map((item) => [item.id, item]))
    itemsByIdCache.set(table, byId)
  }
  return byId
}

export function queryInventoryItem(
  itemId: string,
  table: InventoryTableConfig = INVENTORY_TABLE,
): InventoryItemDefinition | null {
  return getItemsById(table).get(itemId) ?? null
}

/** 聚合已穿戴三槽位装备的常驻属性加成（基础 + 底材固有）与被动护盾（主动/固有）。 */
export function queryInventoryLoadout(
  state: InventoryState,
  table: InventoryTableConfig = INVENTORY_TABLE,
): InventoryLoadoutResult {
  const byId = getItemsById(table)
  const modifiers: StatModifier[] = []
  const shields: ShieldSource[] = []
  let weaponType: WeaponType | null = null
  let weaponElement: BattleElement | null = null
  for (const slot of EQUIPMENT_SLOTS) {
    const id = state.equipped[slot]
    if (!id) continue
    const item = byId.get(id)
    if (!item || item.category !== "equipment") continue
    modifiers.push(...item.modifiers)
    if (item.implicitModifiers) modifiers.push(...item.implicitModifiers)
    if (item.shields) shields.push(...item.shields)
    if (item.implicitShields) shields.push(...item.implicitShields)
    if (slot === "weapon") {
      weaponType = item.weaponType ?? null
      weaponElement = item.weaponElement ?? null
    }
  }
  return { modifiers, shields, weaponType, weaponElement }
}
