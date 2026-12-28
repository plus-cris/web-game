import { WEAPON_TYPES } from "../battle/index.ts"
import type { ShieldSource } from "../battle/index.ts"
import {
  EQUIPMENT_BASE_ARCHETYPES,
  EQUIPMENT_SLOTS,
  ITEM_GRADES,
  ITEM_REALM_TIERS,
} from "./StateSchema.ts"
import type {
  InventoryItemDefinition,
  InventoryTableConfig,
} from "./StateSchema.ts"

const BATTLE_ELEMENTS = new Set<string>(["木", "火", "土", "金", "水"])

const ARMOR_ARCHETYPES = new Set<string>([
  "重甲·物防",
  "轻甲·闪避",
  "法袍·灵盾",
  "鳞甲·防闪",
  "法铠·防盾",
  "幽衣·闪盾",
  "异宝·特化",
])

const ACCESSORY_ARCHETYPES = new Set<string>(["灵佩·饰品", "异宝·特化"])

/** 校验行囊物品与炼丹配方配置：重复 ID、非法槽位/品级/底材/数值与悬空引用均在构造期拒绝。 */
export function validateInventoryTable(table: InventoryTableConfig): string[] {
  const errors: string[] = []
  const byId = new Map<string, InventoryItemDefinition>()
  const seenRecipeIds = new Set<string>()
  const seenShieldIds = new Set<string>()

  const validateShield = (itemId: string, shield: ShieldSource): void => {
    if (!shield.id || seenShieldIds.has(shield.id)) {
      errors.push(`装备 ${itemId} 护盾 id 非法或重复：${shield.id}`)
    }
    seenShieldIds.add(shield.id)
    if (!Number.isFinite(shield.amount) || shield.amount < 0 || !Number.isFinite(shield.maxHpRatio ?? 0) || (shield.maxHpRatio ?? 0) < 0) {
      errors.push(`装备 ${itemId} 护盾数值非法：${shield.id}`)
    }
    if (!Number.isSafeInteger(shield.cooldownActions) || shield.cooldownActions < 0 ||
        !Number.isSafeInteger(shield.cooldownSeasons) || shield.cooldownSeasons < 1 || shield.cooldownSeasons > 6) {
      errors.push(`装备 ${itemId} 护盾冷却非法：${shield.id}`)
    }
  }

  for (const item of table.items) {
    if (typeof item.id !== "string" || item.id.length === 0) {
      errors.push("物品 id 必须为非空字符串")
      continue
    }
    if (byId.has(item.id)) {
      errors.push(`物品 id 重复：${item.id}`)
    } else {
      byId.set(item.id, item)
    }
    if (typeof item.name !== "string" || item.name.length === 0) {
      errors.push(`物品 ${item.id} 名称必须为非空字符串`)
    }
    if (!(ITEM_GRADES as readonly string[]).includes(item.grade)) {
      errors.push(`物品 ${item.id} 品级非法：${String(item.grade)}`)
    }
    if (!(ITEM_REALM_TIERS as readonly string[]).includes(item.realmTier)) {
      errors.push(`物品 ${item.id} 适用境界非法：${String(item.realmTier)}`)
    }

    if (item.category === "equipment") {
      const equipmentGrade: string = item.grade
      if (equipmentGrade !== "凡品") {
        errors.push(`装备底材 ${item.id} 不设品级，必须统一为「凡品」，收到：${equipmentGrade}`)
      }
      if (!(EQUIPMENT_SLOTS as readonly string[]).includes(item.slot)) {
        errors.push(`装备 ${item.id} 槽位非法：${String(item.slot)}`)
      }
      if (item.slot === "weapon") {
        if (!item.weaponType || !(WEAPON_TYPES as readonly string[]).includes(item.weaponType)) {
          errors.push(`武器 ${item.id} 缺少合法武器类型：${String(item.weaponType)}`)
        }
        if (item.weaponType === "异质") {
          if (!item.weaponElement || !BATTLE_ELEMENTS.has(item.weaponElement)) {
            errors.push(`异质武器 ${item.id} 缺少合法五行属性：${String(item.weaponElement)}`)
          }
          const allMods = [...item.modifiers, ...(item.implicitModifiers ?? [])]
          const hasPositiveMagic = allMods.some((m) => m.stat === "magicalAttack" && m.value > 0)
          const hasPositivePhysical = allMods.some((m) => m.stat === "physicalAttack" && m.value > 0)
          if (!hasPositiveMagic) {
            errors.push(`异质武器 ${item.id} 必须提供正向法术攻击加成`)
          }
          if (hasPositivePhysical) {
            errors.push(`异质武器 ${item.id} 为法术特化武器，不得提供正向物理攻击加成`)
          }
        } else if (item.weaponElement !== undefined) {
          errors.push(`常规武器 ${item.id} 不能声明异质五行属性：${String(item.weaponElement)}`)
        }
      } else {
        if (item.weaponType !== undefined) {
          errors.push(`非武器装备 ${item.id} 不能声明武器类型：${String(item.weaponType)}`)
        }
        if (item.weaponElement !== undefined) {
          errors.push(`非武器装备 ${item.id} 不能声明异质五行属性：${String(item.weaponElement)}`)
        }
      }
      if (item.baseArchetype !== undefined) {
        if (!(EQUIPMENT_BASE_ARCHETYPES as readonly string[]).includes(item.baseArchetype)) {
          errors.push(`装备 ${item.id} 底材流派非法：${String(item.baseArchetype)}`)
        } else if (item.slot === "weapon") {
          if (item.weaponType && (WEAPON_TYPES as readonly string[]).includes(item.weaponType)) {
            const expected = `兵器·${item.weaponType}`
            if (item.baseArchetype !== expected) {
              errors.push(`武器 ${item.id} 底材流派与兵器类型不匹配：期望 ${expected}，实际 ${item.baseArchetype}`)
            }
          }
        } else if (item.slot === "armor") {
          if (!ARMOR_ARCHETYPES.has(item.baseArchetype)) {
            errors.push(`防具 ${item.id} 底材流派非法：${item.baseArchetype}`)
          }
        } else if (item.slot === "accessory") {
          if (!ACCESSORY_ARCHETYPES.has(item.baseArchetype)) {
            errors.push(`饰品 ${item.id} 底材流派非法：${item.baseArchetype}`)
          }
        }
      }
      const hasImplicitLabel = typeof item.implicitLabel === "string" && item.implicitLabel.trim().length > 0
      if (item.implicitLabel !== undefined && !hasImplicitLabel) {
        errors.push(`装备 ${item.id} 固有属性标签必须为非空字符串`)
      }
      const hasImplicitEffect = (item.implicitModifiers?.length ?? 0) > 0 || (item.implicitShields?.length ?? 0) > 0
      if (hasImplicitEffect && !hasImplicitLabel) {
        errors.push(`装备 ${item.id} 声明了固有属性或护盾但缺少 implicitLabel`)
      }
      for (const mod of item.implicitModifiers ?? []) {
        if (mod.kind !== "flat" && mod.kind !== "percent") {
          errors.push(`装备 ${item.id} 固有属性类型非法：${String(mod.kind)}`)
        }
        if (!Number.isFinite(mod.value)) {
          errors.push(`装备 ${item.id} 固有属性加值必须是有限数`)
        }
      }
      for (const mod of item.modifiers) {
        if (!Number.isFinite(mod.value)) {
          errors.push(`装备 ${item.id} 属性加值必须是有限数`)
        }
      }
      for (const shield of item.shields ?? []) {
        validateShield(item.id, shield)
      }
      for (const shield of item.implicitShields ?? []) {
        validateShield(item.id, shield)
      }
    } else if (item.category === "consumable") {
      if (item.effects.length === 0) {
        errors.push(`消耗品 ${item.id} 必须至少包含一项效果`)
      }
      for (const effect of item.effects) {
        if (effect.type === "resource.restore_percent") {
          if (!Number.isFinite(effect.ratio) || effect.ratio <= 0 || effect.ratio > 1) {
            errors.push(`消耗品 ${item.id} 恢复比例必须在 (0, 1] 内`)
          }
        } else if (effect.type === "cultivation.add") {
          if (!Number.isSafeInteger(effect.amount) || effect.amount <= 0) {
            errors.push(`消耗品 ${item.id} 修为增量必须为正安全整数`)
          }
        } else if (!Number.isFinite(effect.amount)) {
          errors.push(`消耗品 ${item.id} 资源变动必须为有限数`)
        }
      }
    }
  }

  for (const recipe of table.recipes) {
    if (!recipe.id || seenRecipeIds.has(recipe.id)) {
      errors.push(`配方 id 非法或重复：${recipe.id}`)
      continue
    }
    seenRecipeIds.add(recipe.id)
    const output = byId.get(recipe.outputItemId)
    if (!output || output.category !== "consumable") {
      errors.push(`配方 ${recipe.id} 产出不是有效消耗品：${recipe.outputItemId}`)
    }
    if (!Number.isSafeInteger(recipe.outputCount) || recipe.outputCount <= 0) {
      errors.push(`配方 ${recipe.id} 产出数量必须为正安全整数`)
    }
    if (recipe.ingredients.length === 0) {
      errors.push(`配方 ${recipe.id} 必须包含材料`)
    }
    for (const ingredient of recipe.ingredients) {
      if (!byId.has(ingredient.itemId)) {
        errors.push(`配方 ${recipe.id} 引用未知材料：${ingredient.itemId}`)
      }
      if (!Number.isSafeInteger(ingredient.count) || ingredient.count <= 0) {
        errors.push(`配方 ${recipe.id} 材料数量必须为正安全整数：${ingredient.itemId}`)
      }
    }
  }

  return errors
}
