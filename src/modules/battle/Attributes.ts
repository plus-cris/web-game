import { AFFINITY_ELEMENT_CONVERSION, BASE_BATTLE_STATS } from "../../data/module/battle/index.ts"
import type { Affinity } from "../character/index.ts"
import type { ActiveBuff, BattleConfig, BattleElement, BattleStats, StatModifier, StatName } from "./StateSchema.ts"

const BATTLE_STAT_KEYS: readonly StatName[] = Object.keys(BASE_BATTLE_STATS) as StatName[]

export const ELEMENT_BOOST_STAT: Readonly<Record<BattleElement, StatName>> = {
  木: "woodBoost",
  火: "fireBoost",
  土: "earthBoost",
  金: "metalBoost",
  水: "waterBoost",
}

export const ELEMENT_RESIST_STAT: Readonly<Record<BattleElement, StatName>> = {
  木: "woodResist",
  火: "fireResist",
  土: "earthResist",
  金: "metalResist",
  水: "waterResist",
}

export interface AffinityElementConversionConfig {
  readonly baseline: number
  readonly boostPerPoint: number
  readonly resistPerPoint: number
}

const ELEMENT_AFFINITY_ENTRIES: readonly { readonly element: BattleElement; readonly key: keyof Affinity }[] = [
  { element: "木", key: "wood" },
  { element: "火", key: "fire" },
  { element: "土", key: "earth" },
  { element: "金", key: "metal" },
  { element: "水", key: "water" },
]

const normalizeZero = (value: number): number => (Object.is(value, -0) ? 0 : value)

/** 允许为负值的战斗属性集合（恢复偏移、修炼速度、五行属强与五行属抗）。 */
const ALLOW_NEGATIVE_STATS: ReadonlySet<StatName> = new Set<StatName>([
  "qiRecoveryEfficiency",
  "qiRecoveryPercent",
  "qiRecoveryFlat",
  "cultivationSpeed",
  "woodBoost",
  "fireBoost",
  "earthBoost",
  "metalBoost",
  "waterBoost",
  "woodResist",
  "fireResist",
  "earthResist",
  "metalResist",
  "waterResist",
])

/** 角色先天五行亲和度 → 10 项先天属强/属抗 flat 修正（纯函数、零 RNG；弱势五行可为负值）。 */
export function deriveAffinityElementModifiers(
  affinity: Affinity,
  conversion: AffinityElementConversionConfig = AFFINITY_ELEMENT_CONVERSION,
): StatModifier[] {
  const mods: StatModifier[] = []
  for (const { element, key } of ELEMENT_AFFINITY_ENTRIES) {
    const score = affinity[key]
    const boost = normalizeZero(Math.round((score - conversion.baseline) * conversion.boostPerPoint))
    const resist = normalizeZero(Math.round((score - conversion.baseline) * conversion.resistPerPoint))
    mods.push({ stat: ELEMENT_BOOST_STAT[element], kind: "flat", value: boost })
    mods.push({ stat: ELEMENT_RESIST_STAT[element], kind: "flat", value: resist })
  }
  return mods
}

/** DNF 式五行属性伤害倍率：max(minMult, 1 + (攻方属强 - 守方属抗) / elementK)。 */
export function computeElementalMultiplier(
  attacker: BattleStats,
  defender: BattleStats,
  element: BattleElement,
  config: Pick<BattleConfig, "elementK" | "elementMinMultiplier"> = {},
): number {
  const elementK = config.elementK ?? 220
  const minMult = config.elementMinMultiplier ?? 0.1
  const net = attacker[ELEMENT_BOOST_STAT[element]] - defender[ELEMENT_RESIST_STAT[element]]
  return Math.max(minMult, 1 + net / elementK)
}

/** 常驻词条相加；主动 Buff 每种属性/形式分别取最大正值与最小负值。 */
export function effectiveModifiers(permanent: readonly StatModifier[], buffs: readonly ActiveBuff[]): StatModifier[] {
  const groups = new Map<string, { stat: StatName; kind: "flat" | "percent"; positive: number; negative: number }>()
  for (const buff of buffs) {
    const contributions = new Map<string, StatModifier>()
    for (const mod of buff.definition.modifiers) {
      const key = `${mod.stat}:${mod.kind}`
      contributions.set(key, { ...mod, value: (contributions.get(key)?.value ?? 0) + mod.value * buff.stacks })
    }
    for (const [key, mod] of contributions) {
      const group = groups.get(key) ?? { stat: mod.stat, kind: mod.kind, positive: 0, negative: 0 }
      group.positive = Math.max(group.positive, mod.value)
      group.negative = Math.min(group.negative, mod.value)
      groups.set(key, group)
    }
  }
  return [...permanent, ...[...groups.values()].map((g) => ({ stat: g.stat, kind: g.kind, value: g.positive + g.negative }))]
}

export function deriveBattleStats(base: BattleStats, permanent: readonly StatModifier[] = [], buffs: readonly ActiveBuff[] = []): BattleStats {
  const result = { ...base }
  const mods: readonly StatModifier[] = buffs.length === 0 ? permanent : effectiveModifiers(permanent, buffs)
  const flats: Partial<Record<StatName, number>> = {}
  const percents: Partial<Record<StatName, number>> = {}
  for (const mod of mods) {
    if (mod.kind === "flat") flats[mod.stat] = (flats[mod.stat] ?? 0) + mod.value
    else percents[mod.stat] = (percents[mod.stat] ?? 0) + mod.value
  }
  for (const stat of BATTLE_STAT_KEYS) {
    const flat = flats[stat] ?? 0
    const percent = percents[stat] ?? 0
    // 恢复效率、恢复比例、五行属强与五行属抗允许负值。
    result[stat] = ALLOW_NEGATIVE_STATS.has(stat)
      ? (base[stat] + flat) * Math.max(0, 1 + percent)
      : Math.max(0, base[stat] + flat) * Math.max(0, 1 + percent)
  }
  result.maxHp = Math.max(1, result.maxHp)
  result.maxQi = Math.max(0, result.maxQi)
  result.speed = Math.max(1, result.speed)
  return result
}

export function actionQiRecovery(stats: BattleStats): number {
  return Math.max(0, Math.floor((stats.qiRecovery + stats.qiRecoveryFlat) * (1 + stats.qiRecoveryEfficiency) + stats.maxQi * stats.qiRecoveryPercent))
}

/** 同批同类别取最大，类别之间相加；倍率在实际护盾查询时实时应用。 */
export function shieldBatchBase(sources: readonly { category: string; amount: number; maxHpRatio?: number }[], maxHp: number): number {
  const groups = new Map<string, number>()
  for (const source of sources) groups.set(source.category, Math.max(groups.get(source.category) ?? 0, source.amount + maxHp * (source.maxHpRatio ?? 0)))
  return [...groups.values()].reduce((sum, value) => sum + value, 0)
}
