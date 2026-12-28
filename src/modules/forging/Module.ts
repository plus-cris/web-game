import { emitEvent } from "../../core/index.ts"
import type { Command, GameModule, ModuleBus, Query } from "../../core/index.ts"
import { queryInventoryItem } from "../inventory/index.ts"
import type {
  EquipmentItemDefinition,
  EquipmentSlot,
  InventoryItemDefinition,
  InventoryState,
} from "../inventory/index.ts"
import { BusRandomSource, weightedPick } from "../rng/index.ts"
import type { RandomSource } from "../rng/index.ts"
import { FORGING_CONFIG } from "../../data/module/forging/index.ts"
import {
  forgingAddCurrency,
  forgingCraft,
  forgingInitialize,
  forgingSalvageDuplicate,
  forgingToggleLock,
} from "./Command.ts"
import {
  currencyChanged,
  equipmentForged,
  equipmentSalvaged,
} from "./Events.ts"
import {
  forgingLoadoutQuery,
  forgingStateQuery,
  queryForgingLoadout,
} from "./Query.ts"
import {
  createEmptyForgingState,
  FORGING_CRAFT_ACTIONS,
  FORGING_CURRENCY_IDS,
  isolateForgingState,
  MAX_TEMPER_LEVEL,
  RARITY_SLOT_LIMITS,
} from "./StateSchema.ts"
import type {
  AffixPosition,
  ForgedEquipmentImprint,
  ForgedRarity,
  ForgingConfig,
  ForgingCurrencyId,
  ForgingState,
  RolledAffix,
} from "./StateSchema.ts"
import { validateForgingConfig } from "./validateForgingConfig.ts"

export interface ForgingModuleOptions {
  readonly config?: ForgingConfig
  readonly enforceFullCoverage?: boolean
  readonly blocker?: Query<string, void, { readonly reason: string } | null>
  readonly getInventoryState?: Query<string, void, InventoryState>
  readonly consumeItem?: (itemId: string, count: number) => Command<string, unknown, unknown>
  readonly getItemDef?: (itemId: string) => InventoryItemDefinition | null
  readonly changed?: Command<string, void, void>
}

const CURRENCY_SET = new Set<string>(FORGING_CURRENCY_IDS)
const CRAFT_ACTION_SET = new Set<string>(FORGING_CRAFT_ACTIONS)

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value
}

function rollInRange(min: number, max: number, rng: RandomSource): number {
  if (min === max) return normalizeZero(min)
  if (Number.isInteger(min) && Number.isInteger(max)) {
    return normalizeZero(rng.int(min, max))
  }
  const raw = min + Math.round((max - min) * rng.next() * 1000) / 1000
  const clamped = Math.min(max, Math.max(min, raw))
  return normalizeZero(Math.round(clamped * 1000) / 1000)
}

function spendCurrencies(
  currencies: Readonly<Record<ForgingCurrencyId, number>>,
  costs: Readonly<Partial<Record<ForgingCurrencyId, number>>>,
): Record<ForgingCurrencyId, number> {
  const next: Record<ForgingCurrencyId, number> = { ...currencies }
  for (const [key, cost] of Object.entries(costs) as [ForgingCurrencyId, number | undefined][]) {
    if (!cost || cost <= 0) continue
    const owned = next[key] ?? 0
    if (owned < cost) {
      throw new RangeError(`通货不足：${key}（需要 ${cost}，当前 ${owned}）`)
    }
    next[key] = owned - cost
  }
  return next
}

