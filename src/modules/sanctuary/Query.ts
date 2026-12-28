import { defineQuery } from "../../core/index.ts"
import type { BattleMove, ShieldSource, StatModifier, StatName } from "../battle/index.ts"
import { SANCTUARY_CONFIG } from "../../data/module/sanctuary/index.ts"
import {
  NATAL_TREASURE_RANK_LABELS,
  SANCTUARY_FACILITY_IDS,
  SPIRIT_BEAST_STAGE_LABELS,
} from "./StateSchema.ts"
import type {
  NatalTreasureForm,
  NatalTreasureFormDefinition,
  NatalTreasureState,
  OwnedSpiritBeastState,
  SanctuaryConfig,
  SanctuaryCurrencyId,
  SanctuaryFacilityDefinition,
  SanctuaryFacilityId,
  SanctuarySeasonalCurrencyYield,
  SanctuarySeasonalItemYield,
  SanctuarySeasonalYield,
  SanctuaryState,
  SpiritBeastDefinition,
} from "./StateSchema.ts"

export const sanctuaryStateQuery = defineQuery<"sanctuary.state", void, SanctuaryState>(
  "sanctuary.state",
)

export interface SanctuaryLoadoutResult {
  readonly modifiers: readonly StatModifier[]
  readonly shields: readonly ShieldSource[]
  readonly moves: readonly BattleMove[]
  readonly activeBeastName: string | null
  readonly natalTreasureLabel: string | null
}

export const sanctuaryLoadoutQuery = defineQuery<
  "sanctuary.loadout",
  void,
  SanctuaryLoadoutResult
>("sanctuary.loadout")

/** 默认洞府/灵兽/本命法宝配置只读查询。 */
export function querySanctuaryConfig(): SanctuaryConfig {
  return SANCTUARY_CONFIG
}

export function querySanctuaryFacility(
  facilityId: SanctuaryFacilityId,
  config: SanctuaryConfig = SANCTUARY_CONFIG,
): SanctuaryFacilityDefinition | null {
  return config.facilities.find((facility) => facility.id === facilityId) ?? null
}

export function querySpiritBeast(
  beastId: string,
  config: SanctuaryConfig = SANCTUARY_CONFIG,
): SpiritBeastDefinition | null {
  return config.beasts.find((beast) => beast.id === beastId) ?? null
}

export function queryNatalTreasureForm(
  form: NatalTreasureForm,
  config: SanctuaryConfig = SANCTUARY_CONFIG,
): NatalTreasureFormDefinition | null {
  return config.natalForms.find((entry) => entry.form === form) ?? null
}

const FRACTIONAL_FLAT_STATS = new Set<StatName>([
  "criticalDamage",
  "qiRecoveryEfficiency",
  "qiRecoveryPercent",
  "shieldPower",
  "cultivationSpeed",
])

function roundModifierValue(stat: StatName, kind: "flat" | "percent", value: number): number {
  if (kind === "percent" || FRACTIONAL_FLAT_STATS.has(stat)) {
    return Math.round(value * 10000) / 10000
  }
  return Math.round(value)
}

function scaleModifierList(
  base: readonly StatModifier[],
  perStep: readonly StatModifier[],
  steps: number,
  multiplier: number,
): StatModifier[] {
  const result: StatModifier[] = []
  const merged = new Map<string, { stat: StatName; kind: "flat" | "percent"; value: number }>()
  for (const mod of base) {
    const key = `${mod.stat}:${mod.kind}`
    const prev = merged.get(key)
    merged.set(key, {
      stat: mod.stat,
      kind: mod.kind,
      value: (prev?.value ?? 0) + mod.value,
    })
  }
  for (const mod of perStep) {
    const key = `${mod.stat}:${mod.kind}`
    const prev = merged.get(key)
    merged.set(key, {
      stat: mod.stat,
      kind: mod.kind,
      value: (prev?.value ?? 0) + mod.value * steps,
    })
  }
  for (const entry of merged.values()) {
    const value = roundModifierValue(entry.stat, entry.kind, entry.value * multiplier)
    if (value !== 0) {
      result.push({ stat: entry.stat, kind: entry.kind, value })
    }
  }
  return result
}

