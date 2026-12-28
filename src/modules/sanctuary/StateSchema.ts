import type { BattleElement, BattleMove, ShieldSource, StatModifier } from "../battle/index.ts"

/** 锻造/淬炼货币标识（周期产出于洞府地火丹器室）。 */
export const FORGING_CURRENCY_IDS = [
  "点灵石",
  "天工玉",
  "洗练砂",
  "崇高灵粹",
  "锁词符",
  "淬灵晶",
] as const
export type SanctuaryCurrencyId = (typeof FORGING_CURRENCY_IDS)[number]

/** 洞府四大核心设施标识（各 0～5 级）。 */
export const SANCTUARY_FACILITY_IDS = [
  "聚灵阵",
  "百草灵田",
  "地火丹器室",
  "护山大阵",
] as const
export type SanctuaryFacilityId = (typeof SANCTUARY_FACILITY_IDS)[number]
export const SANCTUARY_FACILITY_MIN_LEVEL = 0
export const SANCTUARY_FACILITY_MAX_LEVEL = 5

/** 十五只五行灵兽标识（每行三只）。 */
export const SPIRIT_BEAST_IDS = [
  "青鸾灵雀",
  "碧眼灵狐",
  "建木灵鹿",
  "赤焰火鸦",
  "离火金猊",
  "九天朱雀",
  "玄岩灵龟",
  "撼地金犀",
  "厚土麒麟",
  "庚金白虎",
  "裂空金雕",
  "太白剑灵",
  "玄冰灵蛟",
  "沧海鲲鹏",
  "九幽冥蛇",
] as const
export type SpiritBeastId = (typeof SPIRIT_BEAST_IDS)[number]

/** 灵兽四阶进化名称（1-3 幼生期 / 4-6 成长期 / 7-9 成熟期 / 10-12 化神真灵）。 */
export const SPIRIT_BEAST_STAGE_LABELS = [
  "幼生期",
  "成长期",
  "成熟期",
  "化神真灵",
] as const
export type SpiritBeastStageLabel = (typeof SPIRIT_BEAST_STAGE_LABELS)[number]
export const SPIRIT_BEAST_MIN_LEVEL = 1
export const SPIRIT_BEAST_MAX_LEVEL = 12

/** 根据灵兽等级推导进化阶位（0..3）。 */
export function resolveBeastStageIndex(level: number): number {
  if (level <= 3) return 0
  if (level <= 6) return 1
  if (level <= 9) return 2
  return 3
}

/** 八种本命法宝器型。 */
export const NATAL_TREASURE_FORMS = [
  "本命飞剑",
  "乾坤宝鼎",
  "山河大印",
  "九天灵珠",
  "阴阳宝镜",
  "噬魂魔幡",
  "万寿青莲",
  "破界神枪",
] as const
export type NatalTreasureForm = (typeof NATAL_TREASURE_FORMS)[number]

/** 本命法宝九阶品阶名称（1..9 阶）。 */
export const NATAL_TREASURE_RANK_LABELS = [
  "初凝",
  "灵胎",
  "宝光",
  "通灵",
  "化神",
  "道韵",
  "法则",
  "鸿蒙",
  "先天道宝",
] as const
export type NatalTreasureRankLabel = (typeof NATAL_TREASURE_RANK_LABELS)[number]
export const NATAL_TREASURE_MIN_RANK = 1
export const NATAL_TREASURE_MAX_RANK = 9

/** 凝练本命法宝所需最低境界节点索引（筑基:初期 = 5）。 */
export const SANCTUARY_NATAL_MIN_REALM_INDEX = 5
/** 解锁本命神通大招所需最低法宝品阶（化神 = 5）。 */
export const SANCTUARY_NATAL_ULTIMATE_MIN_RANK = 5

export const BATTLE_ELEMENT_LIST = ["木", "火", "土", "金", "水"] as const satisfies readonly BattleElement[]

export interface SanctuaryMaterialCost {
  readonly itemId: string
  readonly count: number
}

export interface SanctuaryResourceCost {
  readonly stones: number
  readonly materials: readonly SanctuaryMaterialCost[]
}

export interface SanctuarySeasonalItemYield {
  readonly itemId: string
  readonly count: number
}

export interface SanctuarySeasonalCurrencyYield {
  readonly currency: SanctuaryCurrencyId
  readonly count: number
}

