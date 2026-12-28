import { AFFINITY_ELEMENT_CONVERSION, BATTLE_CONFIG, REALM_BATTLE_STATS } from "../data/module/battle/index.ts"
import { CULTIVATION_EFFICIENCY_CONFIG } from "../data/module/cultivation/index.ts"
import { actionQiRecovery, deriveAffinityElementModifiers, deriveBattleStats, ELEMENT_BOOST_STAT, ELEMENT_RESIST_STAT, shieldBatchBase } from "../modules/battle/index.ts"
import type { ActiveBuff, BattleElement, BattleStats, ShieldSource, StatModifier, StatName } from "../modules/battle/index.ts"
import { ATTRIBUTE_KEYS, queryRealmLifespanBonus } from "../modules/character/index.ts"
import type { Affinity, CharacterAttributeKey, CharacterState } from "../modules/character/index.ts"
import { calculatePracticeEfficiency } from "../modules/cultivation/index.ts"
import type { BreakthroughPreview, CultivationState } from "../modules/cultivation/index.ts"
import { EQUIPMENT_SLOTS, EQUIPMENT_SLOT_LABELS, queryInventoryTable } from "../modules/inventory/index.ts"
import type { InventoryState } from "../modules/inventory/index.ts"
import { queryForgingLoadout } from "../modules/forging/index.ts"
import type { ForgingState } from "../modules/forging/index.ts"
import { querySectLoadout } from "../modules/sect/index.ts"
import type { SectState } from "../modules/sect/index.ts"
import {
  computeBeastLoadout,
  computeFacilityModifiersAndShields,
  computeNatalLoadout,
  querySanctuaryConfig,
  querySanctuaryLoadout,
} from "../modules/sanctuary/index.ts"
import type { SanctuaryState } from "../modules/sanctuary/index.ts"
import { queryPagodaLoadout } from "../modules/pagoda/index.ts"
import type { PagodaState } from "../modules/pagoda/index.ts"
import type { ResourcesState, WorldProtectionState } from "../modules/resources/index.ts"
import { queryTechniqueLoadout, queryTechniqueTable } from "../modules/techniques/index.ts"
import type { TechniqueState } from "../modules/techniques/index.ts"
import { queryWorldTables } from "../modules/world/index.ts"
import type { WorldState } from "../modules/world/index.ts"
import { AFFINITY_LABELS, AFFINITY_ORDER, ATTRIBUTE_LABELS, STAT_LABELS, formatMainRoot, formatTalent } from "./presentation.ts"

export interface StatSourceContribution {
  readonly source: string
  readonly kind: "flat" | "percent"
  readonly value: number
}

export interface StatDetailEntry {
  readonly key: string
  readonly label: string
  readonly displayValue: string
  readonly description: string
  readonly formula: string
  readonly calculation: string
  readonly sources?: readonly StatSourceContribution[]
}

export interface DeepSystemSummaries {
  readonly sectLabel: string
  readonly pagodaLabel: string
  readonly pagodaFloor: number
  readonly pagodaTitle: string | null
  readonly activeBeastLabel: string
  readonly natalTreasureLabel: string
  readonly forgingResonances: readonly string[]
}

export interface PlayerCharacterDetails {
  readonly realmKey: string
  readonly battleStats: BattleStats
  readonly battleDetails: Readonly<Record<StatName, StatDetailEntry>>
  readonly critRateDetail: StatDetailEntry
  readonly hitFormulaDetail: StatDetailEntry
  readonly defenseMitigationDetail: StatDetailEntry
  readonly actionQiRecDetail: StatDetailEntry
  readonly worldShieldDetail: StatDetailEntry
  readonly cultivationEfficiencyDetail: StatDetailEntry
  readonly elementalDamageDetail: StatDetailEntry
  readonly innateAttributeDetails: readonly StatDetailEntry[]
  readonly affinityDetails: readonly StatDetailEntry[]
  readonly mainRootDetail: StatDetailEntry
  readonly talentDetail: StatDetailEntry
  readonly lifespanDetail: StatDetailEntry
  readonly deepSystemSummaries: DeepSystemSummaries
  readonly resourceDetails: {
    readonly hp: StatDetailEntry
    readonly qi: StatDetailEntry
    readonly exp: StatDetailEntry
    readonly spiritStone: StatDetailEntry
    readonly reputation: StatDetailEntry
  }
}

const PERCENT_STATS = new Set<StatName>([
  "criticalDamage",
  "qiRecoveryEfficiency",
  "qiRecoveryPercent",
  "shieldPower",
  "cultivationSpeed",
])

