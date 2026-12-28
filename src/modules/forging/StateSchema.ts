import type { BattleElement, StatModifier, StatName } from "../battle/index.ts"
import type { EquipmentSlot, ItemRealmTier } from "../inventory/index.ts"

/** 锻造六大通货（仿 PoE 通货体系）。 */
export const FORGING_CURRENCY_IDS = [
  "点灵石",
  "天工玉",
  "洗练砂",
  "崇高灵粹",
  "锁词符",
  "淬灵晶",
] as const
export type ForgingCurrencyId = (typeof FORGING_CURRENCY_IDS)[number]

/** 可锻造装备品质（未锻造底材展示为「凡器」）。 */
export const FORGED_RARITIES = ["灵器", "宝器", "古宝"] as const
export type ForgedRarity = (typeof FORGED_RARITIES)[number]
export type DisplayEquipmentRarity = "凡器" | ForgedRarity

/** 锻造六大操作。 */
export const FORGING_CRAFT_ACTIONS = [
  "点灵",
  "升华",
  "重铸",
  "添词",
  "神圣洗值",
  "淬炼",
] as const
export type ForgingCraftAction = (typeof FORGING_CRAFT_ACTIONS)[number]

/** 词缀槽位：前缀 / 后缀。 */
export const AFFIX_POSITIONS = ["prefix", "suffix"] as const
export type AffixPosition = (typeof AFFIX_POSITIONS)[number]

/** 词缀阶级：T4（凡纹）→ T3（灵纹）→ T2（玄纹）→ T1（道纹）。 */
export const AFFIX_TIERS = [4, 3, 2, 1] as const
export type AffixTier = (typeof AFFIX_TIERS)[number]

export const AFFIX_TIER_LABELS: Readonly<Record<AffixTier, string>> = Object.freeze({
  4: "凡纹",
  3: "灵纹",
  2: "玄纹",
  1: "道纹",
})

export const MAX_TEMPER_LEVEL = 10
export const TEMPER_BONUS_PER_LEVEL = 0.03

/** 各品质前后缀词条上限。 */
export const RARITY_SLOT_LIMITS: Readonly<
  Record<ForgedRarity, { readonly maxPrefixes: number; readonly maxSuffixes: number }>
> = Object.freeze({
  灵器: Object.freeze({ maxPrefixes: 1, maxSuffixes: 1 }),
  宝器: Object.freeze({ maxPrefixes: 2, maxSuffixes: 2 }),
  古宝: Object.freeze({ maxPrefixes: 3, maxSuffixes: 3 }),
})

/** 已掷出的单条词缀实例（支持双刃狂暴等副词条）。 */
export interface RolledAffix {
  readonly uid: string
  readonly groupId: string
  readonly name: string
  readonly position: AffixPosition
  readonly tier: AffixTier
  readonly element?: BattleElement
  readonly stat: StatName
  readonly kind: "flat" | "percent"
  readonly value: number
  readonly min: number
  readonly max: number
  readonly secondaryStat?: StatName
  readonly secondaryKind?: "flat" | "percent"
  readonly secondaryValue?: number
  readonly secondaryMin?: number
  readonly secondaryMax?: number
}

/** 单件装备底材上的锻造铭刻记录（以 baseItemId 为键）。 */
export interface ForgedEquipmentImprint {
  readonly baseItemId: string
  readonly rarity: ForgedRarity
  readonly prefixes: readonly RolledAffix[]
  readonly suffixes: readonly RolledAffix[]
  readonly lockedAffixUid: string | null
  readonly temperLevel: number
}

/** Forging Module 唯一持有的持久化状态。 */
export interface ForgingState {
  readonly currencies: Readonly<Record<ForgingCurrencyId, number>>
  readonly imprints: Readonly<Record<string, ForgedEquipmentImprint>>
  readonly totalForges: number
  readonly totalSalvages: number
}

/** 单条分阶词缀配置（64 组 × 4 阶 = 256 条）。 */
export interface AffixTierDefinition {
  readonly id: string
  readonly groupId: string
  readonly name: string
  readonly position: AffixPosition
  readonly tier: AffixTier
  readonly weight: number
  readonly allowedSlots: readonly EquipmentSlot[]
  readonly element?: BattleElement
  readonly stat: StatName
  readonly kind: "flat" | "percent"
  readonly min: number
  readonly max: number
  readonly secondaryStat?: StatName
  readonly secondaryKind?: "flat" | "percent"
  readonly secondaryMin?: number
  readonly secondaryMax?: number
}

/** 词缀组定义（同组共享槽位、属性类型与五行标签，内含 T4~T1 四个阶级）。 */
export interface AffixGroupDefinition {
  readonly groupId: string
  readonly baseName: string
  readonly position: AffixPosition
  readonly weight: number
  readonly allowedSlots: readonly EquipmentSlot[]
  readonly element?: BattleElement
  readonly stat: StatName
  readonly kind: "flat" | "percent"
  readonly secondaryStat?: StatName
  readonly secondaryKind?: "flat" | "percent"
  readonly description: string
  readonly tiers: readonly AffixTierDefinition[]
}