function rollAffix(
  config: ForgingConfig,
  slot: EquipmentSlot,
  position: AffixPosition,
  usedGroupIds: Set<string>,
  baseItemId: string,
  forgeNo: number,
  rollIndex: number,
  rng: RandomSource,
): RolledAffix {
  const candidates = config.affixGroups.filter(
    (group) =>
      group.position === position &&
      group.allowedSlots.includes(slot) &&
      !usedGroupIds.has(group.groupId),
  )
  const pickedGroup = weightedPick(candidates, (g) => g.weight, rng)
  if (!pickedGroup) {
    throw new RangeError(
      `槽位 ${slot} 无可用${position === "prefix" ? "前缀" : "后缀"}词缀组（已用 ${usedGroupIds.size}）`,
    )
  }
  const pickedTier = weightedPick(pickedGroup.tiers, (t) => t.weight, rng)
  if (!pickedTier) {
    throw new RangeError(`词缀组 ${pickedGroup.groupId} 无可用阶级`)
  }
  usedGroupIds.add(pickedGroup.groupId)

  const uid = `${baseItemId}#${forgeNo}-${position === "prefix" ? "p" : "s"}${rollIndex}`
  const value = rollInRange(pickedTier.min, pickedTier.max, rng)
  const base: RolledAffix = {
    uid,
    groupId: pickedTier.groupId,
    name: pickedTier.name,
    position: pickedTier.position,
    tier: pickedTier.tier,
    ...(pickedTier.element !== undefined ? { element: pickedTier.element } : {}),
    stat: pickedTier.stat,
    kind: pickedTier.kind,
    value,
    min: pickedTier.min,
    max: pickedTier.max,
  }

  if (
    pickedTier.secondaryStat !== undefined &&
    pickedTier.secondaryKind !== undefined &&
    pickedTier.secondaryMin !== undefined &&
    pickedTier.secondaryMax !== undefined
  ) {
    const secondaryValue = rollInRange(pickedTier.secondaryMin, pickedTier.secondaryMax, rng)
    return {
      ...base,
      secondaryStat: pickedTier.secondaryStat,
      secondaryKind: pickedTier.secondaryKind,
      secondaryValue,
      secondaryMin: pickedTier.secondaryMin,
      secondaryMax: pickedTier.secondaryMax,
    }
  }
  return base
}