function scaleShield(shield: ShieldSource, scale: number): ShieldSource {
  const scaledAmount = Math.round(shield.amount * scale)
  const scaledRatio = shield.maxHpRatio !== undefined
    ? Math.round(shield.maxHpRatio * scale * 10000) / 10000
    : undefined
  return {
    ...shield,
    amount: scaledAmount,
    ...(scaledRatio !== undefined ? { maxHpRatio: scaledRatio } : {}),
  }
}

/** 计算当前洞府四大设施的常驻属性与护盾加成（取当前等级定义）。 */
export function computeFacilityModifiersAndShields(
  facilities: Readonly<Record<SanctuaryFacilityId, number>>,
  config: SanctuaryConfig = SANCTUARY_CONFIG,
): { readonly modifiers: readonly StatModifier[]; readonly shields: readonly ShieldSource[] } {
  const modifiers: StatModifier[] = []
  const shields: ShieldSource[] = []
  for (const facilityId of SANCTUARY_FACILITY_IDS) {
    const level = facilities[facilityId]
    if (level <= 0) continue
    const def = config.facilities.find((f) => f.id === facilityId)
    const levelDef = def?.levels.find((l) => l.level === level)
    if (!levelDef) continue
    modifiers.push(...levelDef.modifiers)
    shields.push(...levelDef.shields)
  }
  return { modifiers, shields }
}

/** 计算单只出战灵兽按等级与进化阶位缩放后的属性、护盾与专属招式。 */
export function computeBeastLoadout(
  owned: OwnedSpiritBeastState,
  beastDef: SpiritBeastDefinition,
): {
  readonly modifiers: readonly StatModifier[]
  readonly shields: readonly ShieldSource[]
  readonly moves: readonly BattleMove[]
  readonly stageLabel: string
} {
  const stageScale = beastDef.stageBonusScale[owned.stageIndex] ?? 1
  const levelSteps = owned.level - 1
  const modifiers = scaleModifierList(
    beastDef.baseModifiers,
    beastDef.perLevelModifiers,
    levelSteps,
    stageScale,
  )
  const shieldScale = (1 + levelSteps * 0.14) * stageScale
  const shields = [scaleShield(beastDef.passiveShield, shieldScale)]
  const moves: BattleMove[] = [beastDef.move]
  const stageLabel = SPIRIT_BEAST_STAGE_LABELS[owned.stageIndex] ?? "幼生期"
  return { modifiers, shields, moves, stageLabel }
}

/** 计算本命法宝按器型、五行与品阶缩放后的属性、护盾及 5 阶解锁的本命神通。 */
export function computeNatalLoadout(
  natal: NatalTreasureState,
  config: SanctuaryConfig = SANCTUARY_CONFIG,
): {
  readonly modifiers: readonly StatModifier[]
  readonly shields: readonly ShieldSource[]
  readonly moves: readonly BattleMove[]
  readonly label: string
  readonly ultimateUnlocked: boolean
} {
  const formDef = config.natalForms.find((entry) => entry.form === natal.form)
  const elementDef = config.natalElements.find((entry) => entry.element === natal.element)
  if (!formDef || !elementDef) {
    throw new RangeError(`未知本命法宝定义：${natal.form}/${natal.element}`)
  }
  const rankSteps = natal.rank - 1
  const modifiers = scaleModifierList(
    [...formDef.baseModifiers, ...elementDef.baseModifiers],
    [...formDef.perRankModifiers, ...elementDef.perRankModifiers],
    rankSteps,
    1,
  )
  const shieldScale = 1 + rankSteps * 0.35
  const shields = [scaleShield(formDef.baseShield, shieldScale)]
  const ultimateUnlocked = natal.rank >= config.natalUltimateMinRank
  const moves: BattleMove[] = ultimateUnlocked
    ? [{
        ...formDef.ultimateMove,
        id: `${formDef.ultimateMove.id}:${natal.element}`,
        element: natal.element,
      }]
    : []
  const rankLabel = NATAL_TREASURE_RANK_LABELS[natal.rank - 1] ?? `${natal.rank}阶`
  const label = `${natal.name}（${rankLabel}·${natal.rank}阶）`
  return { modifiers, shields, moves, label, ultimateUnlocked }
}