export interface SanctuarySeasonalYield {
  readonly exp: number
  readonly items: readonly SanctuarySeasonalItemYield[]
  readonly currencies: readonly SanctuarySeasonalCurrencyYield[]
}

export interface SanctuaryFacilityLevelDefinition {
  readonly level: number
  readonly title: string
  readonly description: string
  readonly cost: SanctuaryResourceCost
  readonly modifiers: readonly StatModifier[]
  readonly shields: readonly ShieldSource[]
  /** 每季稳定产出的基础修为（聚灵阵主产出）。 */
  readonly seasonalExp: number
  /** 每 4 季（年度）稳定产出的材料（百草灵田主产出）。 */
  readonly annualItems: readonly SanctuarySeasonalItemYield[]
  /** 每 4 季（年度）稳定产出的锻造货币（地火丹器室主产出）。 */
  readonly annualCurrencies: readonly SanctuarySeasonalCurrencyYield[]
}

export interface SanctuaryFacilityDefinition {
  readonly id: SanctuaryFacilityId
  readonly name: string
  readonly roleTag: string
  readonly description: string
  readonly levels: readonly SanctuaryFacilityLevelDefinition[]
}

export interface SpiritBeastDefinition {
  readonly id: SpiritBeastId
  readonly name: string
  readonly element: BattleElement
  readonly archetypeTag: string
  readonly description: string
  readonly tameCost: SanctuaryResourceCost
  /** 11 项喂养消耗：索引 level - 1 表示由 level 升至 level + 1。 */
  readonly feedCosts: readonly SanctuaryResourceCost[]
  readonly baseModifiers: readonly StatModifier[]
  readonly perLevelModifiers: readonly StatModifier[]
  /** 四阶进化倍率（幼生期 / 成长期 / 成熟期 / 化神真灵）。 */
  readonly stageBonusScale: readonly [number, number, number, number]
  readonly passiveShield: ShieldSource
  readonly move: BattleMove
}

export interface NatalTreasureFormDefinition {
  readonly form: NatalTreasureForm
  readonly title: string
  readonly styleTag: string
  readonly description: string
  readonly baseModifiers: readonly StatModifier[]
  readonly perRankModifiers: readonly StatModifier[]
  readonly baseShield: ShieldSource
  /** 达 5 阶（化神）后解锁的本命神通；施展五行随法宝自身五行动态写入。 */
  readonly ultimateMove: BattleMove
}

export interface NatalTreasureElementDefinition {
  readonly element: BattleElement
  readonly prefix: string
  readonly styleTag: string
  readonly description: string
  readonly baseModifiers: readonly StatModifier[]
  readonly perRankModifiers: readonly StatModifier[]
}

export interface SanctuaryConfig {
  readonly facilities: readonly SanctuaryFacilityDefinition[]
  readonly beasts: readonly SpiritBeastDefinition[]
  readonly natalForms: readonly NatalTreasureFormDefinition[]
  readonly natalElements: readonly NatalTreasureElementDefinition[]
  readonly natalCondenseCost: SanctuaryResourceCost
  /** 8 项淬炼消耗：索引 rank - 1 表示由 rank 升至 rank + 1。 */
  readonly natalTemperCosts: readonly SanctuaryResourceCost[]
  readonly natalMinRealmIndex: number
  readonly natalUltimateMinRank: number
}

export interface OwnedSpiritBeastState {
  readonly beastId: string
  readonly level: number
  readonly stageIndex: number
}

export interface NatalTreasureState {
  readonly form: NatalTreasureForm
  readonly element: BattleElement
  readonly name: string
  readonly rank: number
}

export interface SanctuaryState {
  readonly facilities: Readonly<Record<SanctuaryFacilityId, number>>
  readonly beasts: Readonly<Record<string, OwnedSpiritBeastState>>
  readonly activeBeastId: string | null
  readonly natalTreasure: NatalTreasureState | null
  readonly seasonsCounter: number
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) {
      freezeDeep(child)
    }
    Object.freeze(value)
  }
  return value
}

export function createEmptySanctuaryState(): SanctuaryState {
  return freezeDeep({
    facilities: {
      聚灵阵: 0,
      百草灵田: 0,
      地火丹器室: 0,
      护山大阵: 0,
    },
    beasts: {},
    activeBeastId: null,
    natalTreasure: null,
    seasonsCounter: 0,
  })
}