/** 锻造套装 / 五行共鸣定义（查询期纯派生，不冗余持久化）。 */
export interface ForgingResonanceDefinition {
  readonly id: string
  readonly name: string
  readonly kind: "element" | "rarity"
  readonly element?: BattleElement
  readonly requiredRarity?: ForgedRarity
  readonly requiredCount: number
  readonly description: string
  readonly modifiers: readonly StatModifier[]
}

/** 锻造系统完整可调配置表。 */
export interface ForgingConfig {
  readonly affixGroups: readonly AffixGroupDefinition[]
  readonly affixes: readonly AffixTierDefinition[]
  readonly resonances: readonly ForgingResonanceDefinition[]
  readonly salvageYields: Readonly<
    Record<ItemRealmTier, Readonly<Partial<Record<ForgingCurrencyId, number>>>>
  >
}

const CURRENCY_SET = new Set<string>(FORGING_CURRENCY_IDS)
const RARITY_SET = new Set<string>(FORGED_RARITIES)
const POSITION_SET = new Set<string>(AFFIX_POSITIONS)
const TIER_SET = new Set<number>(AFFIX_TIERS)
const ELEMENT_SET = new Set<string>(["木", "火", "土", "金", "水"])

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

export function createEmptyCurrencies(): Record<ForgingCurrencyId, number> {
  return {
    点灵石: 0,
    天工玉: 0,
    洗练砂: 0,
    崇高灵粹: 0,
    锁词符: 0,
    淬灵晶: 0,
  }
}

export function createEmptyForgingState(): ForgingState {
  return freezeDeep({
    currencies: createEmptyCurrencies(),
    imprints: {},
    totalForges: 0,
    totalSalvages: 0,
  })
}

function validateRolledAffix(affix: RolledAffix, expectedPosition: AffixPosition, label: string): RolledAffix {
  if (!affix || typeof affix !== "object" || Array.isArray(affix)) {
    throw new RangeError(`${label} 词缀结构非法`)
  }
  if (typeof affix.uid !== "string" || affix.uid.length === 0) {
    throw new RangeError(`${label} 词缀 uid 非法`)
  }
  if (typeof affix.groupId !== "string" || affix.groupId.length === 0) {
    throw new RangeError(`${label} 词缀 groupId 非法`)
  }
  if (typeof affix.name !== "string" || affix.name.length === 0) {
    throw new RangeError(`${label} 词缀名称非法`)
  }
  if (!POSITION_SET.has(affix.position) || affix.position !== expectedPosition) {
    throw new RangeError(`${label} 词缀位置非法：${String(affix.position)}`)
  }
  if (!TIER_SET.has(affix.tier)) {
    throw new RangeError(`${label} 词缀阶级非法：${String(affix.tier)}`)
  }
  if (affix.element !== undefined && !ELEMENT_SET.has(affix.element)) {
    throw new RangeError(`${label} 词缀五行非法：${String(affix.element)}`)
  }
  if (affix.kind !== "flat" && affix.kind !== "percent") {
    throw new RangeError(`${label} 词缀数值类型非法：${String(affix.kind)}`)
  }
  if (
    !Number.isFinite(affix.min) ||
    !Number.isFinite(affix.max) ||
    affix.min > affix.max ||
    !Number.isFinite(affix.value) ||
    affix.value < affix.min ||
    affix.value > affix.max
  ) {
    throw new RangeError(`${label} 词缀 ${affix.uid} 数值越界：${affix.value} ∉ [${affix.min}, ${affix.max}]`)
  }

  const hasAnySecondary =
    affix.secondaryStat !== undefined ||
    affix.secondaryKind !== undefined ||
    affix.secondaryValue !== undefined ||
    affix.secondaryMin !== undefined ||
    affix.secondaryMax !== undefined

  if (hasAnySecondary) {
    if (
      typeof affix.secondaryStat !== "string" ||
      (affix.secondaryKind !== "flat" && affix.secondaryKind !== "percent") ||
      !Number.isFinite(affix.secondaryMin) ||
      !Number.isFinite(affix.secondaryMax) ||
      affix.secondaryMin! > affix.secondaryMax! ||
      !Number.isFinite(affix.secondaryValue) ||
      affix.secondaryValue! < affix.secondaryMin! ||
      affix.secondaryValue! > affix.secondaryMax!
    ) {
      throw new RangeError(`${label} 词缀 ${affix.uid} 副词条数值非法`)
    }
    return {
      uid: affix.uid,
      groupId: affix.groupId,
      name: affix.name,
      position: affix.position,
      tier: affix.tier,
      ...(affix.element !== undefined ? { element: affix.element } : {}),
      stat: affix.stat,
      kind: affix.kind,
      value: affix.value,
      min: affix.min,
      max: affix.max,
      secondaryStat: affix.secondaryStat,
      secondaryKind: affix.secondaryKind,
      secondaryValue: affix.secondaryValue,
      secondaryMin: affix.secondaryMin,
      secondaryMax: affix.secondaryMax,
    }
  }

  return {
    uid: affix.uid,
    groupId: affix.groupId,
    name: affix.name,
    position: affix.position,
    tier: affix.tier,
    ...(affix.element !== undefined ? { element: affix.element } : {}),
    stat: affix.stat,
    kind: affix.kind,
    value: affix.value,
    min: affix.min,
    max: affix.max,
  }
}

