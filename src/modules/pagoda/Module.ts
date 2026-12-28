import { emitEvent } from "../../core/index.ts"
import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import type { BattleReport } from "../battle/index.ts"
import { PAGODA_CONFIG } from "../../data/module/pagoda/index.ts"
import {
  pagodaChallenge,
  pagodaInitialize,
  pagodaSettlePending,
  pagodaSweep,
} from "./Command.ts"
import {
  pagodaChallengeFailed,
  pagodaChallengeStarted,
  pagodaFloorCleared,
  pagodaSwept,
} from "./Events.ts"
import {
  pagodaLoadoutQuery,
  pagodaStateQuery,
  queryPagodaLoadout,
} from "./Query.ts"
import {
  createEmptyPagodaState,
  FORGING_CURRENCIES,
  isolatePagodaState,
} from "./StateSchema.ts"
import type {
  PagodaChallengeSummary,
  PagodaConfig,
  PagodaDaoTitleDefinition,
  PagodaFloorDefinition,
  PagodaItemReward,
  PagodaState,
  PagodaSweepSummary,
} from "./StateSchema.ts"
import { validatePagodaConfig } from "./validatePagodaConfig.ts"

export interface PagodaModuleOptions {
  readonly config?: PagodaConfig
  readonly enforceFullStructure?: boolean
  readonly blocker?: Query<string, void, { readonly reason: string } | null>
  readonly getCurrentSeason?: Query<string, void, number>
  readonly startIllusionBattle?: (guardianId: string) => Command<string, unknown, BattleReport>
  readonly addStones?: (amount: number) => Command<string, unknown, unknown>
  readonly addExp?: (baseAmount: number) => Command<string, unknown, unknown>
  readonly addCurrency?: (currencyId: string, amount: number) => Command<string, unknown, unknown>
  readonly addItem?: (itemId: string, amount: number) => Command<string, unknown, unknown>
  readonly unlockBeast?: (beastId: string) => Command<string, unknown, unknown>
  readonly changed?: Command<string, void, void>
}

function orderedCurrencyEntries(currencies: Readonly<Record<string, number>>): readonly [string, number][] {
  const rank = new Map<string, number>(FORGING_CURRENCIES.map((id, index) => [id, index]))
  return Object.entries(currencies)
    .filter(([, amount]) => amount > 0)
    .sort(([a], [b]) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999) || a.localeCompare(b))
}

function normalizeCurrencies(currencies: Readonly<Record<string, number>>): Readonly<Record<string, number>> {
  const result: Record<string, number> = {}
  for (const [id, amount] of orderedCurrencyEntries(currencies)) {
    result[id] = amount
  }
  return result
}

