import type { BattleOutcome, FighterInput } from "../battle/index.ts"

export type ExplorationStage = "炼气" | "筑基" | "金丹" | "元婴"
export type ExplorationPhase = "初期" | "中期" | "后期" | "大圆满"
export type ExplorationMonsterTier = "normal" | "elite" | "mythic_boss"

export const EXPLORATION_STAGES = ["炼气", "筑基", "金丹", "元婴"] as const satisfies readonly ExplorationStage[]
export const EXPLORATION_PHASES = ["初期", "中期", "后期", "大圆满"] as const satisfies readonly ExplorationPhase[]
export const EXPLORATION_MONSTER_TIERS = ["normal", "elite", "mythic_boss"] as const satisfies readonly ExplorationMonsterTier[]

export interface CurrencyDropEntry {
  readonly currencyId: string
  readonly chance: number
  readonly min: number
  readonly max: number
}

export interface MaterialDropEntry {
  readonly itemId: string
  readonly chance: number
  readonly min: number
  readonly max: number
}

export interface WeightedItemDrop {
  readonly itemId: string
  readonly weight: number
}

export interface EquipmentDropPool {
  readonly chance: number
  readonly pool: readonly WeightedItemDrop[]
}

export interface WeightedTechniqueDrop {
  readonly kind: "technique" | "art"
  readonly id: string
  readonly weight: number
}

/** 极低概率功法/武技掉落池（chance 必须落在 (0, 0.05]）。 */
export interface TechniqueDropPool {
  readonly chance: number
  readonly pool: readonly WeightedTechniqueDrop[]
}

export interface ExplorationMonsterDefinition {
  readonly id: string
  readonly name: string
  readonly zoneId: string
  readonly stage: ExplorationStage
  readonly phase: ExplorationPhase
  /** 面向玩家展示的境界标签（如「炼气前期」～「元婴大圆满」）。 */
  readonly realmLabel: string
  readonly description: string
  readonly expReward: number
  /** 怪物层级：默认 normal（普通妖兽），elite（精英异种），mythic_boss（秘境神话领主）。 */
  readonly tier?: ExplorationMonsterTier
  /** 文化/神话谱系标签（如「山海异兽」「仙秦古迹」「东瀛百鬼」「北欧神话」「希腊神话」「洪荒神魔」「修真诡道」）。 */
  readonly originTag?: string
  /** 战斗机制标签（如「高闪疾刺」「反伤重甲」「半血狂暴」「噬气咒术」「蓄力灭世」「灵盾回春」）。 */
  readonly mechanicTag?: string
  /** 定向追梦代表性掉落 ID（2～4 个，须存在于自身装备或功法掉落池中）。 */
  readonly signatureDrops?: readonly string[]
  /** 炼器通货直接掉落条目（缺省时不消耗额外 RNG）。 */
  readonly currencyDrops?: readonly CurrencyDropEntry[]
  readonly materialDrops: readonly MaterialDropEntry[]
  readonly equipmentDrops: EquipmentDropPool
  readonly techniqueDrops: TechniqueDropPool
  readonly fighter: FighterInput
}

export interface ExplorationZoneDefinition {
  readonly id: string
  readonly name: string
  readonly stage: ExplorationStage
  readonly description: string
}

export interface ExplorationConfig {
  readonly zones: readonly ExplorationZoneDefinition[]
  readonly monsters: readonly ExplorationMonsterDefinition[]
}

export interface ExplorationItemLoot {
  readonly itemId: string
  readonly amount: number
}

export interface ExplorationTechniqueLoot {
  readonly kind: "technique" | "art"
  readonly id: string
  readonly alreadyKnown: boolean
}

export interface ExplorationResultSummary {
  readonly monsterId: string
  readonly monsterName: string
  readonly realmLabel: string
  readonly outcome: BattleOutcome
  readonly expGained: number
  readonly items: readonly ExplorationItemLoot[]
  readonly technique: ExplorationTechniqueLoot | null
  readonly currencies?: Readonly<Record<string, number>>
}

/** 战报播放中尚未结算奖励的历练记录，支持中途存档与恢复续接。 */
export interface PendingExploration {
  readonly monsterId: string
  readonly outcome: BattleOutcome
}

export interface ExplorationState {
  readonly totalBattles: number
  readonly victories: number
  readonly pending: PendingExploration | null
  readonly lastResult: ExplorationResultSummary | null
}

export function createEmptyExplorationState(): ExplorationState {
  return Object.freeze({
    totalBattles: 0,
    victories: 0,
    pending: null,
    lastResult: null,
  })
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

export function isolateExplorationState(
  state: ExplorationState,
  monsterIds?: ReadonlySet<string>,
): ExplorationState {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new RangeError("历练存档非法")
  }
  if (!Number.isSafeInteger(state.totalBattles) || state.totalBattles < 0 ||
      !Number.isSafeInteger(state.victories) || state.victories < 0 ||
      state.victories > state.totalBattles) {
    throw new RangeError("历练统计存档非法")
  }
  if (state.pending !== null && state.pending !== undefined) {
    if (typeof state.pending.monsterId !== "string" || state.pending.monsterId.length === 0 ||
        !["victory", "defeat", "draw"].includes(state.pending.outcome)) {
      throw new RangeError("历练待结算存档非法")
    }
    if (monsterIds && !monsterIds.has(state.pending.monsterId)) {
      throw new RangeError(`历练待结算引用未知怪物：${state.pending.monsterId}`)
    }
  }
  const copy = structuredClone({
    totalBattles: state.totalBattles,
    victories: state.victories,
    pending: state.pending ?? null,
    lastResult: state.lastResult ?? null,
  })
  return freezeDeep(copy)
}
