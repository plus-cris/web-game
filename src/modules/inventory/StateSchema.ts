import type { BattleElement, ShieldSource, StatModifier, WeaponType } from "../battle/index.ts"
import type { ResourceId } from "../resources/index.ts"

/** 装备槽位全集：武器 / 防具 / 饰品。 */
export type EquipmentSlot = "weapon" | "armor" | "accessory"
export const EQUIPMENT_SLOTS = ["weapon", "armor", "accessory"] as const satisfies readonly EquipmentSlot[]

export const EQUIPMENT_SLOT_LABELS: Readonly<Record<EquipmentSlot, string>> = Object.freeze({
  weapon: "武器",
  armor: "防具",
  accessory: "饰品",
})

export type ItemGrade = "凡品" | "灵品" | "玄品" | "真品"
export const ITEM_GRADES = ["凡品", "灵品", "玄品", "真品"] as const satisfies readonly ItemGrade[]

export type ItemRealmTier = "炼气" | "筑基" | "金丹" | "元婴"
export const ITEM_REALM_TIERS = ["炼气", "筑基", "金丹", "元婴"] as const satisfies readonly ItemRealmTier[]

/** 装备文化/神话谱系标签：用于标识修真奇珍、历史名器与三大神话谱系底材。 */
export const EQUIPMENT_ORIGIN_TAGS = [
  "修真奇珍",
  "历史名器",
  "华夏神话",
  "东瀛神话",
  "西方神话",
] as const
export type EquipmentOriginTag = (typeof EQUIPMENT_ORIGIN_TAGS)[number]

/** 仿《流放之路》装备底材流派分类：定义防具防御维度、8 类兵器大类与饰品基底。 */
export const EQUIPMENT_BASE_ARCHETYPES = [
  "兵器·剑",
  "兵器·刀",
  "兵器·枪",
  "兵器·锤",
  "兵器·鞭",
  "兵器·鼎",
  "兵器·印",
  "兵器·异质",
  "重甲·物防",
  "轻甲·闪避",
  "法袍·灵盾",
  "鳞甲·防闪",
  "法铠·防盾",
  "幽衣·闪盾",
  "异宝·特化",
  "灵佩·饰品",
] as const
export type EquipmentBaseArchetype = (typeof EQUIPMENT_BASE_ARCHETYPES)[number]

export type ItemCategory = "equipment" | "consumable" | "material"

export type ConsumableEffect =
  | { readonly type: "resource.change"; readonly resource: ResourceId; readonly amount: number }
  | { readonly type: "resource.restore_percent"; readonly resource: "气血" | "真气"; readonly ratio: number }
  | { readonly type: "cultivation.add"; readonly amount: number }

interface InventoryItemBase {
  readonly id: string
  readonly name: string
  readonly grade: ItemGrade
  /** 仅标识掉落阶位（炼气/筑基/金丹/元婴），装备穿戴无境界限制。 */
  readonly realmTier: ItemRealmTier
  readonly description: string
}

export interface EquipmentItemDefinition extends InventoryItemBase {
  readonly category: "equipment"
  /** 装备底材不设品级，统一为「凡品」。 */
  readonly grade: "凡品"
  readonly slot: EquipmentSlot
  /** 武器槽位必填：太吾式兵器分类，用于限制可装配与施展的无属性武技。 */
  readonly weaponType?: WeaponType
  /** 「异质」武器必填：所属五行属性（如异火="火"、玄水="水"），常规武器禁填。 */
  readonly weaponElement?: BattleElement
  /** 底材防御/兵器流派（仿 PoE Base Type）。 */
  readonly baseArchetype?: EquipmentBaseArchetype
  /** 装备文化/神话谱系标签。 */
  readonly originTag?: EquipmentOriginTag
  /** 底材固有属性展示名称（仿 PoE Implicit）。 */
  readonly implicitLabel?: string
  /** 底材固有属性词条，与基础 modifiers 一并参与战斗面板聚合。 */
  readonly implicitModifiers?: readonly StatModifier[]
  /** 底材固有护盾，与 shields 一并参与战内/战外护盾聚合。 */
  readonly implicitShields?: readonly ShieldSource[]
  readonly modifiers: readonly StatModifier[]
  readonly shields?: readonly ShieldSource[]
}