function rerollAffixValues(affix: RolledAffix, rng: RandomSource): RolledAffix {
  const value = rollInRange(affix.min, affix.max, rng)
  if (
    affix.secondaryStat !== undefined &&
    affix.secondaryKind !== undefined &&
    affix.secondaryMin !== undefined &&
    affix.secondaryMax !== undefined
  ) {
    const secondaryValue = rollInRange(affix.secondaryMin, affix.secondaryMax, rng)
    return { ...affix, value, secondaryValue }
  }
  return { ...affix, value }
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

let cachedDefaultForgingConfig: ForgingConfig | null = null

function getDefaultForgingConfig(): ForgingConfig {
  if (cachedDefaultForgingConfig !== null) return cachedDefaultForgingConfig
  const config = freezeDeep(structuredClone(FORGING_CONFIG))
  const errors = validateForgingConfig(config, { enforceFullCoverage: true })
  if (errors.length > 0) {
    throw new RangeError(`锻造配置非法：${errors.join("；")}`)
  }
  cachedDefaultForgingConfig = config
  return cachedDefaultForgingConfig
}

/**
 * Forging Module：装备词缀锻造、通货账本、锁词淬炼与富余拆解的唯一 State Owner。
 * 锻造状态按 baseItemId 铭刻，不破坏行囊堆叠模型；五行/三才共鸣在 Query 期纯派生。
 */
export class ForgingModule implements GameModule {
  private state: ForgingState | null = null
  private readonly config: ForgingConfig
  private readonly getItemDef: (itemId: string) => InventoryItemDefinition | null

  constructor(private readonly options: ForgingModuleOptions = {}) {
    const useDefault = options.config === undefined && (options.enforceFullCoverage ?? true) === true
    if (useDefault) {
      this.config = getDefaultForgingConfig()
    } else {
      this.config = structuredClone(options.config ?? FORGING_CONFIG)
      const errors = validateForgingConfig(this.config, {
        enforceFullCoverage: options.enforceFullCoverage ?? options.config === undefined,
      })
      if (errors.length > 0) {
        throw new RangeError(`锻造配置非法：${errors.join("；")}`)
      }
    }
    this.getItemDef = options.getItemDef ?? queryInventoryItem
  }

  restore(state: ForgingState): void {
    this.state = isolateForgingState(state)
  }

  getState(): ForgingState | null {
    return this.state
  }

  private requireState(): ForgingState {
    if (this.state === null) {
      throw new RangeError("Forging 尚未初始化（缺 forging.initialize 或 restore）")
    }
    return this.state
  }

  private requireUnblocked(bus: ModuleBus): void {
    const block = this.options.blocker ? bus.executeQuery(this.options.blocker) : null
    if (block) throw new RangeError(block.reason)
  }

  private requireEquipmentDef(baseItemId: string): EquipmentItemDefinition {
    const def = this.getItemDef(baseItemId)
    if (!def || def.category !== "equipment") {
      throw new RangeError(`未知或非装备底材：${baseItemId}`)
    }
    return def
  }

  private notifyChanged(bus: ModuleBus): void {
    if (this.options.changed) bus.dispatchCommand(this.options.changed)
  }

  private emitCurrencyDeltas(
    bus: ModuleBus,
    prev: Readonly<Record<ForgingCurrencyId, number>>,
    next: Readonly<Record<ForgingCurrencyId, number>>,
  ): void {
    for (const id of FORGING_CURRENCY_IDS) {
      const delta = next[id] - prev[id]
      if (delta !== 0) {
        bus.publishEvent(emitEvent(currencyChanged, { currencyId: id, delta, total: next[id] }))
      }
    }
  }

  register(bus: ModuleBus): void {
    bus.registerQuery(forgingStateQuery, () => this.requireState())
    bus.registerQuery(forgingLoadoutQuery, ({ equipped }) =>
      queryForgingLoadout(this.requireState(), equipped, this.config, this.getItemDef),
    )

    bus.registerCommand(forgingInitialize, () => {
      if (this.state !== null) {
        throw new RangeError("forging.initialize 不允许重复初始化")
      }
      this.state = createEmptyForgingState()
    })

    bus.registerCommand(forgingAddCurrency, ({ currencyId, amount }) => {
      const state = this.requireState()
      if (!CURRENCY_SET.has(currencyId)) {
        throw new RangeError(`未知锻造通货：${String(currencyId)}`)
      }
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        throw new RangeError(`增加通货数量必须为正安全整数，收到 ${amount}`)
      }
      const total = state.currencies[currencyId] + amount
      if (!Number.isSafeInteger(total)) {
        throw new RangeError(`锻造通货超出安全整数范围：${currencyId}`)
      }
      this.state = isolateForgingState({
        ...state,
        currencies: { ...state.currencies, [currencyId]: total },
      })
      bus.publishEvent(emitEvent(currencyChanged, { currencyId, delta: amount, total }))
      return { currencyId, amount, total }
    })

    bus.registerCommand(forgingToggleLock, ({ baseItemId, affixUid }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      const imprint = state.imprints[baseItemId]
      if (!imprint) {
        throw new RangeError(`装备尚未点灵锻造，无法锁词：${baseItemId}`)
      }

      if (affixUid === null) {
        if (imprint.lockedAffixUid === null) {
          return { baseItemId, lockedAffixUid: null, spent: {} }
        }
        const updatedImprint: ForgedEquipmentImprint = { ...imprint, lockedAffixUid: null }
        this.state = isolateForgingState({
          ...state,
          imprints: { ...state.imprints, [baseItemId]: updatedImprint },
        })
        bus.publishEvent(
          emitEvent(equipmentForged, {
            baseItemId,
            action: "解锁",
            rarity: updatedImprint.rarity,
            temperLevel: updatedImprint.temperLevel,
            imprint: this.state.imprints[baseItemId]!,
          }),
        )
        return { baseItemId, lockedAffixUid: null, spent: {} }
      }

      const exists =
        imprint.prefixes.some((a) => a.uid === affixUid) ||
        imprint.suffixes.some((a) => a.uid === affixUid)
      if (!exists) {
        throw new RangeError(`锁词失败，装备 ${baseItemId} 不存在词缀：${affixUid}`)
      }
      if (imprint.lockedAffixUid === affixUid) {
        return { baseItemId, lockedAffixUid: affixUid, spent: {} }
      }

      const spent: Partial<Record<ForgingCurrencyId, number>> = { 锁词符: 1 }
      const nextCurrencies = spendCurrencies(state.currencies, spent)
      const updatedImprint: ForgedEquipmentImprint = { ...imprint, lockedAffixUid: affixUid }
      this.state = isolateForgingState({
        ...state,
        currencies: nextCurrencies,
        imprints: { ...state.imprints, [baseItemId]: updatedImprint },
      })
      this.emitCurrencyDeltas(bus, state.currencies, nextCurrencies)
      bus.publishEvent(
        emitEvent(equipmentForged, {
          baseItemId,
          action: "锁词",
          rarity: updatedImprint.rarity,
          temperLevel: updatedImprint.temperLevel,
          imprint: this.state.imprints[baseItemId]!,
        }),
      )
      return { baseItemId, lockedAffixUid: affixUid, spent }
    })

    bus.registerCommand(forgingCraft, ({ baseItemId, action }) => {
      this.requireUnblocked(bus)
      if (!CRAFT_ACTION_SET.has(action)) {
        throw new RangeError(`未知锻造操作：${String(action)}`)
      }
      const state = this.requireState()
      const item = this.requireEquipmentDef(baseItemId)
      if (this.options.getInventoryState) {
        const invState = bus.executeQuery(this.options.getInventoryState)
        if ((invState.counts[baseItemId] ?? 0) < 1) {
          throw new RangeError(`尚未持有该装备底材，无法锻造：${baseItemId}`)
        }
      }

      const currentImprint = state.imprints[baseItemId] ?? null
      const forgeNo = state.totalForges + 1
      const rng = new BusRandomSource(bus)

      let spent: Partial<Record<ForgingCurrencyId, number>> = {}
      let nextCurrencies: Record<ForgingCurrencyId, number>
      let nextImprint: ForgedEquipmentImprint

      switch (action) {
        case "点灵": {
          if (currentImprint !== null) {
            throw new RangeError(`装备已完成点灵（当前为${currentImprint.rarity}），无法重复点灵：${baseItemId}`)
          }
          spent = { 点灵石: 1 }
          nextCurrencies = spendCurrencies(state.currencies, spent)
          const usedGroups = new Set<string>()
          const prefix = rollAffix(this.config, item.slot, "prefix", usedGroups, baseItemId, forgeNo, 0, rng)
          const suffix = rollAffix(this.config, item.slot, "suffix", usedGroups, baseItemId, forgeNo, 1, rng)
          nextImprint = {
            baseItemId,
            rarity: "灵器",
            prefixes: [prefix],
            suffixes: [suffix],
            lockedAffixUid: null,
            temperLevel: 0,
          }
          break
        }

        case "升华": {
          if (currentImprint === null) {
            throw new RangeError(`装备尚未点灵（凡器），请先点灵：${baseItemId}`)
          }
          if (currentImprint.rarity === "古宝") {
            throw new RangeError(`装备已达最高品质「古宝」，无法继续升华：${baseItemId}`)
          }
          const nextRarity: ForgedRarity = currentImprint.rarity === "灵器" ? "宝器" : "古宝"
          const cost = currentImprint.rarity === "灵器" ? 1 : 2
          spent = { 天工玉: cost }
          nextCurrencies = spendCurrencies(state.currencies, spent)

          const nextLimits = RARITY_SLOT_LIMITS[nextRarity]
          const canPrefix = currentImprint.prefixes.length < nextLimits.maxPrefixes
          const canSuffix = currentImprint.suffixes.length < nextLimits.maxSuffixes
          const usedGroups = new Set<string>(
            [...currentImprint.prefixes, ...currentImprint.suffixes].map((a) => a.groupId),
          )
          const prefixes = [...currentImprint.prefixes]
          const suffixes = [...currentImprint.suffixes]

          if (canPrefix || canSuffix) {
            const pickPosition: AffixPosition =
              canPrefix && canSuffix
                ? (rng.chance(0.5) ? "prefix" : "suffix")
                : (canPrefix ? "prefix" : "suffix")
            const rolled = rollAffix(this.config, item.slot, pickPosition, usedGroups, baseItemId, forgeNo, 0, rng)
            if (pickPosition === "prefix") prefixes.push(rolled)
            else suffixes.push(rolled)
          }
          nextImprint = { ...currentImprint, rarity: nextRarity, prefixes, suffixes }
          break
        }

        case "重铸": {
          if (currentImprint === null) {
            throw new RangeError(`装备尚未点灵（凡器），无法重铸：${baseItemId}`)
          }
          spent = { 洗练砂: 1 }
          nextCurrencies = spendCurrencies(state.currencies, spent)

          const lockedUid = currentImprint.lockedAffixUid
          const usedGroups = new Set<string>()
          for (const affix of [...currentImprint.prefixes, ...currentImprint.suffixes]) {
            if (affix.uid === lockedUid) usedGroups.add(affix.groupId)
          }

          let rollIdx = 0
          const prefixes: RolledAffix[] = currentImprint.prefixes.map((affix) =>
            affix.uid === lockedUid
              ? affix
              : rollAffix(this.config, item.slot, "prefix", usedGroups, baseItemId, forgeNo, rollIdx++, rng),
          )
          const suffixes: RolledAffix[] = currentImprint.suffixes.map((affix) =>
            affix.uid === lockedUid
              ? affix
              : rollAffix(this.config, item.slot, "suffix", usedGroups, baseItemId, forgeNo, rollIdx++, rng),
          )
          nextImprint = { ...currentImprint, prefixes, suffixes }
          break
        }

        case "添词": {
          if (currentImprint === null) {
            throw new RangeError(`装备尚未点灵（凡器），无法添词：${baseItemId}`)
          }
          const limits = RARITY_SLOT_LIMITS[currentImprint.rarity]
          const canPrefix = currentImprint.prefixes.length < limits.maxPrefixes
          const canSuffix = currentImprint.suffixes.length < limits.maxSuffixes
          if (!canPrefix && !canSuffix) {
            throw new RangeError(`装备「${currentImprint.rarity}」前后缀词条已满，请先升华：${baseItemId}`)
          }
          spent = { 崇高灵粹: 1 }
          nextCurrencies = spendCurrencies(state.currencies, spent)

          const pickPosition: AffixPosition =
            canPrefix && canSuffix
              ? (rng.chance(0.5) ? "prefix" : "suffix")
              : (canPrefix ? "prefix" : "suffix")
          const usedGroups = new Set<string>(
            [...currentImprint.prefixes, ...currentImprint.suffixes].map((a) => a.groupId),
          )
          const rolled = rollAffix(this.config, item.slot, pickPosition, usedGroups, baseItemId, forgeNo, 0, rng)
          nextImprint = {
            ...currentImprint,
            prefixes: pickPosition === "prefix" ? [...currentImprint.prefixes, rolled] : currentImprint.prefixes,
            suffixes: pickPosition === "suffix" ? [...currentImprint.suffixes, rolled] : currentImprint.suffixes,
          }
          break
        }

        case "神圣洗值": {
          if (currentImprint === null) {
            throw new RangeError(`装备尚未点灵（凡器），无法洗值：${baseItemId}`)
          }
          spent = { 崇高灵粹: 1 }
          nextCurrencies = spendCurrencies(state.currencies, spent)

          const lockedUid = currentImprint.lockedAffixUid
          nextImprint = {
            ...currentImprint,
            prefixes: currentImprint.prefixes.map((affix) =>
              affix.uid === lockedUid ? affix : rerollAffixValues(affix, rng),
            ),
            suffixes: currentImprint.suffixes.map((affix) =>
              affix.uid === lockedUid ? affix : rerollAffixValues(affix, rng),
            ),
          }
          break
        }

        case "淬炼": {
          if (currentImprint === null) {
            throw new RangeError(`装备尚未点灵（凡器），无法淬炼：${baseItemId}`)
          }
          if (currentImprint.temperLevel >= MAX_TEMPER_LEVEL) {
            throw new RangeError(`装备淬炼已达上限 +${MAX_TEMPER_LEVEL}：${baseItemId}`)
          }
          const crystalCost = currentImprint.temperLevel + 1
          spent = { 淬灵晶: crystalCost }
          nextCurrencies = spendCurrencies(state.currencies, spent)
          nextImprint = { ...currentImprint, temperLevel: currentImprint.temperLevel + 1 }
          break
        }
      }

      this.state = isolateForgingState({
        ...state,
        currencies: nextCurrencies,
        imprints: { ...state.imprints, [baseItemId]: nextImprint },
        totalForges: forgeNo,
      })
      const frozenImprint = this.state.imprints[baseItemId]!
      this.emitCurrencyDeltas(bus, state.currencies, nextCurrencies)
      bus.publishEvent(
        emitEvent(equipmentForged, {
          baseItemId,
          action,
          rarity: frozenImprint.rarity,
          temperLevel: frozenImprint.temperLevel,
          imprint: frozenImprint,
        }),
      )
      this.notifyChanged(bus)
      return { baseItemId, action, imprint: frozenImprint, spent }
    })

    bus.registerCommand(forgingSalvageDuplicate, ({ baseItemId, count }) => {
      this.requireUnblocked(bus)
      const state = this.requireState()
      if (!Number.isSafeInteger(count) || count <= 0) {
        throw new RangeError(`拆解数量必须为正安全整数，收到 ${count}`)
      }
      const item = this.requireEquipmentDef(baseItemId)
      if (!this.options.getInventoryState) {
        throw new RangeError("锻造模块缺少行囊状态查询端口")
      }
      if (!this.options.consumeItem) {
        throw new RangeError("锻造模块缺少行囊物品消耗端口")
      }

      const invState = bus.executeQuery(this.options.getInventoryState)
      const owned = invState.counts[baseItemId] ?? 0
      const isEquipped = Object.values(invState.equipped).includes(baseItemId)
      const available = Math.max(0, owned - (isEquipped ? 1 : 0))
      if (count > available) {
        throw new RangeError(
          `可拆解富余装备不足：${baseItemId}（持有 ${owned}${isEquipped ? "，穿戴保留 1 件" : ""}，最多可拆解 ${available}，请求 ${count}）`,
        )
      }

      const unitYield = this.config.salvageYields[item.realmTier]
      const gained: Partial<Record<ForgingCurrencyId, number>> = {}
      const nextCurrencies: Record<ForgingCurrencyId, number> = { ...state.currencies }
      for (const id of FORGING_CURRENCY_IDS) {
        const perItem = unitYield[id] ?? 0
        if (perItem <= 0) continue
        const totalGain = perItem * count
        const nextVal = nextCurrencies[id] + totalGain
        if (!Number.isSafeInteger(totalGain) || !Number.isSafeInteger(nextVal)) {
          throw new RangeError(`拆解产出通货超出安全整数范围：${id}`)
        }
        gained[id] = totalGain
        nextCurrencies[id] = nextVal
      }

      bus.dispatchCommand(this.options.consumeItem(baseItemId, count))
      this.state = isolateForgingState({
        ...state,
        currencies: nextCurrencies,
        totalSalvages: state.totalSalvages + count,
      })
      this.emitCurrencyDeltas(bus, state.currencies, nextCurrencies)
      bus.publishEvent(
        emitEvent(equipmentSalvaged, {
          baseItemId,
          count,
          realmTier: item.realmTier,
          gained,
        }),
      )
      return {
        baseItemId,
        count,
        realmTier: item.realmTier,
        gained,
      }
    })
  }
}
