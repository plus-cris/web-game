import type { BattleElement, BattleOutcome, FighterInput, ShieldSource, StatModifier } from "../battle/index.ts"

/** 八大修仙宗门规范 ID。 */
export const SECT_IDS = [
  "太虚剑宗",
  "青木长生谷",
  "离火焚天宫",
  "玄冥北溟阁",
  "厚土镇岳门",
  "万象天工宗",
  "紫霄天机观",
  "血煞修罗殿",
] as const

export type SectId = (typeof SECT_IDS)[number]

/** 六大宗门职阶（下标 0..5）。 */
export const SECT_RANKS = [
  "外门弟子",
  "内门弟子",
  "真传弟子",
  "执事长老",
  "护法峰主",
  "太上长老",
] as const

export type SectRank = (typeof SECT_RANKS)[number]

export type SectAlignment = "正道" | "中立" | "魔道"
export type SectElementKey = "wood" | "fire" | "earth" | "metal" | "water"
export type SectMissionKind = "patrol" | "alchemy" | "donation" | "bounty"
export type SectTreasuryCategory = "currency" | "material" | "consumable" | "equipment" | "beast_token"
export type SectScriptureKind = "technique" | "art"

export interface SectEntryRequirement {
  /** 最低境界节点下标（对应 CULTIVATION_CONFIG.nodes，0=凡人:根基，1=炼气:初期，...）。 */
  readonly minRealmIndex: number
  /** 最低声望要求（正道名门如紫霄天机观）。 */
  readonly minReputation?: number
  /** 最高声望上限（魔道宗门如血煞修罗殿）。 */
  readonly maxReputation?: number
  /** 先天五行亲和最低门槛。 */
  readonly minAffinity?: Readonly<Partial<Record<SectElementKey, number>>>
}

export interface SectRankDefinition {
  readonly rankIndex: number
  readonly rankName: SectRank
  /** 晋升至本职阶所需消耗的宗门贡献（外门弟子为 0）。 */
  readonly requiredContribution: number
  /** 晋升至本职阶所需最低境界节点下标。 */
  readonly requiredRealmIndex: number
  /** 每季俸禄灵石。 */
  readonly stipendStones: number
  /** 每季俸禄贡献。 */
  readonly stipendContribution: number
  /** 本职阶常驻属性加成。 */
  readonly modifiers: readonly StatModifier[]
  /** 本职阶常驻护体护盾。 */
  readonly shields: readonly ShieldSource[]
  /** 若需试炼守关方可晋升至本职阶，填写守关者 ID。 */
  readonly trialGuardianId?: string
}

export interface SectDefinition {
  readonly id: SectId
  readonly name: string
  readonly element: BattleElement
  readonly alignment: SectAlignment
  readonly specialty: string
  readonly motto: string
  readonly description: string
  readonly entry: SectEntryRequirement
  readonly ranks: readonly SectRankDefinition[]
}

export interface SectMissionDefinition {
  readonly id: string
  readonly name: string
  /** null 表示八大宗门通用的公共任务。 */
  readonly sectId: SectId | null
  readonly kind: SectMissionKind
  readonly description: string
  readonly minRankIndex: number
  readonly cooldownSeasons: number
  readonly contributionReward: number
  readonly stoneReward: number
  readonly expReward: number
  /** 丹药/材料上交任务所需物品 ID 与数量。 */
  readonly requiredItemId?: string
  readonly requiredItemCount?: number
  /** 灵石捐献任务所需灵石。 */
  readonly requiredStones?: number
  /** 悬赏讨伐任务所战敌人/守关者 ID（须存在于 config.guardians）。 */
  readonly enemyId?: string
}

export interface SectTreasuryListing {
  readonly id: string
  readonly name: string
  /** null 表示各宗门共通宝库物资。 */
  readonly sectId: SectId | null
  readonly category: SectTreasuryCategory
  readonly description: string
  readonly costContribution: number
  readonly minRankIndex: number
  readonly once?: boolean
  /** 锻造货币 ID、背包物品 ID 或灵兽种属 ID。 */
  readonly targetId: string
  readonly amount: number
}