export interface ConsumableItemDefinition extends InventoryItemBase {
  readonly category: "consumable"
  readonly effects: readonly ConsumableEffect[]
}

export interface MaterialItemDefinition extends InventoryItemBase {
  readonly category: "material"
}

export type InventoryItemDefinition =
  | EquipmentItemDefinition
  | ConsumableItemDefinition
  | MaterialItemDefinition

export interface RecipeIngredient {
  readonly itemId: string
  readonly count: number
}

/** 纯材料炼丹配方：消耗历练材料，炼制对应消耗品丹药。 */
export interface AlchemyRecipeDefinition {
  readonly id: string
  readonly name: string
  readonly outputItemId: string
  readonly outputCount: number
  readonly ingredients: readonly RecipeIngredient[]
  readonly description: string
}

export interface InventoryTableConfig {
  readonly items: readonly InventoryItemDefinition[]
  readonly recipes: readonly AlchemyRecipeDefinition[]
}

/**
 * Inventory 唯一持有装备、消耗品与材料数量及当前穿戴槽位。
 * 功法与武技由 Techniques 唯一持有，行囊界面功法页签只读 Techniques 快照。
 */
export interface InventoryState {
  /** 仅保存数量 >= 1 的安全整数条目，数量归零时删键。 */
  readonly counts: Readonly<Record<string, number>>
  readonly equipped: Readonly<Record<EquipmentSlot, string | null>>
}

export function createEmptyInventoryState(): InventoryState {
  return Object.freeze({
    counts: Object.freeze({}),
    equipped: Object.freeze({ weapon: null, armor: null, accessory: null }),
  })
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

/** 校验并深冻结行囊状态，防止外部引用绕过 Owner 修改。 */
export function isolateInventoryState(state: InventoryState, table: InventoryTableConfig): InventoryState {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new RangeError("行囊存档非法")
  }
  if (!state.counts || typeof state.counts !== "object" || Array.isArray(state.counts)) {
    throw new RangeError("行囊物品计数存档非法")
  }
  if (!state.equipped || typeof state.equipped !== "object" || Array.isArray(state.equipped)) {
    throw new RangeError("行囊装备槽位存档非法")
  }

  const itemsById = new Map(table.items.map((item) => [item.id, item]))
  const cleanCounts: Record<string, number> = {}
  for (const [itemId, count] of Object.entries(state.counts)) {
    if (!itemId || !Number.isSafeInteger(count) || count < 0) {
      throw new RangeError(`行囊物品数量非法：${itemId}`)
    }
    if (!itemsById.has(itemId)) {
      throw new RangeError(`行囊存档包含未知物品：${itemId}`)
    }
    if (count > 0) cleanCounts[itemId] = count
  }

  const cleanEquipped: Record<EquipmentSlot, string | null> = {
    weapon: null,
    armor: null,
    accessory: null,
  }
  for (const slot of EQUIPMENT_SLOTS) {
    const equippedId = state.equipped[slot]
    if (equippedId === null) continue
    if (typeof equippedId !== "string" || equippedId.length === 0) {
      throw new RangeError(`装备槽位 ${slot} 存档非法`)
    }
    const item = itemsById.get(equippedId)
    if (!item || item.category !== "equipment") {
      throw new RangeError(`装备槽位 ${slot} 引用了非装备物品：${equippedId}`)
    }
    if (item.slot !== slot) {
      throw new RangeError(`装备 ${equippedId} 槽位不匹配：期望 ${item.slot}，实际 ${slot}`)
    }
    if ((cleanCounts[equippedId] ?? 0) < 1) {
      throw new RangeError(`装备 ${equippedId} 未持有却处于穿戴状态`)
    }
    cleanEquipped[slot] = equippedId
  }

  return freezeDeep({ counts: cleanCounts, equipped: cleanEquipped })
}