function extractGainedExp(returned: unknown, fallback: number): number {
  if (!Array.isArray(returned)) return fallback
  for (const entry of returned) {
    if (
      entry !== null &&
      typeof entry === "object" &&
      "type" in entry &&
      entry.type === "cultivation.gained" &&
      "amount" in entry &&
      typeof entry.amount === "number" &&
      Number.isFinite(entry.amount)
    ) {
      return entry.amount
    }
  }
  return fallback
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

interface DefaultPagodaBundle {
  readonly config: PagodaConfig
  readonly floorsByNumber: ReadonlyMap<number, PagodaFloorDefinition>
  readonly guardianByFloor: ReadonlyMap<number, string>
  readonly titleByFloor: ReadonlyMap<number, PagodaDaoTitleDefinition>
}

let cachedDefaultPagoda: DefaultPagodaBundle | null = null

function getDefaultPagodaBundle(): DefaultPagodaBundle {
  if (cachedDefaultPagoda !== null) return cachedDefaultPagoda
  const config = freezeDeep(structuredClone(PAGODA_CONFIG))
  const errors = validatePagodaConfig(config, { enforceFullStructure: true })
  if (errors.length > 0) {
    throw new RangeError(`试炼塔配置非法：${errors.join("；")}`)
  }
  cachedDefaultPagoda = Object.freeze({
    config,
    floorsByNumber: new Map(config.floors.map((floor) => [floor.floor, floor])),
    guardianByFloor: new Map(config.floors.map((floor) => [floor.floor, floor.guardianId])),
    titleByFloor: new Map(config.titles.map((title) => [title.requiredFloor, title])),
  })
  return cachedDefaultPagoda
}

/**
 * Pagoda Module：三百重试炼塔与二十五道号的唯一 State Owner。
 * 试炼塔采用元神出窍满状态非致命模拟战斗：战败不致死，战报关闭后经 pagoda.settle_pending 结算首通/重战奖励。
 */
export class PagodaModule implements GameModule {
  private state: PagodaState | null = null
  private readonly config: PagodaConfig
  private readonly floorsByNumber: ReadonlyMap<number, PagodaFloorDefinition>
  private readonly guardianByFloor: ReadonlyMap<number, string>
  private readonly titleByFloor: ReadonlyMap<number, PagodaDaoTitleDefinition>

  constructor(private readonly options: PagodaModuleOptions = {}) {
    const useDefault = options.config === undefined && (options.enforceFullStructure ?? true) === true
    if (useDefault) {
      const bundle = getDefaultPagodaBundle()
      this.config = bundle.config
      this.floorsByNumber = bundle.floorsByNumber
      this.guardianByFloor = bundle.guardianByFloor
      this.titleByFloor = bundle.titleByFloor
    } else {
      this.config = structuredClone(options.config ?? PAGODA_CONFIG)
      const errors = validatePagodaConfig(this.config, {
        enforceFullStructure: options.enforceFullStructure ?? options.config === undefined,
      })
      if (errors.length > 0) {
        throw new RangeError(`试炼塔配置非法：${errors.join("；")}`)
      }
      this.floorsByNumber = new Map(this.config.floors.map((floor) => [floor.floor, floor]))
      this.guardianByFloor = new Map(this.config.floors.map((floor) => [floor.floor, floor.guardianId]))
      this.titleByFloor = new Map(this.config.titles.map((title) => [title.requiredFloor, title]))
    }
  }

  restore(state: PagodaState): void {
    this.state = isolatePagodaState(state, {
      totalFloors: this.config.totalFloors,
      guardianByFloor: this.guardianByFloor,
    })
  }

  getState(): PagodaState | null {
    return this.state
  }

  private requireState(): PagodaState {
    if (this.state === null) {
      throw new RangeError("Pagoda 尚未初始化（缺 pagoda.initialize 或 restore）")
    }
    return this.state
  }

  private isolate(next: PagodaState): PagodaState {
    const isolated = isolatePagodaState(next, {
      totalFloors: this.config.totalFloors,
      guardianByFloor: this.guardianByFloor,
    })
    this.state = isolated
    return isolated
  }

  register(bus: ModuleBus): void {
    bus.registerQuery(pagodaStateQuery, () => this.requireState())
    bus.registerQuery(pagodaLoadoutQuery, () =>
      queryPagodaLoadout(this.requireState().highestClearedFloor, this.config),
    )

    bus.registerCommand(pagodaInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("pagoda.initialize 不允许重复初始化")
      }
      this.state = createEmptyPagodaState()
    })

    bus.registerCommand(pagodaChallenge, (payload) => {
      const state = this.requireState()
      const block = this.options.blocker ? bus.executeQuery(this.options.blocker) : null
      if (block) throw new RangeError(block.reason)
      if (state.pending !== null) {
        throw new RangeError("尚有未结算的试炼塔战报，请先完成当前挑战")
      }

      const requestedFloor = payload?.floor
      if (requestedFloor === undefined && state.highestClearedFloor >= this.config.totalFloors) {
        throw new RangeError("试炼塔已全部通关，请选择已通关楼层重战")
      }
      const targetFloor = requestedFloor ?? state.highestClearedFloor + 1
      if (
        !Number.isSafeInteger(targetFloor) ||
        targetFloor < 1 ||
        targetFloor > this.config.totalFloors
      ) {
        throw new RangeError(`非法试炼塔楼层：${String(targetFloor)}`)
      }
      if (targetFloor > state.highestClearedFloor + 1) {
        throw new RangeError(`不可跳层挑战第 ${targetFloor} 层，当前最高可挑战第 ${state.highestClearedFloor + 1} 层`)
      }

      const floorDef = this.floorsByNumber.get(targetFloor)
      if (!floorDef) {
        throw new RangeError(`试炼塔缺少第 ${targetFloor} 层配置`)
      }
      if (!this.options.startIllusionBattle) {
        throw new RangeError("试炼塔模块缺少幻境战斗启动端口")
      }

      const isFirstClear = targetFloor === state.highestClearedFloor + 1
      this.isolate({ ...state, totalChallenges: state.totalChallenges + 1 })
      bus.publishEvent(
        emitEvent(pagodaChallengeStarted, {
          floor: floorDef.floor,
          guardianId: floorDef.guardianId,
          guardianName: floorDef.guardianName,
          stageLabel: floorDef.stageLabel,
          isFirstClear,
        }),
      )

      const report = bus.dispatchCommand(this.options.startIllusionBattle(floorDef.guardianId))
      const afterStart = this.requireState()
      // 幻境战斗非致命：无论胜、平、负均记录 pending，由战报关闭后的 settle_pending 统一结算。
      this.isolate({
        ...afterStart,
        pending: {
          floor: floorDef.floor,
          guardianId: floorDef.guardianId,
          outcome: report.outcome,
        },
      })
    })

    bus.registerCommand(pagodaSettlePending, () => {
      const state = this.requireState()
      const pending = state.pending
      if (!pending) return null

      const floorDef = this.floorsByNumber.get(pending.floor)
      if (!floorDef || floorDef.guardianId !== pending.guardianId) {
        throw new RangeError(`试炼塔待结算引用非法楼层守卫：${pending.floor}/${pending.guardianId}`)
      }

      const isFirstClear = pending.outcome === "victory" && pending.floor === state.highestClearedFloor + 1
      const nextHighestFloor = isFirstClear ? pending.floor : state.highestClearedFloor
      // 先清空 pending（并在首通时推进最高层数），防止重入或异常导致重复发奖。
      this.isolate({
        ...state,
        highestClearedFloor: nextHighestFloor,
        pending: null,
      })

      if (pending.outcome !== "victory") {
        const result: PagodaChallengeSummary = {
          floor: floorDef.floor,
          guardianId: floorDef.guardianId,
          guardianName: floorDef.guardianName,
          stageLabel: floorDef.stageLabel,
          outcome: pending.outcome,
          isFirstClear: false,
          stonesGained: 0,
          expGained: 0,
          currencies: {},
          items: [],
          unlockedBeastId: null,
          unlockedTitleId: null,
        }
        this.isolate({ ...this.requireState(), lastResult: result })
        bus.publishEvent(emitEvent(pagodaChallengeFailed, { result }))
        return result
      }

      const rewardSource = isFirstClear ? floorDef.firstClearRewards : floorDef.sweepYield
      const stonesGained = rewardSource.stones
      if (stonesGained > 0 && this.options.addStones) {
        bus.dispatchCommand(this.options.addStones(stonesGained))
      }

      let expGained = rewardSource.exp
      if (rewardSource.exp > 0 && this.options.addExp) {
        const expReturned = bus.dispatchCommand(this.options.addExp(rewardSource.exp))
        expGained = extractGainedExp(expReturned, rewardSource.exp)
      }

      const currencies = normalizeCurrencies(rewardSource.currencies)
      for (const [currencyId, amount] of orderedCurrencyEntries(currencies)) {
        if (this.options.addCurrency) {
          bus.dispatchCommand(this.options.addCurrency(currencyId, amount))
        }
      }

      const items: readonly PagodaItemReward[] = isFirstClear ? floorDef.firstClearRewards.items : []
      for (const item of items) {
        if (this.options.addItem) {
          bus.dispatchCommand(this.options.addItem(item.itemId, item.amount))
        }
      }

      const unlockedBeastId = isFirstClear ? (floorDef.firstClearRewards.unlockBeastId ?? null) : null
      if (unlockedBeastId !== null && this.options.unlockBeast) {
        bus.dispatchCommand(this.options.unlockBeast(unlockedBeastId))
      }

      const unlockedTitleId = isFirstClear ? (this.titleByFloor.get(floorDef.floor)?.id ?? null) : null
      if (isFirstClear && this.options.changed) {
        bus.dispatchCommand(this.options.changed)
      }

      const result: PagodaChallengeSummary = {
        floor: floorDef.floor,
        guardianId: floorDef.guardianId,
        guardianName: floorDef.guardianName,
        stageLabel: floorDef.stageLabel,
        outcome: "victory",
        isFirstClear,
        stonesGained,
        expGained,
        currencies,
        items,
        unlockedBeastId,
        unlockedTitleId,
      }
      this.isolate({ ...this.requireState(), lastResult: result })
      bus.publishEvent(emitEvent(pagodaFloorCleared, { result }))
      return result
    })

    bus.registerCommand(pagodaSweep, () => {
      const state = this.requireState()
      const block = this.options.blocker ? bus.executeQuery(this.options.blocker) : null
      if (block) throw new RangeError(block.reason)
      if (state.pending !== null) {
        throw new RangeError("尚有未结算的试炼塔战报，无法扫荡")
      }
      if (state.highestClearedFloor < 1) {
        throw new RangeError("尚未通关任何试炼塔楼层，无法扫荡")
      }

      const currentSeason = this.options.getCurrentSeason
        ? bus.executeQuery(this.options.getCurrentSeason)
        : 0
      if (!Number.isSafeInteger(currentSeason) || currentSeason < 0) {
        throw new RangeError(`试炼塔扫荡获取当前季节非法：${String(currentSeason)}`)
      }
      if (state.lastSweepSeason !== null) {
        const elapsed = currentSeason - state.lastSweepSeason
        if (elapsed < this.config.sweepCooldownSeasons) {
          const wait = this.config.sweepCooldownSeasons - elapsed
          throw new RangeError(`扫荡冷却中，还需等待 ${wait} 个季节`)
        }
      }

      let stonesGained = 0
      let baseExp = 0
      const currencyTotals: Record<string, number> = {}
      for (let floor = 1; floor <= state.highestClearedFloor; floor++) {
        const floorDef = this.floorsByNumber.get(floor)
        if (!floorDef) {
          throw new RangeError(`试炼塔缺少第 ${floor} 层配置`)
        }
        stonesGained += floorDef.sweepYield.stones
        baseExp += floorDef.sweepYield.exp
        for (const [currencyId, amount] of Object.entries(floorDef.sweepYield.currencies)) {
          if (amount > 0) {
            currencyTotals[currencyId] = (currencyTotals[currencyId] ?? 0) + amount
          }
        }
      }
      const currencies = normalizeCurrencies(currencyTotals)

      // 先记录扫荡季节，避免重入或外部命令异常导致重复扫荡。
      this.isolate({ ...state, lastSweepSeason: currentSeason })

      if (stonesGained > 0 && this.options.addStones) {
        bus.dispatchCommand(this.options.addStones(stonesGained))
      }

      let expGained = baseExp
      if (baseExp > 0 && this.options.addExp) {
        const expReturned = bus.dispatchCommand(this.options.addExp(baseExp))
        expGained = extractGainedExp(expReturned, baseExp)
      }

      for (const [currencyId, amount] of orderedCurrencyEntries(currencies)) {
        if (this.options.addCurrency) {
          bus.dispatchCommand(this.options.addCurrency(currencyId, amount))
        }
      }

      const summary: PagodaSweepSummary = {
        season: currentSeason,
        clearedFloors: state.highestClearedFloor,
        stonesGained,
        expGained,
        currencies,
      }
      bus.publishEvent(emitEvent(pagodaSwept, summary))
      return summary
    })
  }
}