const ALLOW_NEGATIVE_STATS = new Set<StatName>([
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

const STAT_DESCRIPTIONS: Readonly<Record<StatName, string>> = {
  maxHp: "角色可承受的最大气血上限；战斗与战外气血均以此为上限截断。",
  maxQi: "角色可储存的最大真气上限；释放高耗武技及按比例回气均受其影响。",
  physicalAttack: "影响物理类型武技与保底普攻的基础伤害。",
  magicalAttack: "影响法术类型武技的基础伤害。",
  physicalDefense: "抵消敌方物理伤害；按 K/(max(0,防御-穿透)+K) 折算减伤。",
  magicalDefense: "抵消敌方法术伤害；按 K/(max(0,防御-穿透)+K) 折算减伤。",
  physicalPenetration: "直接削减敌方有效物理防御，提升物理输出。",
  magicalPenetration: "直接削减敌方有效法术防御，提升法术输出。",
  speed: "决定战斗跑条速度，速度越高出手越频繁。",
  hit: "影响攻击命中率，与敌方闪避共同结算。",
  evasion: "降低被敌方攻击命中的概率。",
  critical: "决定暴击率，公式为 min(100%, √(暴击 / 暴击常数))。",
  criticalDamage: "触发暴击时的伤害倍率（例如 150% 表示造成 1.5 倍伤害）。",
  qiRecovery: "每次自身战斗行动开始时恢复的基础真气。",
  qiRecoveryFlat: "行动回气时的额外固定真气增量（可为负值）。",
  qiRecoveryEfficiency: "行动回气时的百分比增幅系数（作用于基础+额外回气）。",
  qiRecoveryPercent: "每次行动额外恢复最大真气的比例。",
  shieldPower: "放大所有护盾（战内盾与战外护体盾）的实际吸收数值。",
  cultivationSpeed: "装备与主动增益提供的修炼速度加成，并入总修炼倍率且受上限截断。",
  woodBoost: "提高木属性攻击伤害（仿 DNF 属强：每 +22 净属强增伤 +10%），允许为负值。",
  fireBoost: "提高火属性攻击伤害（仿 DNF 属强：每 +22 净属强增伤 +10%），允许为负值。",
  earthBoost: "提高土属性攻击伤害（仿 DNF 属强：每 +22 净属强增伤 +10%），允许为负值。",
  metalBoost: "提高金属性攻击伤害（仿 DNF 属强：每 +22 净属强增伤 +10%），允许为负值。",
  waterBoost: "提高水属性攻击伤害（仿 DNF 属强：每 +22 净属强增伤 +10%），允许为负值。",
  woodResist: "削弱所受木属性攻击伤害（仿 DNF 属抗：负抗性会放大受伤），允许为负值。",
  fireResist: "削弱所受火属性攻击伤害（仿 DNF 属抗：负抗性会放大受伤），允许为负值。",
  earthResist: "削弱所受土属性攻击伤害（仿 DNF 属抗：负抗性会放大受伤），允许为负值。",
  metalResist: "削弱所受金属性攻击伤害（仿 DNF 属抗：负抗性会放大受伤），允许为负值。",
  waterResist: "削弱所受水属性攻击伤害（仿 DNF 属抗：负抗性会放大受伤），允许为负值。",
}

const ATTRIBUTE_DESCRIPTIONS: Readonly<Record<CharacterAttributeKey, string>> = {
  constitution: "先天体魄根骨，影响部分炼体/气血事件分支判定与小境界突破鉴定。",
  intelligence: "先天悟性灵智，影响悟道/研读事件分支判定与小境界突破鉴定。",
  willpower: "先天道心意志，影响冲关/抵抗心魔事件分支判定与小境界突破鉴定。",
  charisma: "先天风度缘法，影响论道/结交同道事件分支判定与小境界突破鉴定。",
  luck: "先天福缘气运，影响奇遇机缘事件分支判定与小境界突破鉴定。",
}

const fmt = (value: number): string => {
  if (Number.isInteger(value)) return String(value)
  return (Math.round(value * 100) / 100).toString()
}

const fmtPct = (ratio: number): string => `${Math.round(ratio * 1000) / 10}%`
const fmtSigned = (value: number): string => `${value >= 0 ? "+" : ""}${fmt(value)}`
const fmtSignedPct = (ratio: number): string => `${ratio >= 0 ? "+" : ""}${fmtPct(ratio)}`

export interface BuildPlayerCharacterDetailsInput {
  readonly character: CharacterState
  readonly world: WorldState
  readonly cultivation: CultivationState
  readonly breakthrough: BreakthroughPreview
  readonly resources: ResourcesState
  readonly worldProtection: WorldProtectionState
  readonly techniques: TechniqueState
  readonly inventory: InventoryState
  readonly forging?: ForgingState
  readonly sect?: SectState
  readonly sanctuary?: SanctuaryState
  readonly pagoda?: PagodaState
  readonly tick: number
  readonly realms?: Readonly<Record<string, BattleStats>>
}

function collectSourcesAndModifiers(
  affinity: Affinity,
  techniques: TechniqueState,
  inventory: InventoryState,
  tick: number,
  realm: string,
  extra?: {
    readonly forging?: ForgingState
    readonly sect?: SectState
    readonly sanctuary?: SanctuaryState
    readonly pagoda?: PagodaState
  },
): {
  readonly modifiers: StatModifier[]
  readonly buffs: readonly ActiveBuff[]
  readonly shields: ShieldSource[]
  readonly activeElement: BattleElement | null
  readonly byStat: Map<StatName, StatSourceContribution[]>
  readonly deepSystemSummaries: DeepSystemSummaries
} {
  const techTable = queryTechniqueTable()
  const invTable = queryInventoryTable()
  const invById = new Map(invTable.items.map((item) => [item.id, item]))
  const modifiers: StatModifier[] = []
  const shields: ShieldSource[] = []
  const byStat = new Map<StatName, StatSourceContribution[]>()
  const pushSource = (stat: StatName, source: string, kind: "flat" | "percent", value: number) => {
    const list = byStat.get(stat) ?? []
    list.push({ source, kind, value })
    byStat.set(stat, list)
  }

  const affinityKeyByStat: Partial<Record<StatName, keyof Affinity>> = {
    woodBoost: "wood", woodResist: "wood",
    fireBoost: "fire", fireResist: "fire",
    earthBoost: "earth", earthResist: "earth",
    metalBoost: "metal", metalResist: "metal",
    waterBoost: "water", waterResist: "water",
  }
  for (const mod of deriveAffinityElementModifiers(affinity)) {
    modifiers.push(mod)
    const affKey = affinityKeyByStat[mod.stat]
    const label = affKey ? AFFINITY_LABELS[affKey] : ""
    const score = affKey ? affinity[affKey] : 0
    pushSource(mod.stat, `先天亲和·${label}行(${fmt(score)}点)`, mod.kind, mod.value)
  }

  const activeTech = techTable.techniques.find((t) => t.id === techniques.activeTechniqueId)
  if (activeTech) {
    for (const mod of activeTech.battleModifiers ?? []) {
      modifiers.push(mod)
      pushSource(mod.stat, `心法·${activeTech.name}`, mod.kind, mod.value)
    }
    shields.push(...(activeTech.passiveShields ?? []))
  }

  const equippedWeapon = inventory.equipped.weapon ? invById.get(inventory.equipped.weapon) : null
  const weaponType = equippedWeapon?.category === "equipment" ? (equippedWeapon.weaponType ?? null) : null
  const techLoadout = queryTechniqueLoadout(techniques, tick, techTable, undefined, realm, weaponType)
  const buffs = techLoadout.buffs ?? []
  for (const buff of buffs) {
    for (const mod of buff.definition.modifiers) {
      pushSource(mod.stat, `主动增益·${buff.definition.name}`, mod.kind, mod.value * buff.stacks)
    }
  }

  for (const slot of EQUIPMENT_SLOTS) {
    const itemId = inventory.equipped[slot]
    if (!itemId) continue
    const item = invById.get(itemId)
    if (!item || item.category !== "equipment") continue
    const slotLabel = EQUIPMENT_SLOT_LABELS[slot]
    for (const mod of item.modifiers) {
      modifiers.push(mod)
      pushSource(mod.stat, `${slotLabel}·${item.name}(基础)`, mod.kind, mod.value)
    }
    for (const mod of item.implicitModifiers ?? []) {
      modifiers.push(mod)
      pushSource(mod.stat, `${slotLabel}·${item.name}(固有·${item.implicitLabel ?? "底材"})`, mod.kind, mod.value)
    }
    if (item.shields) shields.push(...item.shields)
    if (item.implicitShields) shields.push(...item.implicitShields)
  }

  let forgingResonances: readonly string[] = []
  if (extra?.forging) {
    const forgingLoadout = queryForgingLoadout(extra.forging, inventory.equipped)
    forgingResonances = forgingLoadout.resonanceLabels
    const resonanceSet = new Set(forgingResonances)
    const usedSlotModCount = forgingLoadout.slotSummaries.reduce((sum, s) => sum + s.modifiers.length, 0)
    for (const summary of forgingLoadout.slotSummaries) {
      if (!summary.baseItemId || summary.modifiers.length === 0) continue
      const slotLabel = EQUIPMENT_SLOT_LABELS[summary.slot]
      const temperText = summary.temperLevel > 0 ? `+${summary.temperLevel}` : ""
      const srcLabel = `炼器词条·${slotLabel}(${summary.rarity ?? "凡器"}${temperText})`
      for (const mod of summary.modifiers) {
        modifiers.push(mod)
        pushSource(mod.stat, srcLabel, mod.kind, mod.value)
      }
    }
    const resonanceMods = forgingLoadout.modifiers.slice(usedSlotModCount)
    const resLabel = resonanceSet.size > 0 ? `炼器共鸣·${[...resonanceSet].join("/")}` : "炼器共鸣"
    for (const mod of resonanceMods) {
      modifiers.push(mod)
      pushSource(mod.stat, resLabel, mod.kind, mod.value)
    }
  }

  let sectLabel = "散修"
  if (extra?.sect) {
    const sectLoadout = querySectLoadout(extra.sect)
    if (sectLoadout.sectName && sectLoadout.rankName) {
      sectLabel = `${sectLoadout.sectName}·${sectLoadout.rankName}`
      const srcLabel = `宗门职位·${sectLabel}`
      for (const mod of sectLoadout.modifiers) {
        modifiers.push(mod)
        pushSource(mod.stat, srcLabel, mod.kind, mod.value)
      }
      shields.push(...sectLoadout.shields)
    }
  }

  let activeBeastLabel = "未出战"
  let natalTreasureLabel = "未凝练"
  if (extra?.sanctuary) {
    const sanctuaryConfig = querySanctuaryConfig()
    const sanctuaryLoadout = querySanctuaryLoadout(extra.sanctuary, sanctuaryConfig)
    activeBeastLabel = sanctuaryLoadout.activeBeastName ?? "未出战"
    natalTreasureLabel = sanctuaryLoadout.natalTreasureLabel ?? "未凝练"

    const facilityLoadout = computeFacilityModifiersAndShields(extra.sanctuary.facilities, sanctuaryConfig)
    for (const mod of facilityLoadout.modifiers) {
      modifiers.push(mod)
      pushSource(mod.stat, "洞府设施·护山大阵", mod.kind, mod.value)
    }
    shields.push(...facilityLoadout.shields)

    if (extra.sanctuary.activeBeastId !== null) {
      const owned = extra.sanctuary.beasts[extra.sanctuary.activeBeastId]
      const beastDef = sanctuaryConfig.beasts.find((b) => b.id === extra.sanctuary?.activeBeastId)
      if (owned && beastDef) {
        const beastLoadout = computeBeastLoadout(owned, beastDef)
        const srcLabel = `洞府灵兽·${beastDef.name}(${beastLoadout.stageLabel}·${owned.level}级)`
        for (const mod of beastLoadout.modifiers) {
          modifiers.push(mod)
          pushSource(mod.stat, srcLabel, mod.kind, mod.value)
        }
        shields.push(...beastLoadout.shields)
      }
    }

    if (extra.sanctuary.natalTreasure !== null) {
      const natalLoadout = computeNatalLoadout(extra.sanctuary.natalTreasure, sanctuaryConfig)
      const srcLabel = `本命法宝·${extra.sanctuary.natalTreasure.name}(${extra.sanctuary.natalTreasure.rank}阶)`
      for (const mod of natalLoadout.modifiers) {
        modifiers.push(mod)
        pushSource(mod.stat, srcLabel, mod.kind, mod.value)
      }
      shields.push(...natalLoadout.shields)
    }
  }

  let pagodaFloor = 0
  let pagodaTitle: string | null = null
  if (extra?.pagoda) {
    pagodaFloor = extra.pagoda.highestClearedFloor
    const pagodaLoadout = queryPagodaLoadout(pagodaFloor)
    if (pagodaLoadout.activeTitle) {
      pagodaTitle = pagodaLoadout.activeTitle.name
      const srcLabel = `试炼塔道号·${pagodaTitle}`
      for (const mod of pagodaLoadout.modifiers) {
        modifiers.push(mod)
        pushSource(mod.stat, srcLabel, mod.kind, mod.value)
      }
    }
  }
  const pagodaLabel = pagodaTitle ? `第 ${pagodaFloor} 层 · ${pagodaTitle}` : `第 ${pagodaFloor} 层`

  return {
    modifiers,
    buffs,
    shields,
    activeElement: techLoadout.activeElement,
    byStat,
    deepSystemSummaries: {
      sectLabel,
      pagodaLabel,
      pagodaFloor,
      pagodaTitle,
      activeBeastLabel,
      natalTreasureLabel,
      forgingResonances,
    },
  }
}

/** 复用所有生产公式生成人物全属性详情与 Debug 实时计算拆解（零规则重复实现）。 */
export function buildPlayerCharacterDetails(input: BuildPlayerCharacterDetailsInput): PlayerCharacterDetails {
  const { character, world, cultivation, breakthrough, resources, worldProtection, techniques, inventory, tick } = input
  const realmKey = `${cultivation.stage}:${cultivation.phase ?? "根基"}`
  const realms = input.realms ?? REALM_BATTLE_STATS
  const baseStats = realms[realmKey]
  if (!baseStats) throw new RangeError(`缺少境界战斗面板：${realmKey}`)

  const { modifiers, buffs, shields, activeElement, byStat, deepSystemSummaries } = collectSourcesAndModifiers(
    character.innate.affinity,
    techniques,
    inventory,
    tick,
    realmKey,
    {
      forging: input.forging,
      sect: input.sect,
      sanctuary: input.sanctuary,
      pagoda: input.pagoda,
    },
  )
  const battleStats = deriveBattleStats(baseStats, modifiers, buffs)

  const battleDetails = {} as Record<StatName, StatDetailEntry>
  for (const stat of Object.keys(baseStats) as StatName[]) {
    const sources = byStat.get(stat) ?? []
    const flatSum = sources.filter((s) => s.kind === "flat").reduce((acc, s) => acc + s.value, 0)
    const pctSum = sources.filter((s) => s.kind === "percent").reduce((acc, s) => acc + s.value, 0)
    const baseVal = baseStats[stat]
    const finalVal = battleStats[stat]
    const isPct = PERCENT_STATS.has(stat)
    const allowNeg = ALLOW_NEGATIVE_STATS.has(stat)

    const sourceParts = sources.map((s) => {
      if (s.kind === "percent") return `${s.source}(${fmtSignedPct(s.value)})`
      return isPct ? `${s.source}(${fmtSignedPct(s.value)})` : `${s.source}(${fmtSigned(s.value)})`
    })
    const baseText = isPct ? fmtPct(baseVal) : fmt(baseVal)
    const flatText = isPct ? fmtSignedPct(flatSum) : fmtSigned(flatSum)
    const finalText = isPct ? fmtPct(finalVal) : fmt(finalVal)
    const clampFloor = stat === "maxHp" || stat === "speed" ? "min>=1" : allowNeg ? "允许负值" : "min>=0"

    const formula = allowNeg
      ? "(境界基础 + 固定加成和) × max(0, 1 + 百分比加成和)"
      : `max(${stat === "maxHp" || stat === "speed" ? 1 : 0}, (境界基础 + 固定加成和) × max(0, 1 + 百分比加成和))`
    const srcSummary = sourceParts.length > 0 ? `；来源：${sourceParts.join(" + ")}` : "；来源：仅境界基础"
    const calculation = `(${baseText} ${flatText}) × max(0, 1 ${fmtSignedPct(pctSum)}) = ${finalText}（${clampFloor}${srcSummary}）`

    battleDetails[stat] = {
      key: stat,
      label: STAT_LABELS[stat],
      displayValue: finalText,
      description: STAT_DESCRIPTIONS[stat],
      formula,
      calculation,
      sources,
    }
  }

  const critRate = Math.min(1, Math.sqrt(Math.max(0, battleStats.critical) / BATTLE_CONFIG.criticalK))
  const critRateDetail: StatDetailEntry = {
    key: "critRate",
    label: "暴击率",
    displayValue: fmtPct(critRate),
    description: "命中后触发暴击的概率，暴击伤害按暴伤倍率放大。",
    formula: `min(100%, √(max(0, 暴击) / ${BATTLE_CONFIG.criticalK}))`,
    calculation: `min(100%, √(${fmt(battleStats.critical)} / ${BATTLE_CONFIG.criticalK})) = ${fmtPct(critRate)}`,
  }

  const sampleHit = Math.min(1, 0.8 + 0.2 * Math.sqrt(battleStats.hit / (battleStats.evasion + BATTLE_CONFIG.hitK)))
  const hitFormulaDetail: StatDetailEntry = {
    key: "hitRate",
    label: "命中公式",
    displayValue: `同闪约 ${fmtPct(sampleHit)}`,
    description: "战斗攻击命中概率；与目标闪避值相对结算，保底基础命中率 80%。",
    formula: `min(100%, 80% + 20% × √(命中 / (敌闪避 + ${BATTLE_CONFIG.hitK})))`,
    calculation: `以同闪避(${fmt(battleStats.evasion)})估算：80% + 20% × √(${fmt(battleStats.hit)} / (${fmt(battleStats.evasion)} + ${BATTLE_CONFIG.hitK})) = ${fmtPct(sampleHit)}`,
  }

  const pMit = 1 - BATTLE_CONFIG.defenseK / (battleStats.physicalDefense + BATTLE_CONFIG.defenseK)
  const mMit = 1 - BATTLE_CONFIG.defenseK / (battleStats.magicalDefense + BATTLE_CONFIG.defenseK)
  const defenseMitigationDetail: StatDetailEntry = {
    key: "mitigation",
    label: "减伤参考",
    displayValue: `物${fmtPct(pMit)} / 法${fmtPct(mMit)}`,
    description: "对抗 0 穿透攻击时的等效伤害减免比例。",
    formula: `1 - ${BATTLE_CONFIG.defenseK} / (max(0, 防御 - 敌穿透) + ${BATTLE_CONFIG.defenseK})`,
    calculation: `物防减伤 = 1 - ${BATTLE_CONFIG.defenseK}/(${fmt(battleStats.physicalDefense)}+${BATTLE_CONFIG.defenseK}) = ${fmtPct(pMit)}；法防减伤 = 1 - ${BATTLE_CONFIG.defenseK}/(${fmt(battleStats.magicalDefense)}+${BATTLE_CONFIG.defenseK}) = ${fmtPct(mMit)}`,
  }

  const qiRecVal = actionQiRecovery(battleStats)
  const actionQiRecDetail: StatDetailEntry = {
    key: "actionQiRecovery",
    label: "行动实得回气",
    displayValue: String(qiRecVal),
    description: "战斗中每次轮到自身行动时实际恢复的真气量。",
    formula: "max(0, floor((基础回气 + 额外回气) × (1 + 回气效率) + 真气上限 × 回气比例))",
    calculation: `floor((${fmt(battleStats.qiRecovery)} + ${fmt(battleStats.qiRecoveryFlat)}) × (1 ${fmtSignedPct(battleStats.qiRecoveryEfficiency)}) + ${fmt(battleStats.maxQi)} × ${fmtPct(battleStats.qiRecoveryPercent)}) = ${qiRecVal}`,
  }

  const currentWorldShield = worldProtection.base * battleStats.shieldPower
  const potentialShieldBase = shields.length > 0 ? shieldBatchBase(shields, battleStats.maxHp) : 0
  const worldShieldDetail: StatDetailEntry = {
    key: "worldShield",
    label: "当前护体盾",
    displayValue: fmt(currentWorldShield),
    description: "战外可吸收带护盾标签事件伤害的护体灵盾；破盾后按季度冷却重聚。",
    formula: "战外护盾基数 × 护盾强度（同类来源取最大，跨类来源相加）",
    calculation: `${fmt(worldProtection.base)} × ${fmtPct(battleStats.shieldPower)} = ${fmt(currentWorldShield)}（满编护盾基数 ${fmt(potentialShieldBase)}，满盾 ${fmt(potentialShieldBase * battleStats.shieldPower)}）`,
  }

  const techTable = queryTechniqueTable()
  const activeTech = techTable.techniques.find((t) => t.id === techniques.activeTechniqueId)
  const worldTables = queryWorldTables()
  let cultivationEfficiencyDetail: StatDetailEntry
  if (!activeTech) {
    cultivationEfficiencyDetail = {
      key: "cultivationEfficiency",
      label: "修炼总倍率",
      displayValue: "100%",
      description: "未装备主修心法时采用中性 100% 修炼倍率，不结算五行亲和与世界灵气。",
      formula: "无主修心法 ⇒ 100%（10000 BPS）",
      calculation: "当前未选择主修心法 = 100%（上限 100%）",
    }
  } else {
    const activeSpeedBonusBps = Math.round(battleStats.cultivationSpeed * 10000)
    const breakdown = calculatePracticeEfficiency(
      {
        affinity: character.innate.affinity,
        techniqueElement: activeTech.element,
        world,
        baseSpeedCapBps: activeTech.baseSpeedCapBps,
        otherSpeedBonusBps: activeTech.cultivationSpeedBonusBps + activeSpeedBonusBps,
      },
      CULTIVATION_EFFICIENCY_CONFIG,
      worldTables,
    )
    const totalMult = breakdown.finalMultiplierBps / 10000
    const capMult = breakdown.speedCapBps / 10000
    cultivationEfficiencyDetail = {
      key: "cultivationEfficiency",
      label: "修炼总倍率",
      displayValue: `${fmtPct(totalMult)}`,
      description: `主修《${activeTech.name}》（${activeTech.element}行）时，每点修为收益的实际放大倍率；超过上限会被截断。`,
      formula: "clamp(原生倍率(100%+亲和+世界) + 心法加成 + 装备/Buff加成, 50%, 有效上限)",
      calculation: `亲和(${breakdown.affinityScore}点→${fmtSignedPct(breakdown.affinitySpeedBonusBps / 10000)}) + 世界(${world.backgroundId}/${world.qiConcentrationId}→${fmtSignedPct(breakdown.worldSpeedBonusBps / 10000)}) ⇒ 原生 ${fmtPct(breakdown.nativeMultiplierBps / 10000)}；+心法·${activeTech.name}(${fmtSignedPct(activeTech.cultivationSpeedBonusBps / 10000)}) +装备/Buff(${fmtSignedPct(activeSpeedBonusBps / 10000)}) = 未截断 ${fmtPct(breakdown.uncappedMultiplierBps / 10000)} → 实得 ${fmtPct(totalMult)}（上限 ${fmtPct(capMult)}）`,
    }
  }

  const innateAttributeDetails = ATTRIBUTE_KEYS.map((key) => ({
    key,
    label: ATTRIBUTE_LABELS[key],
    displayValue: String(character.innate.attributes[key]),
    description: ATTRIBUTE_DESCRIPTIONS[key],
    formula: "开局八字/种子生成后固定（当前境界五维加成为 0）",
    calculation: `先天基础 = ${character.innate.attributes[key]}`,
  }))

  const elementK = BATTLE_CONFIG.elementK ?? 220
  const elementMin = BATTLE_CONFIG.elementMinMultiplier ?? 0.1
  const elementalDamageDetail: StatDetailEntry = activeElement
    ? {
        key: "elementalDamage",
        label: "主修属性攻击",
        displayValue: `${activeElement}属性（强化 ${fmtSigned(battleStats[ELEMENT_BOOST_STAT[activeElement]])}）`,
        description: `无属性兵器武技与普攻的伤害属性自动跟随当前主修心法（${activeElement}行）；有属性武技固定为自身五行。`,
        formula: `属性倍率 = max(${fmtPct(elementMin)}, 1 + (攻方对应属强 - 守方对应属抗) / ${elementK})`,
        calculation: `对 0 抗目标：1 + ${fmt(battleStats[ELEMENT_BOOST_STAT[activeElement]])} / ${elementK} = ${fmtPct(Math.max(elementMin, 1 + battleStats[ELEMENT_BOOST_STAT[activeElement]] / elementK))}（自身${activeElement}抗 ${fmtSigned(battleStats[ELEMENT_RESIST_STAT[activeElement]])}）`,
      }
    : {
        key: "elementalDamage",
        label: "主修属性攻击",
        displayValue: "无属性",
        description: "未设主修心法时，无属性武技与普攻按无属性结算（倍率 100%）。",
        formula: `属性倍率 = max(${fmtPct(elementMin)}, 1 + (攻方属强 - 守方属抗) / ${elementK})`,
        calculation: "当前无主修心法 ⇒ 无属性伤害（100%）",
      }

  const affinityOrder: readonly (keyof Affinity)[] = AFFINITY_ORDER
  const affinityDetails = affinityOrder.map((key) => {
    const score = character.innate.affinity[key]
    const conv = AFFINITY_ELEMENT_CONVERSION
    const boost = Math.round((score - conv.baseline) * conv.boostPerPoint)
    const resist = Math.round((score - conv.baseline) * conv.resistPerPoint)
    return {
      key: `affinity.${key}`,
      label: `${AFFINITY_LABELS[key]}行亲和`,
      displayValue: String(score),
      description: `影响${AFFINITY_LABELS[key]}属性心法修炼速度/上限与小境界突破鉴定，并转化先天${AFFINITY_LABELS[key]}属强与属抗（低于 ${conv.baseline} 为负值）。`,
      formula: `属强 = round((亲和 - ${conv.baseline}) × ${conv.boostPerPoint})；属抗 = round((亲和 - ${conv.baseline}) × ${conv.resistPerPoint})`,
      calculation: `${score} 点 → 修炼约 ${fmtSignedPct(Math.round(score * CULTIVATION_EFFICIENCY_CONFIG.affinitySpeedBpsPerPoint) / 10000)}；先天${AFFINITY_LABELS[key]}强 ${fmtSigned(Object.is(boost, -0) ? 0 : boost)}、${AFFINITY_LABELS[key]}抗 ${fmtSigned(Object.is(resist, -0) ? 0 : resist)}`,
    }
  })

  const bonusYears = character.life.lifespanLimit - character.life.naturalLifespan
  const stageBonus = queryRealmLifespanBonus(cultivation.stage)
  const lifespanDetail: StatDetailEntry = {
    key: "lifespan",
    label: "寿元",
    displayValue: `${character.age}/${character.life.lifespanLimit} 年`,
    description: "当前年龄与寿元上限；跨大境界突破可延长寿元（筑基+60 / 金丹+120 / 元婴+240）。",
    formula: "寿元上限 = 先天寿元 + 历次大境界突破延寿",
    calculation: `${character.life.naturalLifespan} + ${bonusYears} = ${character.life.lifespanLimit} 年（当前剩余 ${Math.max(0, character.life.lifespanLimit - character.age)} 年；${cultivation.stage}境突破奖励 ${stageBonus} 年）`,
  }

  const nextExpText = breakthrough.requiredExp !== null ? ` / ${breakthrough.requiredExp}` : "（已至巅峰）"
  return {
    realmKey,
    battleStats,
    battleDetails,
    critRateDetail,
    hitFormulaDetail,
    defenseMitigationDetail,
    actionQiRecDetail,
    worldShieldDetail,
    cultivationEfficiencyDetail,
    elementalDamageDetail,
    innateAttributeDetails,
    affinityDetails,
    mainRootDetail: {
      key: "mainRoot",
      label: "主灵根",
      displayValue: formatMainRoot(character.innate.mainRootElement),
      description: "决定「老道传法」入门心法五行，也影响部分事件分支偏向。",
      formula: "取开局五行亲和中最高的一项",
      calculation: `主灵根 = ${character.innate.mainRootElement}`,
    },
    talentDetail: {
      key: "talent",
      label: "命格品级",
      displayValue: formatTalent(character.innate.innateTalent),
      description: "开局先天命格记录，当前仅作命盘展示与统计（暂无数值加成）。",
      formula: "由八字与种子抽取决定",
      calculation: `命格 = ${formatTalent(character.innate.innateTalent)}`,
    },
    lifespanDetail,
    deepSystemSummaries,
    resourceDetails: {
      hp: {
        key: "hp",
        label: "气血",
        displayValue: `${fmt(resources.气血)} / ${fmt(battleStats.maxHp)}`,
        description: "角色当前生命值，归零则立即陨落；上限随派生战斗面板同步缩放。",
        formula: "clamp(当前气血 + 变化量, 0, 气血上限)",
        calculation: `当前 ${fmt(resources.气血)} / 上限 ${fmt(battleStats.maxHp)}`,
      },
      qi: {
        key: "qi",
        label: "真气",
        displayValue: `${fmt(resources.真气)} / ${fmt(battleStats.maxQi)}`,
        description: "角色当前真气，用于施展武技与满足部分事件门槛；上限随战斗面板缩放。",
        formula: "clamp(当前真气 + 变化量, 0, 真气上限)",
        calculation: `当前 ${fmt(resources.真气)} / 上限 ${fmt(battleStats.maxQi)}`,
      },
      exp: {
        key: "exp",
        label: "累计修为",
        displayValue: `${cultivation.exp}${nextExpText}`,
        description: "用于满足小境界自动突破事件与大境界雷劫渡劫门槛。",
        formula: "实得修为 = floor(基础修为 × 修炼总倍率)",
        calculation: `当前 ${cultivation.exp}${breakthrough.requiredExp !== null ? ` / 下一门槛 ${breakthrough.requiredExp}（进度 ${Math.round((cultivation.exp / breakthrough.requiredExp) * 100)}%）` : "（已达当前最高节点）"}`,
      },
      spiritStone: {
        key: "spiritStone",
        label: "灵石",
        displayValue: String(resources.灵石),
        description: "修真界通用货币，可在坊市购药等事件中消耗，无上限。",
        formula: "max(0, 当前灵石 + 变化量)",
        calculation: `当前持有 ${resources.灵石} 枚（下限 0，无上限）`,
      },
      reputation: {
        key: "reputation",
        label: "声望",
        displayValue: String(resources.声望),
        description: "在宗门与江湖中的名声，范围 [-100, 100]，影响同道指点等事件条件。",
        formula: "clamp(当前声望 + 变化量, -100, 100)",
        calculation: `当前 ${resources.声望}（区间 -100 ～ 100）`,
      },
    },
  }
}