export interface SectScriptureListing {
  readonly id: string
  readonly name: string
  readonly sectId: SectId
  readonly kind: SectScriptureKind
  /** 对应 Techniques 模块中的真实心法或武技 ID。 */
  readonly targetId: string
  readonly description: string
  readonly costContribution: number
  readonly minRankIndex: number
}

export interface SectConfig {
  readonly sects: readonly SectDefinition[]
  /** 24 名试炼守关者（8 宗 × 3 场晋升试炼），兼供悬赏任务使用。 */
  readonly guardians: Readonly<Record<string, FighterInput>>
  readonly missions: readonly SectMissionDefinition[]
  readonly treasury: readonly SectTreasuryListing[]
  readonly scriptures: readonly SectScriptureListing[]
}

export interface SectContext {
  readonly realmIndex: number
  readonly reputation?: number
  readonly affinity?: Readonly<Partial<Record<SectElementKey, number>>>
}

export interface SectPendingBattle {
  readonly kind: "mission" | "promotion"
  readonly targetId: string
  readonly enemyId: string
  readonly outcome: BattleOutcome
}

export interface SectState {
  readonly currentSectId: string | null
  readonly rankIndex: number
  readonly contribution: number
  readonly totalEarnedContribution: number
  readonly joinedSeason: number | null
  /** 任务 ID → 下次可接取的季节编号。 */
  readonly missionCooldowns: Readonly<Record<string, number>>
  /** 已兑换的一次性宝库条目 ID。 */
  readonly purchasedOnceIds: readonly string[]
  readonly pendingBattle: SectPendingBattle | null
}

export interface SectLoadoutResult {
  readonly sectId: string | null
  readonly sectName: string | null
  readonly rankName: string | null
  readonly modifiers: readonly StatModifier[]
  readonly shields: readonly ShieldSource[]
}

export interface SectPromotionResult {
  readonly status: "promoted" | "battle_started"
  readonly targetRankIndex: number
  readonly targetRankName: SectRank
  readonly guardianId?: string
  readonly outcome?: BattleOutcome
}

export interface SectMissionExecutionResult {
  readonly status: "completed" | "battle_started"
  readonly missionId: string
  readonly contributionGained: number
  readonly stonesGained: number
  readonly expGained: number
  readonly enemyId?: string
  readonly outcome?: BattleOutcome
}

export interface SectPendingSettlementResult {
  readonly kind: "mission" | "promotion"
  readonly targetId: string
  readonly enemyId: string
  readonly outcome: BattleOutcome
  readonly succeeded: boolean
  readonly contributionDelta: number
  readonly stonesGained: number
  readonly expGained: number
  readonly promotedToRankIndex?: number
  readonly promotedToRankName?: SectRank
}

export interface SectTreasuryPurchaseResult {
  readonly listingId: string
  readonly category: SectTreasuryCategory
  readonly targetId: string
  readonly amount: number
  readonly contributionSpent: number
}

export interface SectScriptureLearnResult {
  readonly listingId: string
  readonly kind: SectScriptureKind
  readonly targetId: string
  readonly alreadyKnown: boolean
  readonly contributionSpent: number
}

export interface SectSeasonStipendResult {
  readonly paid: boolean
  readonly stonesGained: number
  readonly contributionGained: number
}

