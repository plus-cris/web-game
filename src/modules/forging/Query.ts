import { defineQuery } from "../../core/index.ts"
import type { BattleElement, StatModifier } from "../battle/index.ts"
import { EQUIPMENT_SLOTS, queryInventoryItem } from "../inventory/index.ts"
import type { EquipmentSlot, InventoryItemDefinition } from "../inventory/index.ts"
import { FORGING_CONFIG } from "../../data/module/forging/index.ts"
import { TEMPER_BONUS_PER_LEVEL } from "./StateSchema.ts"
import type {
  DisplayEquipmentRarity,
  ForgingConfig,
  ForgingState,
  RolledAffix,
} from "./StateSchema.ts"

export const forgingStateQuery = defineQuery<"forging.state", void, ForgingState>(
  "forging.state",
)

export interface ForgingLoadoutPayload {
  readonly equipped: Readonly<Record<EquipmentSlot, string | null>>
}

export interface ForgedSlotSummary {
  readonly slot: EquipmentSlot
  readonly baseItemId: string | null
  readonly rarity: DisplayEquipmentRarity | null
  readonly temperLevel: number
  readonly modifiers: readonly StatModifier[]
  readonly elementCounts: Readonly<Partial<Record<BattleElement, number>>>
}

export interface ForgingLoadoutResult {
  readonly modifiers: readonly StatModifier[]
  readonly resonanceLabels: readonly string[]
  readonly slotSummaries: readonly ForgedSlotSummary[]
}

export const forgingLoadoutQuery = defineQuery<
  "forging.loadout",
  ForgingLoadoutPayload,
  ForgingLoadoutResult
>("forging.loadout")

/** 默认锻造配置只读查询，供跨模块校验与界面展示复用。 */
export function queryForgingConfig(): ForgingConfig {
  return FORGING_CONFIG
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value
}

/** 按淬炼等级缩放词缀数值：value × (1 + temperLevel × 0.03)，保留 4 位小数避免浮点尾差。 */
export function scaleAffixValue(value: number, temperLevel: number): number {
  const factor = 1 + temperLevel * TEMPER_BONUS_PER_LEVEL
  return normalizeZero(Math.round(value * factor * 10000) / 10000)
}

/** 将单条已掷出词缀（含双刃副词条）展开为受淬炼等级加成的战斗属性修正。 */
export function queryAffixModifiers(
  affix: RolledAffix,
  temperLevel: number,
): readonly StatModifier[] {
  const result: StatModifier[] = [
    {
      stat: affix.stat,
      kind: affix.kind,
      value: scaleAffixValue(affix.value, temperLevel),
    },
  ]
  if (
    affix.secondaryStat !== undefined &&
    affix.secondaryKind !== undefined &&
    affix.secondaryValue !== undefined
  ) {
    result.push({
      stat: affix.secondaryStat,
      kind: affix.secondaryKind,
      value: scaleAffixValue(affix.secondaryValue, temperLevel),
    })
  }
  return result
}

/** 纯函数聚合当前已穿戴三槽位装备的锻造词缀加成与共鸣加成（含异质武器五行计数）。 */
export function queryForgingLoadout(
  state: ForgingState,
  equipped: Readonly<Record<EquipmentSlot, string | null>>,
  config: ForgingConfig = FORGING_CONFIG,
  getItemDef: (itemId: string) => InventoryItemDefinition | null = queryInventoryItem,
): ForgingLoadoutResult {
  const modifiers: StatModifier[] = []
  const totalElements: Partial<Record<BattleElement, number>> = {}
  const slotSummaries: ForgedSlotSummary[] = []
  let equippedAncientCount = 0

  for (const slot of EQUIPMENT_SLOTS) {
    const baseItemId = equipped[slot] ?? null
    if (!baseItemId) {
      slotSummaries.push({
        slot,
        baseItemId: null,
        rarity: null,
        temperLevel: 0,
        modifiers: [],
        elementCounts: {},
      })
      continue
    }

    const itemDef = getItemDef(baseItemId)
    const imprint = state.imprints[baseItemId] ?? null
    const slotModifiers: StatModifier[] = []
    const slotElements: Partial<Record<BattleElement, number>> = {}

    const addElementCount = (el: BattleElement) => {
      slotElements[el] = (slotElements[el] ?? 0) + 1
      totalElements[el] = (totalElements[el] ?? 0) + 1
    }

    if (
      slot === "weapon" &&
      itemDef?.category === "equipment" &&
      itemDef.weaponType === "异质" &&
      itemDef.weaponElement
    ) {
      addElementCount(itemDef.weaponElement)
    }

    if (imprint) {
      if (imprint.rarity === "古宝") {
        equippedAncientCount += 1
      }
      for (const affix of [...imprint.prefixes, ...imprint.suffixes]) {
        slotModifiers.push(...queryAffixModifiers(affix, imprint.temperLevel))
        if (affix.element) {
          addElementCount(affix.element)
        }
      }
    }

    modifiers.push(...slotModifiers)
    slotSummaries.push({
      slot,
      baseItemId,
      rarity: imprint ? imprint.rarity : "凡器",
      temperLevel: imprint ? imprint.temperLevel : 0,
      modifiers: slotModifiers,
      elementCounts: slotElements,
    })
  }

  const resonanceLabels: string[] = []
  for (const resonance of config.resonances) {
    if (resonance.kind === "element" && resonance.element) {
      const count = totalElements[resonance.element] ?? 0
      if (count >= resonance.requiredCount) {
        resonanceLabels.push(resonance.name)
        modifiers.push(...resonance.modifiers)
      }
    } else if (resonance.kind === "rarity" && resonance.requiredRarity === "古宝") {
      if (equippedAncientCount >= resonance.requiredCount) {
        resonanceLabels.push(resonance.name)
        modifiers.push(...resonance.modifiers)
      }
    }
  }

  return {
    modifiers,
    resonanceLabels,
    slotSummaries,
  }
}
