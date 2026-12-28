import { emitEvent } from "../../core/index.ts"
import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import { SANCTUARY_CONFIG } from "../../data/module/sanctuary/index.ts"
import {
  sanctuaryAdvanceSeason,
  sanctuaryCondenseNatal,
  sanctuaryDeployBeast,
  sanctuaryFeedBeast,
  sanctuaryInitialize,
  sanctuaryTemperNatal,
  sanctuaryUnlockBeast,
  sanctuaryUpgradeFacility,
} from "./Command.ts"
import {
  sanctuaryBeastDeployed,
  sanctuaryBeastEvolved,
  sanctuaryBeastUnlocked,
  sanctuaryFacilityUpgraded,
  sanctuaryNatalCondensed,
  sanctuaryNatalTempered,
  sanctuaryPeriodicYield,
} from "./Events.ts"
import {
  computeSeasonalYield,
  querySanctuaryLoadout,
  sanctuaryLoadoutQuery,
  sanctuaryStateQuery,
} from "./Query.ts"
import {
  BATTLE_ELEMENT_LIST,
  createEmptySanctuaryState,
  isolateSanctuaryState,
  NATAL_TREASURE_MAX_RANK,
  resolveBeastStageIndex,
  SANCTUARY_FACILITY_IDS,
  SANCTUARY_FACILITY_MAX_LEVEL,
  SPIRIT_BEAST_MAX_LEVEL,
  SPIRIT_BEAST_STAGE_LABELS,
} from "./StateSchema.ts"
import type {
  NatalTreasureElementDefinition,
  NatalTreasureFormDefinition,
  NatalTreasureState,
  SanctuaryConfig,
  SanctuaryCurrencyId,
  SanctuaryFacilityDefinition,
  SanctuaryResourceCost,
  SanctuaryState,
  SpiritBeastDefinition,
} from "./StateSchema.ts"
import { validateSanctuaryConfig } from "./validateSanctuaryConfig.ts"

export interface SanctuaryModuleOptions {
  readonly config?: SanctuaryConfig
  readonly blocker?: Query<string, void, { readonly reason: string } | null>
  readonly getRealmIndex?: Query<string, void, number>
  readonly getStones?: Query<string, void, number>
  readonly getItemCount?: (itemId: string) => Query<string, unknown, number>
  readonly spendStones?: (amount: number) => Command<string, unknown, unknown>
  readonly consumeItem?: (itemId: string, amount: number) => Command<string, unknown, unknown>
  readonly addItem?: (itemId: string, amount: number) => Command<string, unknown, unknown>
  readonly addCurrency?: (currency: SanctuaryCurrencyId, amount: number) => Command<string, unknown, unknown>
  readonly addExp?: (baseAmount: number) => Command<string, unknown, unknown>
  readonly changed?: Command<string, void, void>
}