/** 校验并深冻结锻造状态，防止外部引用绕过 Owner 修改。 */
export function isolateForgingState(state: ForgingState): ForgingState {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new RangeError("锻造存档非法")
  }
  if (!state.currencies || typeof state.currencies !== "object" || Array.isArray(state.currencies)) {
    throw new RangeError("锻造通货存档非法")
  }
  if (!state.imprints || typeof state.imprints !== "object" || Array.isArray(state.imprints)) {
    throw new RangeError("锻造铭刻存档非法")
  }
  if (!Number.isSafeInteger(state.totalForges) || state.totalForges < 0) {
    throw new RangeError(`锻造总次数非法：${String(state.totalForges)}`)
  }
  if (!Number.isSafeInteger(state.totalSalvages) || state.totalSalvages < 0) {
    throw new RangeError(`拆解总次数非法：${String(state.totalSalvages)}`)
  }

  const cleanCurrencies = createEmptyCurrencies()
  for (const [key, value] of Object.entries(state.currencies)) {
    if (!CURRENCY_SET.has(key)) {
      throw new RangeError(`锻造存档包含未知通货：${key}`)
    }
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`锻造通货数量非法：${key}=${String(value)}`)
    }
    cleanCurrencies[key as ForgingCurrencyId] = value
  }
  for (const id of FORGING_CURRENCY_IDS) {
    const val = state.currencies[id]
    if (val !== undefined && (!Number.isSafeInteger(val) || val < 0)) {
      throw new RangeError(`锻造通货数量非法：${id}=${String(val)}`)
    }
  }

  const cleanImprints: Record<string, ForgedEquipmentImprint> = {}
  for (const [itemId, imprint] of Object.entries(state.imprints)) {
    if (!itemId || !imprint || typeof imprint !== "object" || Array.isArray(imprint)) {
      throw new RangeError(`锻造铭刻条目非法：${itemId}`)
    }
    if (imprint.baseItemId !== itemId) {
      throw new RangeError(`锻造铭刻键名与底材 ID 不一致：${itemId} !== ${imprint.baseItemId}`)
    }
    if (!RARITY_SET.has(imprint.rarity)) {
      throw new RangeError(`锻造铭刻品质非法：${itemId}=${String(imprint.rarity)}`)
    }
    if (!Array.isArray(imprint.prefixes) || !Array.isArray(imprint.suffixes)) {
      throw new RangeError(`锻造铭刻词缀列表非法：${itemId}`)
    }
    const limits = RARITY_SLOT_LIMITS[imprint.rarity]
    if (imprint.prefixes.length > limits.maxPrefixes || imprint.suffixes.length > limits.maxSuffixes) {
      throw new RangeError(
        `锻造铭刻词缀数量超出「${imprint.rarity}」上限：${itemId}（前缀 ${imprint.prefixes.length}/${limits.maxPrefixes}，后缀 ${imprint.suffixes.length}/${limits.maxSuffixes}）`,
      )
    }
    if (
      !Number.isSafeInteger(imprint.temperLevel) ||
      imprint.temperLevel < 0 ||
      imprint.temperLevel > MAX_TEMPER_LEVEL
    ) {
      throw new RangeError(`锻造铭刻淬炼等级非法：${itemId}=${String(imprint.temperLevel)}`)
    }

    const prefixes = imprint.prefixes.map((a) => validateRolledAffix(a, "prefix", `${itemId} 前缀`))
    const suffixes = imprint.suffixes.map((a) => validateRolledAffix(a, "suffix", `${itemId} 后缀`))

    const uids = new Set<string>()
    const groupIds = new Set<string>()
    for (const affix of [...prefixes, ...suffixes]) {
      if (uids.has(affix.uid)) {
        throw new RangeError(`锻造铭刻存在重复词缀 uid：${itemId}/${affix.uid}`)
      }
      uids.add(affix.uid)
      if (groupIds.has(affix.groupId)) {
        throw new RangeError(`锻造铭刻存在重复词缀组：${itemId}/${affix.groupId}`)
      }
      groupIds.add(affix.groupId)
    }

    if (imprint.lockedAffixUid !== null && (typeof imprint.lockedAffixUid !== "string" || !uids.has(imprint.lockedAffixUid))) {
      throw new RangeError(`锻造铭刻锁词引用不存在：${itemId}/${String(imprint.lockedAffixUid)}`)
    }

    cleanImprints[itemId] = {
      baseItemId: itemId,
      rarity: imprint.rarity,
      prefixes,
      suffixes,
      lockedAffixUid: imprint.lockedAffixUid,
      temperLevel: imprint.temperLevel,
    }
  }

  return freezeDeep({
    currencies: cleanCurrencies,
    imprints: cleanImprints,
    totalForges: state.totalForges,
    totalSalvages: state.totalSalvages,
  })
}