export function createEmptySectState(): SectState {
  return Object.freeze({
    currentSectId: null,
    rankIndex: 0,
    contribution: 0,
    totalEarnedContribution: 0,
    joinedSeason: null,
    missionCooldowns: Object.freeze({}),
    purchasedOnceIds: Object.freeze([]),
    pendingBattle: null,
  })
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

/** 校验并深冻结宗门持久化状态，防止外部引用绕过 Owner 篡改。 */
export function isolateSectState(
  state: SectState,
  validSectIds?: ReadonlySet<string>,
  validEnemyIds?: ReadonlySet<string>,
): SectState {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new RangeError("宗门存档非法")
  }
  if (state.currentSectId !== null) {
    if (typeof state.currentSectId !== "string" || state.currentSectId.length === 0) {
      throw new RangeError("当前宗门 ID 非法")
    }
    if (validSectIds && !validSectIds.has(state.currentSectId)) {
      throw new RangeError(`存档引用未知宗门：${state.currentSectId}`)
    }
  }
  if (!Number.isSafeInteger(state.rankIndex) || state.rankIndex < 0 || state.rankIndex >= SECT_RANKS.length) {
    throw new RangeError(`宗门职阶下标非法：${String(state.rankIndex)}`)
  }
  if (state.currentSectId === null && state.rankIndex !== 0) {
    throw new RangeError("未加入宗门时职阶下标必须为 0")
  }
  if (!Number.isSafeInteger(state.contribution) || state.contribution < 0) {
    throw new RangeError(`宗门贡献非法：${String(state.contribution)}`)
  }
  if (!Number.isSafeInteger(state.totalEarnedContribution) || state.totalEarnedContribution < 0) {
    throw new RangeError(`累计宗门贡献非法：${String(state.totalEarnedContribution)}`)
  }
  if (state.joinedSeason !== null && (!Number.isSafeInteger(state.joinedSeason) || state.joinedSeason < 0)) {
    throw new RangeError(`入宗季节非法：${String(state.joinedSeason)}`)
  }
  if (!state.missionCooldowns || typeof state.missionCooldowns !== "object" || Array.isArray(state.missionCooldowns)) {
    throw new RangeError("宗门任务冷却存档非法")
  }
  const cleanCooldowns: Record<string, number> = {}
  for (const [missionId, nextSeason] of Object.entries(state.missionCooldowns)) {
    if (!missionId || !Number.isSafeInteger(nextSeason) || nextSeason < 0) {
      throw new RangeError(`任务冷却记录非法：${missionId}`)
    }
    cleanCooldowns[missionId] = nextSeason
  }
  if (!Array.isArray(state.purchasedOnceIds)) {
    throw new RangeError("已兑换唯一珍宝列表非法")
  }
  const seenOnce = new Set<string>()
  const cleanOnce: string[] = []
  for (const id of state.purchasedOnceIds) {
    if (typeof id !== "string" || id.length === 0) {
      throw new RangeError("已兑换唯一珍宝 ID 非法")
    }
    if (!seenOnce.has(id)) {
      seenOnce.add(id)
      cleanOnce.push(id)
    }
  }
  let cleanPending: SectPendingBattle | null = null
  if (state.pendingBattle !== null && state.pendingBattle !== undefined) {
    const p = state.pendingBattle
    if (
      (p.kind !== "mission" && p.kind !== "promotion") ||
      typeof p.targetId !== "string" || p.targetId.length === 0 ||
      typeof p.enemyId !== "string" || p.enemyId.length === 0 ||
      !["victory", "draw", "defeat"].includes(p.outcome)
    ) {
      throw new RangeError("宗门待结算战报存档非法")
    }
    if (validEnemyIds && !validEnemyIds.has(p.enemyId)) {
      throw new RangeError(`宗门待结算战报引用未知守关者：${p.enemyId}`)
    }
    cleanPending = {
      kind: p.kind,
      targetId: p.targetId,
      enemyId: p.enemyId,
      outcome: p.outcome,
    }
  }
  return freezeDeep({
    currentSectId: state.currentSectId,
    rankIndex: state.rankIndex,
    contribution: state.contribution,
    totalEarnedContribution: state.totalEarnedContribution,
    joinedSeason: state.joinedSeason,
    missionCooldowns: cleanCooldowns,
    purchasedOnceIds: cleanOnce,
    pendingBattle: cleanPending,
  })
}