export function isolateSanctuaryState(
  state: SanctuaryState,
  config?: SanctuaryConfig,
): SanctuaryState {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new RangeError("洞府存档非法")
  }
  if (!state.facilities || typeof state.facilities !== "object" || Array.isArray(state.facilities)) {
    throw new RangeError("洞府设施存档非法")
  }

  const facilityMap: Record<SanctuaryFacilityId, number> = {
    聚灵阵: 0,
    百草灵田: 0,
    地火丹器室: 0,
    护山大阵: 0,
  }
  for (const facilityId of SANCTUARY_FACILITY_IDS) {
    const level = state.facilities[facilityId]
    if (!Number.isSafeInteger(level) || level < SANCTUARY_FACILITY_MIN_LEVEL || level > SANCTUARY_FACILITY_MAX_LEVEL) {
      throw new RangeError(`洞府设施等级非法：${facilityId}=${String(level)}`)
    }
    facilityMap[facilityId] = level
  }

  if (!state.beasts || typeof state.beasts !== "object" || Array.isArray(state.beasts)) {
    throw new RangeError("洞府灵兽存档非法")
  }
  const knownBeastIds = config ? new Set<string>(config.beasts.map((b) => b.id)) : new Set<string>(SPIRIT_BEAST_IDS)
  const beastMap: Record<string, OwnedSpiritBeastState> = {}
  for (const [key, entry] of Object.entries(state.beasts)) {
    if (!entry || typeof entry !== "object" || entry.beastId !== key || !knownBeastIds.has(key)) {
      throw new RangeError(`洞府灵兽存档引用非法：${key}`)
    }
    if (!Number.isSafeInteger(entry.level) || entry.level < SPIRIT_BEAST_MIN_LEVEL || entry.level > SPIRIT_BEAST_MAX_LEVEL) {
      throw new RangeError(`灵兽等级非法：${key}=${String(entry.level)}`)
    }
    const expectedStage = resolveBeastStageIndex(entry.level)
    if (!Number.isSafeInteger(entry.stageIndex) || entry.stageIndex !== expectedStage) {
      throw new RangeError(`灵兽阶位与等级不匹配：${key} 等级 ${entry.level} 期望阶位 ${expectedStage}`)
    }
    beastMap[key] = {
      beastId: entry.beastId,
      level: entry.level,
      stageIndex: entry.stageIndex,
    }
  }

  const activeBeastId = state.activeBeastId ?? null
  if (activeBeastId !== null) {
    if (typeof activeBeastId !== "string" || !Object.hasOwn(beastMap, activeBeastId)) {
      throw new RangeError(`洞府出战灵兽未解锁：${String(activeBeastId)}`)
    }
  }

  let natalTreasure: NatalTreasureState | null = null
  if (state.natalTreasure !== null && state.natalTreasure !== undefined) {
    const nt = state.natalTreasure
    if (!(NATAL_TREASURE_FORMS as readonly string[]).includes(nt.form)) {
      throw new RangeError(`本命法宝器型非法：${String(nt.form)}`)
    }
    if (!(BATTLE_ELEMENT_LIST as readonly string[]).includes(nt.element)) {
      throw new RangeError(`本命法宝五行非法：${String(nt.element)}`)
    }
    if (typeof nt.name !== "string" || nt.name.trim().length === 0) {
      throw new RangeError("本命法宝名称非法")
    }
    if (!Number.isSafeInteger(nt.rank) || nt.rank < NATAL_TREASURE_MIN_RANK || nt.rank > NATAL_TREASURE_MAX_RANK) {
      throw new RangeError(`本命法宝品阶非法：${String(nt.rank)}`)
    }
    natalTreasure = {
      form: nt.form,
      element: nt.element,
      name: nt.name,
      rank: nt.rank,
    }
  }

  if (!Number.isSafeInteger(state.seasonsCounter) || state.seasonsCounter < 0) {
    throw new RangeError(`洞府季数计数非法：${String(state.seasonsCounter)}`)
  }

  return freezeDeep({
    facilities: facilityMap,
    beasts: beastMap,
    activeBeastId,
    natalTreasure,
    seasonsCounter: state.seasonsCounter,
  })
}