function extractGainedExp(result: unknown, fallback: number): number {
  if (!Array.isArray(result)) return fallback
  for (const entry of result) {
    if (
      typeof entry === "object" &&
      entry !== null &&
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

interface DefaultSanctuaryBundle {
  readonly config: SanctuaryConfig
  readonly facilitiesById: ReadonlyMap<string, SanctuaryFacilityDefinition>
  readonly beastsById: ReadonlyMap<string, SpiritBeastDefinition>
  readonly natalFormsById: ReadonlyMap<string, NatalTreasureFormDefinition>
  readonly natalElementsById: ReadonlyMap<string, NatalTreasureElementDefinition>
}

let cachedDefaultSanctuary: DefaultSanctuaryBundle | null = null

function getDefaultSanctuaryBundle(): DefaultSanctuaryBundle {
  if (cachedDefaultSanctuary !== null) return cachedDefaultSanctuary
  const config = freezeDeep(structuredClone(SANCTUARY_CONFIG))
  const errors = validateSanctuaryConfig(config)
  if (errors.length > 0) {
    throw new RangeError(`洞府配置非法：${errors.join("；")}`)
  }
  cachedDefaultSanctuary = Object.freeze({
    config,
    facilitiesById: new Map(config.facilities.map((f) => [f.id, f])),
    beastsById: new Map(config.beasts.map((b) => [b.id, b])),
    natalFormsById: new Map(config.natalForms.map((f) => [f.form, f])),
    natalElementsById: new Map(config.natalElements.map((e) => [e.element, e])),
  })
  return cachedDefaultSanctuary
}

/**
 * Sanctuary Module：洞府四大设施、十五只五行灵兽与本命法宝的唯一 State Owner。
 * 周期产出纯确定性推进，绝不依赖 RNG 或系统时钟。
 */
export class SanctuaryModule implements GameModule {
  private state: SanctuaryState | null = null
  private readonly config: SanctuaryConfig
  private readonly facilitiesById: ReadonlyMap<string, SanctuaryFacilityDefinition>
  private readonly beastsById: ReadonlyMap<string, SpiritBeastDefinition>
  private readonly natalFormsById: ReadonlyMap<string, NatalTreasureFormDefinition>
  private readonly natalElementsById: ReadonlyMap<string, NatalTreasureElementDefinition>

  constructor(private readonly options: SanctuaryModuleOptions = {}) {
    if (options.config === undefined) {
      const bundle = getDefaultSanctuaryBundle()
      this.config = bundle.config
      this.facilitiesById = bundle.facilitiesById
      this.beastsById = bundle.beastsById
      this.natalFormsById = bundle.natalFormsById
      this.natalElementsById = bundle.natalElementsById
    } else {
      this.config = structuredClone(options.config)
      const errors = validateSanctuaryConfig(this.config)
      if (errors.length > 0) {
        throw new RangeError(`洞府配置非法：${errors.join("；")}`)
      }
      this.facilitiesById = new Map(this.config.facilities.map((f) => [f.id, f]))
      this.beastsById = new Map(this.config.beasts.map((b) => [b.id, b]))
      this.natalFormsById = new Map(this.config.natalForms.map((f) => [f.form, f]))
      this.natalElementsById = new Map(this.config.natalElements.map((e) => [e.element, e]))
    }
  }

  restore(state: SanctuaryState): void {
    this.state = isolateSanctuaryState(state, this.config)
  }

  getState(): SanctuaryState | null {
    return this.state
  }

  private requireState(): SanctuaryState {
    if (this.state === null) {
      throw new RangeError("Sanctuary 尚未初始化（缺 sanctuary.initialize 或 restore）")
    }
    return this.state
  }

  private requireUnblocked(bus: ModuleBus): void {
    const block = this.options.blocker ? bus.executeQuery(this.options.blocker) : null
    if (block) throw new RangeError(block.reason)
  }

  private notifyChanged(bus: ModuleBus): void {
    if (this.options.changed) bus.dispatchCommand(this.options.changed)
  }

  private assertAffordable(bus: ModuleBus, cost: SanctuaryResourceCost): void {
    if (cost.stones > 0 && this.options.getStones) {
      const owned = bus.executeQuery(this.options.getStones)
      if (owned < cost.stones) {
        throw new RangeError(`灵石不足（需要 ${cost.stones}，当前 ${owned}）`)
      }
    }
    if (this.options.getItemCount) {
      for (const mat of cost.materials) {
        const owned = bus.executeQuery(this.options.getItemCount(mat.itemId))
        if (owned < mat.count) {
          throw new RangeError(`材料不足：${mat.itemId}（需要 ${mat.count}，当前 ${owned}）`)
        }
      }
    }
  }

  private payCost(bus: ModuleBus, cost: SanctuaryResourceCost): void {
    this.assertAffordable(bus, cost)
    if (cost.stones > 0 && this.options.spendStones) {
      bus.dispatchCommand(this.options.spendStones(cost.stones))
    }
    if (this.options.consumeItem) {
      for (const mat of cost.materials) {
        if (mat.count > 0) {
          bus.dispatchCommand(this.options.consumeItem(mat.itemId, mat.count))
        }
      }
    }
  }

  register(bus: ModuleBus): void {
    bus.registerQuery(sanctuaryStateQuery, () => this.requireState())
    bus.registerQuery(sanctuaryLoadoutQuery, () =>
      querySanctuaryLoadout(this.requireState(), this.config),
    )

    bus.registerCommand(sanctuaryInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("sanctuary.initialize 不允许重复初始化")
      }
      this.state = createEmptySanctuaryState()
    })

    bus.registerCommand(sanctuaryUpgradeFacility, ({ facilityId }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      if (!(SANCTUARY_FACILITY_IDS as readonly string[]).includes(facilityId)) {
        throw new RangeError(`未知洞府设施：${String(facilityId)}`)
      }
      const facilityDef = this.facilitiesById.get(facilityId)
      if (!facilityDef) throw new RangeError(`未知洞府设施定义：${facilityId}`)
      const previousLevel = state.facilities[facilityId]
      if (previousLevel >= SANCTUARY_FACILITY_MAX_LEVEL) {
        throw new RangeError(`洞府设施「${facilityId}」已达最高等级（${SANCTUARY_FACILITY_MAX_LEVEL} 级）`)
      }
      const nextLevelDef = facilityDef.levels[previousLevel]
      if (!nextLevelDef) {
        throw new RangeError(`洞府设施「${facilityId}」缺少第 ${previousLevel + 1} 级配置`)
      }
      this.payCost(bus, nextLevelDef.cost)
      const level = nextLevelDef.level
      this.state = isolateSanctuaryState(
        {
          ...state,
          facilities: {
            ...state.facilities,
            [facilityId]: level,
          },
        },
        this.config,
      )
      bus.publishEvent(
        emitEvent(sanctuaryFacilityUpgraded, { facilityId, previousLevel, level }),
      )
      this.notifyChanged(bus)
      return { facilityId, previousLevel, level }
    })

    bus.registerCommand(sanctuaryUnlockBeast, ({ beastId, free = false }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      const beastDef = this.beastsById.get(beastId)
      if (!beastDef) {
        throw new RangeError(`未知灵兽：${beastId}`)
      }
      if (Object.hasOwn(state.beasts, beastId)) {
        throw new RangeError(`灵兽已收服：${beastId}`)
      }
      if (!free) {
        this.payCost(bus, beastDef.tameCost)
      }
      this.state = isolateSanctuaryState(
        {
          ...state,
          beasts: {
            ...state.beasts,
            [beastId]: {
              beastId,
              level: 1,
              stageIndex: resolveBeastStageIndex(1),
            },
          },
        },
        this.config,
      )
      bus.publishEvent(emitEvent(sanctuaryBeastUnlocked, { beastId, free }))
      return { beastId, free }
    })

    bus.registerCommand(sanctuaryFeedBeast, ({ beastId }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      const beastDef = this.beastsById.get(beastId)
      if (!beastDef) {
        throw new RangeError(`未知灵兽：${beastId}`)
      }
      const owned = state.beasts[beastId]
      if (!owned) {
        throw new RangeError(`尚未收服灵兽：${beastId}`)
      }
      if (owned.level >= SPIRIT_BEAST_MAX_LEVEL) {
        throw new RangeError(`灵兽「${beastId}」已达满级（${SPIRIT_BEAST_MAX_LEVEL} 级）`)
      }
      const cost = beastDef.feedCosts[owned.level - 1]
      if (!cost) {
        throw new RangeError(`灵兽「${beastId}」缺少 ${owned.level} -> ${owned.level + 1} 喂养配置`)
      }
      this.payCost(bus, cost)
      const level = owned.level + 1
      const previousStageIndex = owned.stageIndex
      const stageIndex = resolveBeastStageIndex(level)
      const evolved = stageIndex > previousStageIndex
      this.state = isolateSanctuaryState(
        {
          ...state,
          beasts: {
            ...state.beasts,
            [beastId]: {
              beastId,
              level,
              stageIndex,
            },
          },
        },
        this.config,
      )
      if (evolved) {
        const stageLabel = SPIRIT_BEAST_STAGE_LABELS[stageIndex] ?? "化神真灵"
        bus.publishEvent(
          emitEvent(sanctuaryBeastEvolved, {
            beastId,
            level,
            previousStageIndex,
            stageIndex,
            stageLabel,
          }),
        )
      }
      if (state.activeBeastId === beastId) {
        this.notifyChanged(bus)
      }
      return { beastId, level, stageIndex, evolved }
    })

    bus.registerCommand(sanctuaryDeployBeast, ({ beastId }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      if (beastId !== null && !Object.hasOwn(state.beasts, beastId)) {
        throw new RangeError(`无法出战未收服的灵兽：${beastId}`)
      }
      const previousBeastId = state.activeBeastId
      if (previousBeastId === beastId) {
        return { activeBeastId: beastId }
      }
      this.state = isolateSanctuaryState(
        {
          ...state,
          activeBeastId: beastId,
        },
        this.config,
      )
      bus.publishEvent(
        emitEvent(sanctuaryBeastDeployed, { previousBeastId, beastId }),
      )
      this.notifyChanged(bus)
      return { activeBeastId: beastId }
    })

    bus.registerCommand(sanctuaryCondenseNatal, ({ form, element }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      if (state.natalTreasure !== null) {
        throw new RangeError(`已凝练本命法宝「${state.natalTreasure.name}」，请改用淬炼升阶`)
      }
      if (this.options.getRealmIndex) {
        const realmIndex = bus.executeQuery(this.options.getRealmIndex)
        if (realmIndex < this.config.natalMinRealmIndex) {
          throw new RangeError("凝练本命法宝需达到筑基期及以上境界")
        }
      }
      const formDef = this.natalFormsById.get(form)
      if (!formDef) {
        throw new RangeError(`未知本命法宝器型：${String(form)}`)
      }
      if (!(BATTLE_ELEMENT_LIST as readonly string[]).includes(element)) {
        throw new RangeError(`未知本命法宝五行：${String(element)}`)
      }
      const elementDef = this.natalElementsById.get(element)
      if (!elementDef) {
        throw new RangeError(`未知本命法宝五行定义：${element}`)
      }
      this.payCost(bus, this.config.natalCondenseCost)
      const natalTreasure: NatalTreasureState = {
        form,
        element,
        name: `${elementDef.prefix}${form}`,
        rank: 1,
      }
      this.state = isolateSanctuaryState(
        {
          ...state,
          natalTreasure,
        },
        this.config,
      )
      bus.publishEvent(emitEvent(sanctuaryNatalCondensed, natalTreasure))
      this.notifyChanged(bus)
      return { natalTreasure: this.requireState().natalTreasure! }
    })

    bus.registerCommand(sanctuaryTemperNatal, () => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      const current = state.natalTreasure
      if (current === null) {
        throw new RangeError("尚未凝练本命法宝，无法淬炼")
      }
      if (current.rank >= NATAL_TREASURE_MAX_RANK) {
        throw new RangeError(`本命法宝「${current.name}」已达先天道宝九阶巅峰`)
      }
      const cost = this.config.natalTemperCosts[current.rank - 1]
      if (!cost) {
        throw new RangeError(`缺少本命法宝 ${current.rank} -> ${current.rank + 1} 淬炼配置`)
      }
      this.payCost(bus, cost)
      const previousRank = current.rank
      const rank = previousRank + 1
      const unlockedUltimate =
        previousRank < this.config.natalUltimateMinRank &&
        rank >= this.config.natalUltimateMinRank
      const nextNatal: NatalTreasureState = {
        ...current,
        rank,
      }
      this.state = isolateSanctuaryState(
        {
          ...state,
          natalTreasure: nextNatal,
        },
        this.config,
      )
      bus.publishEvent(
        emitEvent(sanctuaryNatalTempered, {
          form: nextNatal.form,
          element: nextNatal.element,
          name: nextNatal.name,
          previousRank,
          rank,
          unlockedUltimate,
        }),
      )
      this.notifyChanged(bus)
      return { natalTreasure: this.requireState().natalTreasure!, unlockedUltimate }
    })

    bus.registerCommand(sanctuaryAdvanceSeason, () => {
      const state = this.requireState()
      const nextSeason = state.seasonsCounter + 1
      const seasonal = computeSeasonalYield(state.facilities, nextSeason, this.config)

      this.state = isolateSanctuaryState(
        {
          ...state,
          seasonsCounter: nextSeason,
        },
        this.config,
      )

      let expGained = seasonal.exp
      if (seasonal.exp > 0 && this.options.addExp) {
        const result = bus.dispatchCommand(this.options.addExp(seasonal.exp))
        expGained = extractGainedExp(result, seasonal.exp)
      }
      if (this.options.addItem) {
        for (const item of seasonal.items) {
          bus.dispatchCommand(this.options.addItem(item.itemId, item.count))
        }
      }
      if (this.options.addCurrency) {
        for (const curr of seasonal.currencies) {
          bus.dispatchCommand(this.options.addCurrency(curr.currency, curr.count))
        }
      }

      if (expGained > 0 || seasonal.items.length > 0 || seasonal.currencies.length > 0) {
        bus.publishEvent(
          emitEvent(sanctuaryPeriodicYield, {
            season: nextSeason,
            exp: expGained,
            items: seasonal.items,
            currencies: seasonal.currencies,
          }),
        )
      }

      return {
        season: nextSeason,
        expGained,
        items: seasonal.items,
        currencies: seasonal.currencies,
      }
    })
  }
}