/** 纯确定性计算第 nextSeasonNumber 季的洞府产出（无随机）。 */
export function computeSeasonalYield(
  facilities: Readonly<Record<SanctuaryFacilityId, number>>,
  nextSeasonNumber: number,
  config: SanctuaryConfig = SANCTUARY_CONFIG,
): SanctuarySeasonalYield {
  let exp = 0
  const itemMap = new Map<string, number>()
  const currencyMap = new Map<SanctuaryCurrencyId, number>()
  const isAnnual = nextSeasonNumber > 0 && nextSeasonNumber % 4 === 0

  for (const facilityId of SANCTUARY_FACILITY_IDS) {
    const level = facilities[facilityId]
    if (level <= 0) continue
    const def = config.facilities.find((f) => f.id === facilityId)
    const levelDef = def?.levels.find((l) => l.level === level)
    if (!levelDef) continue
    exp += levelDef.seasonalExp
    if (isAnnual) {
      for (const item of levelDef.annualItems) {
        itemMap.set(item.itemId, (itemMap.get(item.itemId) ?? 0) + item.count)
      }
      for (const curr of levelDef.annualCurrencies) {
        currencyMap.set(curr.currency, (currencyMap.get(curr.currency) ?? 0) + curr.count)
      }
    }
  }

  const items: SanctuarySeasonalItemYield[] = [...itemMap.entries()].map(([itemId, count]) => ({
    itemId,
    count,
  }))
  const currencies: SanctuarySeasonalCurrencyYield[] = [...currencyMap.entries()].map(
    ([currency, count]) => ({ currency, count }),
  )
  return { exp, items, currencies }
}

/** 汇总洞府设施 + 当前出战灵兽 + 本命法宝的完整战斗与修炼加成载荷。 */
export function querySanctuaryLoadout(
  state: SanctuaryState,
  config: SanctuaryConfig = SANCTUARY_CONFIG,
): SanctuaryLoadoutResult {
  const facilityLoadout = computeFacilityModifiersAndShields(state.facilities, config)
  const modifiers: StatModifier[] = [...facilityLoadout.modifiers]
  const shields: ShieldSource[] = [...facilityLoadout.shields]
  const moves: BattleMove[] = []
  let activeBeastName: string | null = null
  let natalTreasureLabel: string | null = null

  if (state.activeBeastId !== null) {
    const owned = state.beasts[state.activeBeastId]
    const beastDef = config.beasts.find((b) => b.id === state.activeBeastId)
    if (owned && beastDef) {
      const beastLoadout = computeBeastLoadout(owned, beastDef)
      modifiers.push(...beastLoadout.modifiers)
      shields.push(...beastLoadout.shields)
      moves.push(...beastLoadout.moves)
      activeBeastName = beastDef.name
    }
  }

  if (state.natalTreasure !== null) {
    const natalLoadout = computeNatalLoadout(state.natalTreasure, config)
    modifiers.push(...natalLoadout.modifiers)
    shields.push(...natalLoadout.shields)
    moves.push(...natalLoadout.moves)
    natalTreasureLabel = natalLoadout.label
  }

  return {
    modifiers,
    shields,
    moves,
    activeBeastName,
    natalTreasureLabel,
  }
}
