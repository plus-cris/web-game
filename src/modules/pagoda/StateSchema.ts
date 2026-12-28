import type { BattleOutcome, FighterInput, StatModifier } from "../battle/index.ts"

export type PagodaStage = "炼气" | "筑基" | "金丹" | "元婴"
export const PAGODA_STAGES = ["炼气", "筑基", "金丹", "元婴"] as const satisfies readonly PagodaStage[]

/** 试炼塔四级关卡定位：普通守卫 / 每5层小首领 / 每20层大首领 / 每100层百层终局首领。 */
export type PagodaBossTier = "normal" | "mini_boss" | "major_boss" | "finale_boss"

export function resolvePagodaBossTier(floor: number): PagodaBossTier {
  if (floor % 100 === 0) return "finale_boss"
  if (floor % 20 === 0) return "major_boss"
  if (floor % 5 === 0) return "mini_boss"
  return "normal"
}

/** 与 Forging 模块保持一致的六大锻造灵材 ID（跨模块以字面量校验，不反向依赖数据层）。 */
export const FORGING_CURRENCIES = [
  "点灵石",
  "天工玉",
  "洗练砂",
  "崇高灵粹",
  "锁词符",
  "淬灵晶",
] as const
export type ForgingCurrencyId = (typeof FORGING_CURRENCIES)[number]

/** 试炼塔大境界巅峰层首通解锁的稀有灵兽 ID。 */
export const PAGODA_BOSS_BEAST_UNLOCKS: Readonly<Record<number, string>> = Object.freeze({
  40: "离火金猊",
  100: "厚土麒麟",
  200: "太白剑灵",
  300: "九天朱雀",
})

/** 25 枚永久道号的解锁楼层序列。 */
export const PAGODA_DAO_TITLE_FLOORS: readonly number[] = Object.freeze([
  5, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90, 100, 115, 130, 145, 160, 180, 200, 215, 230, 245, 260, 280, 290, 300,
])

export interface PagodaItemReward {
  readonly itemId: string
  readonly amount: number
}

export interface PagodaRewardBundle {
  readonly stones: number
  readonly exp: number
  readonly currencies: Readonly<Record<string, number>>
  readonly items: readonly PagodaItemReward[]
  readonly unlockBeastId?: string
}

export interface PagodaSweepYield {
  readonly stones: number
  readonly exp: number
  readonly currencies: Readonly<Record<string, number>>
}

export interface PagodaFloorDefinition {
  readonly floor: number
  readonly stage: PagodaStage
  readonly stageLabel: string
  readonly bossTier: PagodaBossTier
  readonly isBoss: boolean
  readonly mechanicTitle?: string
  readonly tacticalHint?: string
  readonly guardianId: string
  readonly guardianName: string
  readonly description: string
  readonly firstClearRewards: PagodaRewardBundle
  readonly sweepYield: PagodaSweepYield
  readonly guardian: FighterInput
}

export interface PagodaDaoTitleDefinition {
  readonly id: string
  readonly name: string
  readonly requiredFloor: number
  readonly description: string
  readonly modifiers: readonly StatModifier[]
}

export interface PagodaConfig {
  readonly totalFloors: number
  readonly sweepCooldownSeasons: number
  readonly floors: readonly PagodaFloorDefinition[]
  readonly titles: readonly PagodaDaoTitleDefinition[]
}

export interface PagodaPending {
  readonly floor: number
  readonly guardianId: string
  readonly outcome: BattleOutcome
}

export interface PagodaChallengeSummary {
  readonly floor: number
  readonly guardianId: string
  readonly guardianName: string
  readonly stageLabel: string
  readonly outcome: BattleOutcome
  readonly isFirstClear: boolean
  readonly stonesGained: number
  readonly expGained: number
  readonly currencies: Readonly<Record<string, number>>
  readonly items: readonly PagodaItemReward[]
  readonly unlockedBeastId: string | null
  readonly unlockedTitleId: string | null
}

export interface PagodaSweepSummary {
  readonly season: number
  readonly clearedFloors: number
  readonly stonesGained: number
  readonly expGained: number
  readonly currencies: Readonly<Record<string, number>>
}

export interface PagodaState {
  readonly highestClearedFloor: number
  readonly totalChallenges: number
  readonly lastSweepSeason: number | null
  readonly pending: PagodaPending | null
  readonly lastResult: PagodaChallengeSummary | null
}

export interface PagodaLoadoutResult {
  readonly highestClearedFloor: number
  readonly activeTitle: PagodaDaoTitleDefinition | null
  readonly unlockedTitles: readonly PagodaDaoTitleDefinition[]
  readonly modifiers: readonly StatModifier[]
}

const VALID_OUTCOMES: ReadonlySet<string> = new Set(["victory", "draw", "defeat"])

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

export function createEmptyPagodaState(): PagodaState {
  return freezeDeep({
    highestClearedFloor: 0,
    totalChallenges: 0,
    lastSweepSeason: null,
    pending: null,
    lastResult: null,
  })
}

export function isolatePagodaState(
  state: PagodaState,
  options: {
    readonly totalFloors?: number
    readonly guardianByFloor?: ReadonlyMap<number, string>
  } = {},
): PagodaState {
  const totalFloors = options.totalFloors ?? 300
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new RangeError("试炼塔存档非法")
  }
  if (
    !Number.isSafeInteger(state.highestClearedFloor) ||
    state.highestClearedFloor < 0 ||
    state.highestClearedFloor > totalFloors
  ) {
    throw new RangeError(`试炼塔最高通关层数非法：${String(state.highestClearedFloor)}`)
  }
  if (!Number.isSafeInteger(state.totalChallenges) || state.totalChallenges < 0) {
    throw new RangeError(`试炼塔挑战次数非法：${String(state.totalChallenges)}`)
  }
  if (
    state.lastSweepSeason !== null &&
    state.lastSweepSeason !== undefined &&
    (!Number.isSafeInteger(state.lastSweepSeason) || state.lastSweepSeason < 0)
  ) {
    throw new RangeError(`试炼塔上次扫荡季节非法：${String(state.lastSweepSeason)}`)
  }
  if (state.pending !== null && state.pending !== undefined) {
    const { floor, guardianId, outcome } = state.pending
    if (
      !Number.isSafeInteger(floor) ||
      floor < 1 ||
      floor > totalFloors ||
      floor > state.highestClearedFloor + 1 ||
      typeof guardianId !== "string" ||
      guardianId.length === 0 ||
      !VALID_OUTCOMES.has(outcome)
    ) {
      throw new RangeError("试炼塔待结算记录非法")
    }
    if (options.guardianByFloor) {
      const expected = options.guardianByFloor.get(floor)
      if (!expected || expected !== guardianId) {
        throw new RangeError(`试炼塔待结算守卫与第 ${floor} 层不匹配：${guardianId}`)
      }
    }
  }
  const copy = structuredClone({
    highestClearedFloor: state.highestClearedFloor,
    totalChallenges: state.totalChallenges,
    lastSweepSeason: state.lastSweepSeason ?? null,
    pending: state.pending ?? null,
    lastResult: state.lastResult ?? null,
  })
  return freezeDeep(copy)
}
