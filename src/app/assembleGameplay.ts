import { ENEMY_TEMPLATES, TRIBULATION_ENEMIES } from "../data/module/battle/index.ts"
import { breakthroughPreviewQuery, cultivationAdd, cultivationBreakthroughFailed, cultivationModifiersQuery, cultivationPhaseAdvanced, cultivationStageAdvanced } from "../modules/cultivation/index.ts"
import { registerBattleRuntime, resourceBattleContext, gameplayBlocker, playerBattleStatsQuery, resolveEncounter, resolveIllusionEncounter } from "./BattleRuntime.ts"
import type { BattleRuntimeOptions } from "./BattleRuntime.ts"
import { battleStateQuery } from "../modules/battle/index.ts"
import type { BattleState, FighterInput, WeaponType } from "../modules/battle/index.ts"
import { resourcesApplyChange, resourcesRestorePercent, resourcesSynchronize, worldProtectionQuery, resourceCapsQuery } from "../modules/resources/index.ts"
import type { WorldProtectionState, ResourcesConfig } from "../modules/resources/index.ts"
import { techniquesAdvance, techniquesLearn, techniquesLearnArt, techniquesPruneIncompatibleArts } from "../modules/techniques/index.ts"
import { elapsedSeasons, seasonAdvanced, tickCompleted, tickInterrupted } from "../core/index.ts"
import { registerLifeEffectCommand } from "./LifeEffectCommand.ts"
import { applyLifeEffect } from "./LifeEffectCommand.ts"
import { defineCommand, defineQuery, issueCommand, runQuery } from "../core/index.ts"
import type { ModuleBus } from "../core/index.ts"
import { characterExtendLifespan, characterSnapshotQuery, queryRealmLifespanBonus } from "../modules/character/index.ts"
import { queryWorldTables, worldStateQuery } from "../modules/world/index.ts"
import { currentTimeQuery } from "../core/index.ts"
import { ResourcesModule, resourcesInitialize, resourcesStateQuery } from "../modules/resources/index.ts"
import type { ResourcesModuleOptions, ResourcesState } from "../modules/resources/index.ts"
import { TechniquesModule, techniquesInitialize, techniquesStateQuery } from "../modules/techniques/index.ts"
import type { TechniqueState } from "../modules/techniques/index.ts"
import { InventoryModule, equipmentChanged, inventoryAddItem, inventoryConsumeItem, inventoryInitialize, inventoryLoadoutQuery, inventoryStateQuery, queryInventoryItem } from "../modules/inventory/index.ts"
import type { InventoryState } from "../modules/inventory/index.ts"
import { ExplorationModule, explorationInitialize, explorationStateQuery, queryExplorationMonsters } from "../modules/exploration/index.ts"
import type { ExplorationState } from "../modules/exploration/index.ts"
import { ForgingModule, FORGING_CURRENCY_IDS, forgingAddCurrency, forgingInitialize, forgingStateQuery } from "../modules/forging/index.ts"
import type { ForgingCurrencyId, ForgingState } from "../modules/forging/index.ts"
import { SectModule, querySectGuardianFighters, sectAdvanceSeason, sectInitialize, sectStateQuery } from "../modules/sect/index.ts"
import type { SectContext, SectState } from "../modules/sect/index.ts"
import { SanctuaryModule, sanctuaryAdvanceSeason, sanctuaryInitialize, sanctuaryStateQuery, sanctuaryUnlockBeast } from "../modules/sanctuary/index.ts"
import type { SanctuaryState } from "../modules/sanctuary/index.ts"
import { PagodaModule, pagodaInitialize, pagodaStateQuery, queryPagodaGuardians } from "../modules/pagoda/index.ts"
import type { PagodaState } from "../modules/pagoda/index.ts"
import { CultivationModule, cultivationInitialize, cultivationStateQuery, queryCultivationConfig } from "../modules/cultivation/index.ts"
import type { CultivationModuleOptions, CultivationExternalContext, CultivationState } from "../modules/cultivation/index.ts"
import { FlagsModule, flagsSet, flagsStateQuery } from "../modules/flags/index.ts"
import type { FlagsState } from "../modules/flags/index.ts"
import { LifeEventsModule, lifeEventsStateQuery, lifeEventsTriggerTerminal } from "../modules/life-events/index.ts"
import type { LifeEventExternalContext, LifeEventPoolDefinition, EventHistoryState } from "../modules/life-events/index.ts"

export interface GameplayState {
  readonly battle?: BattleState
  readonly worldProtection?: WorldProtectionState
  readonly resourceCaps?: ResourcesConfig
  readonly resources: ResourcesState
  readonly techniques: TechniqueState
  readonly inventory?: InventoryState
  readonly exploration?: ExplorationState
  readonly forging?: ForgingState
  readonly sect?: SectState
  readonly sanctuary?: SanctuaryState
  readonly pagoda?: PagodaState
  readonly cultivation: CultivationState
  readonly flags: FlagsState
  readonly eventHistory: EventHistoryState
}

export interface GameplayOptions {
  readonly battle?: BattleRuntimeOptions
  readonly pools?: readonly LifeEventPoolDefinition[]
  readonly resources?: ResourcesModuleOptions["config"]
  readonly cultivation?: Omit<CultivationModuleOptions, "context">
}

const cultivationContext = defineQuery<"app.cultivation_context", void, CultivationExternalContext>("app.cultivation_context")
const eventContext = defineQuery<"app.life_event_context", void, LifeEventExternalContext>("app.life_event_context")
const aliveQuery = defineQuery<"app.character_alive", void, boolean>("app.character_alive")
const seasonNumberQuery = defineQuery<"app.current_season", void, number>("app.current_season")
const realmIndexQuery = defineQuery<"app.realm_index", void, number>("app.realm_index")
const stonesQuery = defineQuery<"app.spirit_stones", void, number>("app.spirit_stones")
const itemCountQuery = defineQuery<"app.item_count", string, number>("app.item_count")
const sectContextQuery = defineQuery<"app.sect_context", void, SectContext>("app.sect_context")

const appAddStones = defineCommand<"app.add_stones", { readonly amount: number }, void>("app.add_stones")
const appSpendStones = defineCommand<"app.spend_stones", { readonly amount: number }, boolean>("app.spend_stones")
const appConsumeItemBool = defineCommand<"app.consume_item_bool", { readonly itemId: string; readonly amount: number }, boolean>("app.consume_item_bool")
const appAddForgingCurrency = defineCommand<"app.add_forging_currency", { readonly currencyId: string; readonly amount: number }, void>("app.add_forging_currency")
const appUnlockBeastFree = defineCommand<"app.unlock_beast_free", { readonly beastId: string }, void>("app.unlock_beast_free")

const FORGING_CURRENCY_SET = new Set<string>(FORGING_CURRENCY_IDS)

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

interface DefaultEnemyBundle {
  readonly mergedEnemies: Readonly<Record<string, FighterInput>>
  readonly lifeEventEnemyIds: ReadonlySet<string>
}

let cachedDefaultEnemies: DefaultEnemyBundle | null = null

function getDefaultEnemyBundle(): DefaultEnemyBundle {
  if (cachedDefaultEnemies !== null) return cachedDefaultEnemies
  const lifeEventEnemies = structuredClone(ENEMY_TEMPLATES)
  const tribulationFighters: Record<string, FighterInput> = {}
  for (const [id, fighter] of Object.entries(TRIBULATION_ENEMIES)) {
    tribulationFighters[id] = structuredClone(fighter)
  }
  const explorationFighters: Record<string, FighterInput> = {}
  for (const monster of queryExplorationMonsters()) {
    explorationFighters[monster.id] = structuredClone(monster.fighter)
  }
  const sectGuardianFighters: Record<string, FighterInput> = {}
  for (const [id, fighter] of Object.entries(querySectGuardianFighters())) {
    sectGuardianFighters[id] = structuredClone(fighter)
  }
  const pagodaGuardianFighters: Record<string, FighterInput> = {}
  for (const fighter of queryPagodaGuardians()) {
    pagodaGuardianFighters[fighter.id] = structuredClone(fighter)
  }
  const mergedEnemies = freezeDeep<Record<string, FighterInput>>({
    ...explorationFighters,
    ...sectGuardianFighters,
    ...pagodaGuardianFighters,
    ...tribulationFighters,
    ...lifeEventEnemies,
  })
  cachedDefaultEnemies = Object.freeze({
    mergedEnemies,
    lifeEventEnemyIds: new Set(Object.keys(ENEMY_TEMPLATES)),
  })
  return cachedDefaultEnemies
}

function isForgingCurrencyId(value: string): value is ForgingCurrencyId {
  return FORGING_CURRENCY_SET.has(value)
}


/** 只连接公开 API；不计算资格、倍率、截断或死亡规则。Character / World / RNG 须先注册。 */
export function assembleGameplay(bus: ModuleBus, options: GameplayOptions, restore?: GameplayState) {
  const character = () => {
    const state = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
    if (state === null) throw new RangeError("角色尚未初始化")
    return state
  }
  let mergedEnemies: Readonly<Record<string, FighterInput>>
  let lifeEventEnemyIds: ReadonlySet<string>
  if (options.battle?.enemies === undefined) {
    const bundle = getDefaultEnemyBundle()
    mergedEnemies = bundle.mergedEnemies
    lifeEventEnemyIds = bundle.lifeEventEnemyIds
  } else {
    const lifeEventEnemies = structuredClone(options.battle.enemies)
    const tribulationFighters: Record<string, FighterInput> = {}
    for (const [id, fighter] of Object.entries(TRIBULATION_ENEMIES)) {
      tribulationFighters[id] = structuredClone(fighter)
    }
    const explorationFighters: Record<string, FighterInput> = {}
    for (const monster of queryExplorationMonsters()) {
      explorationFighters[monster.id] = structuredClone(monster.fighter)
    }
    const sectGuardianFighters: Record<string, FighterInput> = {}
    for (const [id, fighter] of Object.entries(querySectGuardianFighters())) {
      sectGuardianFighters[id] = structuredClone(fighter)
    }
    const pagodaGuardianFighters: Record<string, FighterInput> = {}
    for (const fighter of queryPagodaGuardians()) {
      pagodaGuardianFighters[fighter.id] = structuredClone(fighter)
    }
    mergedEnemies = {
      ...explorationFighters,
      ...sectGuardianFighters,
      ...pagodaGuardianFighters,
      ...tribulationFighters,
      ...lifeEventEnemies,
    }
    lifeEventEnemyIds = new Set(Object.keys(lifeEventEnemies))
  }
  const battle = registerBattleRuntime(bus, {
    ...options.battle,
    enemies: mergedEnemies,
    onTribulationDefeat: (targetBus) => targetBus.dispatchCommand(issueCommand(lifeEventsTriggerTerminal, { eventId: "天雷劫陨" })),
  })
  const resources = new ResourcesModule({ config: options.resources, battleContext: runQuery(resourceBattleContext, undefined) })
  resources.register(bus)
  const tickQuery = defineQuery<"app.current_tick", void, number>("app.current_tick")
  const equippedWeaponTypeQuery = defineQuery<"app.equipped_weapon_type", void, WeaponType | null>("app.equipped_weapon_type")
  bus.registerQuery(tickQuery, () => bus.executeQuery(runQuery(currentTimeQuery, undefined)).ticks)
  bus.registerQuery(aliveQuery, () => character().life.status === "alive")
  bus.registerQuery(seasonNumberQuery, () => elapsedSeasons(bus.executeQuery(runQuery(currentTimeQuery, undefined)).ticks))
  bus.registerQuery(stonesQuery, () => bus.executeQuery(runQuery(resourcesStateQuery, undefined)).灵石)
  bus.registerQuery(itemCountQuery, (itemId) => bus.executeQuery(runQuery(inventoryStateQuery, undefined)).counts[itemId] ?? 0)
  bus.registerQuery(realmIndexQuery, () => {
    const cultivationState = bus.executeQuery(runQuery(cultivationStateQuery, undefined))
    const idx = queryCultivationConfig().nodes.findIndex(
      (node) => node.stage === cultivationState.stage && node.phase === cultivationState.phase,
    )
    if (idx < 0) {
      throw new RangeError(`未知境界节点：${cultivationState.stage}:${cultivationState.phase ?? "根基"}`)
    }
    return idx
  })
  bus.registerQuery(sectContextQuery, () => {
    const currentCharacter = character()
    const currentResources = bus.executeQuery(runQuery(resourcesStateQuery, undefined))
    return {
      realmIndex: bus.executeQuery(runQuery(realmIndexQuery, undefined)),
      reputation: currentResources.声望,
      affinity: currentCharacter.innate.affinity,
    }
  })
  bus.registerQuery(equippedWeaponTypeQuery, () => bus.executeQuery(runQuery(inventoryLoadoutQuery, undefined)).weaponType)
  bus.registerCommand(appAddStones, ({ amount }) => {
    if (amount <= 0) return
    bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: character().id, resource: "灵石", requestedDelta: amount }))
  })
  bus.registerCommand(appSpendStones, ({ amount }) => {
    if (amount <= 0) return true
    const current = bus.executeQuery(runQuery(resourcesStateQuery, undefined)).灵石
    if (current < amount) return false
    bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: character().id, resource: "灵石", requestedDelta: -amount }))
    return true
  })
  bus.registerCommand(appConsumeItemBool, ({ itemId, amount }) => {
    const invState = bus.executeQuery(runQuery(inventoryStateQuery, undefined))
    const owned = invState.counts[itemId] ?? 0
    const isEquipped = Object.values(invState.equipped).includes(itemId)
    const available = Math.max(0, owned - (isEquipped ? 1 : 0))
    if (available < amount) return false
    bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId, amount, allowEquipped: false }))
    return true
  })
  bus.registerCommand(appAddForgingCurrency, ({ currencyId, amount }) => {
    if (!isForgingCurrencyId(currencyId)) {
      throw new RangeError(`未知锻造通货：${currencyId}`)
    }
    bus.dispatchCommand(issueCommand(forgingAddCurrency, { currencyId, amount }))
  })
  bus.registerCommand(appUnlockBeastFree, ({ beastId }) => {
    const sanctuaryState = bus.executeQuery(runQuery(sanctuaryStateQuery, undefined))
    if (!Object.hasOwn(sanctuaryState.beasts, beastId)) {
      bus.dispatchCommand(issueCommand(sanctuaryUnlockBeast, { beastId, free: true }))
    }
  })
  let gameplayReady = false
  const techniques = new TechniquesModule({ table: options.cultivation?.modifiers?.techniques, arts: options.battle?.arts,
    blocker: runQuery(gameplayBlocker, undefined), currentTick: runQuery(tickQuery, undefined),
    equippedWeaponType: runQuery(equippedWeaponTypeQuery, undefined),
    changed: issueCommand(resourcesSynchronize, undefined) })
  techniques.register(bus)
  const inventory = new InventoryModule({
    blocker: runQuery(gameplayBlocker, undefined),
    changed: issueCommand(resourcesSynchronize, undefined),
    applyEffect: (effectBus, effect) => {
      if (effect.type === "cultivation.add") {
        effectBus.dispatchCommand(issueCommand(cultivationAdd, { baseAmount: effect.amount }))
      } else if (effect.type === "resource.restore_percent") {
        effectBus.dispatchCommand(issueCommand(resourcesRestorePercent, { characterId: character().id, resource: effect.resource, ratio: effect.ratio }))
      } else {
        effectBus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: character().id, resource: effect.resource, requestedDelta: effect.amount }))
      }
    },
  })
  inventory.register(bus)
  const exploration = new ExplorationModule({
    blocker: runQuery(gameplayBlocker, undefined),
    isAlive: runQuery(aliveQuery, undefined),
    startBattle: (monsterId) => issueCommand(resolveEncounter, { enemyId: monsterId }),
    addExp: (baseAmount) => issueCommand(cultivationAdd, { baseAmount }),
    addItem: (itemId, amount) => issueCommand(inventoryAddItem, { itemId, amount }),
    addCurrency: (currencyId, amount) => issueCommand(appAddForgingCurrency, { currencyId, amount }),
    learnTechnique: (techniqueId) => issueCommand(techniquesLearn, { characterId: character().id, techniqueId }),
    learnArt: (artId) => issueCommand(techniquesLearnArt, { id: artId }),
  })
  exploration.register(bus)
  const forging = new ForgingModule({
    blocker: runQuery(gameplayBlocker, undefined),
    getInventoryState: runQuery(inventoryStateQuery, undefined),
    consumeItem: (itemId, count) => issueCommand(inventoryConsumeItem, { itemId, amount: count, allowEquipped: false }),
    getItemDef: queryInventoryItem,
    changed: issueCommand(resourcesSynchronize, undefined),
  })
  forging.register(bus)
  const sect = new SectModule({
    blocker: runQuery(gameplayBlocker, undefined),
    getContext: runQuery(sectContextQuery, undefined),
    getCurrentSeason: runQuery(seasonNumberQuery, undefined),
    spendStones: (amount) => issueCommand(appSpendStones, { amount }),
    addStones: (amount) => issueCommand(appAddStones, { amount }),
    addExp: (baseAmount) => issueCommand(cultivationAdd, { baseAmount }),
    addItem: (itemId, amount) => issueCommand(inventoryAddItem, { itemId, amount }),
    consumeItem: (itemId, amount) => issueCommand(appConsumeItemBool, { itemId, amount }),
    addCurrency: (currencyId, amount) => issueCommand(appAddForgingCurrency, { currencyId, amount }),
    learnTechnique: (techniqueId) => issueCommand(techniquesLearn, { characterId: character().id, techniqueId }),
    learnArt: (artId) => issueCommand(techniquesLearnArt, { id: artId }),
    unlockBeast: (beastId) => issueCommand(appUnlockBeastFree, { beastId }),
    startBattle: (enemyId) => issueCommand(resolveIllusionEncounter, { enemyId }),
    changed: () => { if (gameplayReady) bus.dispatchCommand(issueCommand(resourcesSynchronize, undefined)) },
  })
  sect.register(bus)
  const sanctuary = new SanctuaryModule({
    blocker: runQuery(gameplayBlocker, undefined),
    getRealmIndex: runQuery(realmIndexQuery, undefined),
    getStones: runQuery(stonesQuery, undefined),
    getItemCount: (itemId) => runQuery(itemCountQuery, itemId),
    spendStones: (amount) => issueCommand(appSpendStones, { amount }),
    consumeItem: (itemId, amount) => issueCommand(inventoryConsumeItem, { itemId, amount, allowEquipped: false }),
    addItem: (itemId, amount) => issueCommand(inventoryAddItem, { itemId, amount }),
    addCurrency: (currency, amount) => issueCommand(forgingAddCurrency, { currencyId: currency, amount }),
    addExp: (baseAmount) => issueCommand(cultivationAdd, { baseAmount }),
    changed: issueCommand(resourcesSynchronize, undefined),
  })
  sanctuary.register(bus)
  const pagoda = new PagodaModule({
    blocker: runQuery(gameplayBlocker, undefined),
    getCurrentSeason: runQuery(seasonNumberQuery, undefined),
    startIllusionBattle: (guardianId) => issueCommand(resolveIllusionEncounter, { enemyId: guardianId, fullSpiritProjection: true }),
    addStones: (amount) => issueCommand(appAddStones, { amount }),
    addExp: (baseAmount) => issueCommand(cultivationAdd, { baseAmount }),
    addCurrency: (currencyId, amount) => issueCommand(appAddForgingCurrency, { currencyId, amount }),
    addItem: (itemId, amount) => issueCommand(inventoryAddItem, { itemId, amount }),
    unlockBeast: (beastId) => issueCommand(appUnlockBeastFree, { beastId }),
    changed: issueCommand(resourcesSynchronize, undefined),
  })
  pagoda.register(bus)
  const flags = new FlagsModule()
  flags.register(bus)
  bus.registerQuery(cultivationContext, () => {
    const world = bus.executeQuery(runQuery(worldStateQuery, undefined))
    if (world === null) throw new RangeError("世界尚未初始化")
    const currentCharacter = character()
    return {
      characterId: currentCharacter.id,
      blocker: bus.executeQuery(runQuery(gameplayBlocker, undefined)),
      activeSpeedBonusBps: Math.round(bus.executeQuery(runQuery(playerBattleStatsQuery, undefined)).cultivationSpeed * 10000),
      player: {
        innate: currentCharacter.innate,
        acquired: { techniques: bus.executeQuery(runQuery(techniquesStateQuery, undefined)) },
      },
      world,
    }
  })
  const cultivation = new CultivationModule({
    ...options.cultivation,
    context: runQuery(cultivationContext, undefined),
    isAlive: runQuery(aliveQuery, undefined),
    ...(options.cultivation?.strategy
      ? {}
      : { startTribulationBattle: (enemyId: string) => issueCommand(resolveEncounter, { enemyId, deathCause: "天劫" }) }),
  })
  cultivation.register(bus)
  bus.registerQuery(eventContext, () => {
    const currentCharacter = character()
    const cultivationState = bus.executeQuery(runQuery(cultivationStateQuery, undefined))
    const preview = bus.executeQuery(runQuery(breakthroughPreviewQuery, undefined))
    const modifiers = bus.executeQuery(runQuery(cultivationModifiersQuery, undefined))
    const world = bus.executeQuery(runQuery(worldStateQuery, undefined))
    if (world === null) throw new RangeError("世界尚未初始化")
    const worldTables = options.cultivation?.modifiers?.worldTables ?? queryWorldTables()
    const affinity = currentCharacter.innate.affinity
    return {
      time: bus.executeQuery(runQuery(currentTimeQuery, undefined)),
      player: {
        age: currentCharacter.age,
        innate: {
          ...currentCharacter.innate,
          elementAffinity: {
            木: affinity.wood,
            火: affinity.fire,
            土: affinity.earth,
            金: affinity.metal,
            水: affinity.water,
          },
        },
        life: currentCharacter.life,
        cultivation: {
          ...cultivationState,
          breakthrough: {
            kind: preview.kind,
            ready: preview.requiredExp !== null && cultivationState.exp >= preview.requiredExp,
            requiredExp: preview.requiredExp,
          },
        },
        acquired: {
          resources: bus.executeQuery(runQuery(resourcesStateQuery, undefined)),
          techniques: {
            ...bus.executeQuery(runQuery(techniquesStateQuery, undefined)),
            activeTechniqueGrade: modifiers.cultivationGain.techniqueGrade,
            activeTechniqueElement: modifiers.cultivationGain.techniqueElement,
          },
        },
      },
      worldCultivation: {
        auraDensity: world.qiConcentrationId,
        worldBackground: world.backgroundId,
        cultivationSpeedBonusBps:
          worldTables.qiConcentration[world.qiConcentrationId].speedBonusBps
          + worldTables.background[world.backgroundId].speedBonusBps,
      },
      sectId: bus.executeQuery(runQuery(sectStateQuery, undefined)).currentSectId,
      pagodaHighestFloor: bus.executeQuery(runQuery(pagodaStateQuery, undefined)).highestClearedFloor,
      flags: bus.executeQuery(runQuery(flagsStateQuery, undefined)),
    }
  })
  const synchronize = () => {
    bus.dispatchCommand(issueCommand(techniquesAdvance, undefined))
    bus.dispatchCommand(issueCommand(resourcesSynchronize, undefined))
  }
  bus.subscribe(equipmentChanged, ({ slot }) => {
    if (slot === "weapon") {
      const weaponType = bus.executeQuery(runQuery(equippedWeaponTypeQuery, undefined))
      bus.dispatchCommand(issueCommand(techniquesPruneIncompatibleArts, { weaponType }))
    }
  })
  bus.subscribe(seasonAdvanced, () => {
    bus.dispatchCommand(issueCommand(sectAdvanceSeason, undefined))
    bus.dispatchCommand(issueCommand(sanctuaryAdvanceSeason, undefined))
    synchronize()
  })
  bus.subscribe(tickCompleted, () => { const state = techniques.getState(); if (state?.worldBuff && state.worldBuff.expiresAt <= bus.executeQuery(runQuery(currentTimeQuery, undefined)).ticks) synchronize() })
  bus.subscribe(tickInterrupted, () => { if (!battle.getState().report) synchronize() })
  // 突破和心法/装备变更均通过 Owner 公共命令同步上限，不自动补资源。
  bus.subscribe(cultivationPhaseAdvanced, synchronize)
  bus.subscribe(cultivationStageAdvanced, ({ toStage }) => {
    const bonus = queryRealmLifespanBonus(toStage)
    if (bonus > 0) bus.dispatchCommand(issueCommand(characterExtendLifespan, { years: bonus }))
    synchronize()
  })
  // 突破大境界与雷劫化形战斗失败/平局且仍存活时引动天劫终局标记；自定义 strategy 测试保持凡人→炼气不额外写标记
  bus.subscribe(cultivationBreakthroughFailed, ({ toStage }) => {
    if (bus.executeQuery(runQuery(aliveQuery, undefined)) && (!options.cultivation?.strategy || toStage !== "炼气")) {
      bus.dispatchCommand(issueCommand(flagsSet, { key: "突破引动天劫" }))
    }
  })
  registerLifeEffectCommand(bus)
  const lifeEvents = new LifeEventsModule({
    pools: options.pools,
    enemyIds: lifeEventEnemyIds,
    battleState: runQuery(battleStateQuery, undefined),
    context: runQuery(eventContext, undefined),
    effectCommand: effect => issueCommand(applyLifeEffect, effect),
  })
  lifeEvents.register(bus)
  if (restore) {
    if (restore.battle) battle.restore(restore.battle)
    if (restore.eventHistory.pending && !restore.battle?.report) throw new RangeError("续接存档缺少战报")
    if (restore.exploration?.pending && !restore.battle?.report) throw new RangeError("历练续接存档缺少战报")
    if (restore.sect?.pendingBattle && !restore.battle?.report) throw new RangeError("宗门续接存档缺少战报")
    if (restore.pagoda?.pending && !restore.battle?.report) throw new RangeError("试炼塔续接存档缺少战报")
    if (restore.cultivation.pendingTribulation && !restore.battle?.report) throw new RangeError("雷劫续接存档缺少战报")
    if (restore.worldProtection) resources.restoreProtection(restore.worldProtection)
    resources.restore(restore.resources)
    techniques.restore(restore.techniques)
    if (restore.inventory) inventory.restore(restore.inventory)
    else bus.dispatchCommand(issueCommand(inventoryInitialize, undefined))
    if (restore.exploration) exploration.restore(restore.exploration)
    else bus.dispatchCommand(issueCommand(explorationInitialize, undefined))
    if (restore.forging) forging.restore(restore.forging)
    else bus.dispatchCommand(issueCommand(forgingInitialize, undefined))
    if (restore.sect) sect.restore(restore.sect)
    else bus.dispatchCommand(issueCommand(sectInitialize, undefined))
    if (restore.sanctuary) sanctuary.restore(restore.sanctuary)
    else bus.dispatchCommand(issueCommand(sanctuaryInitialize, undefined))
    if (restore.pagoda) pagoda.restore(restore.pagoda)
    else bus.dispatchCommand(issueCommand(pagodaInitialize, undefined))
    cultivation.restore(restore.cultivation)
    flags.restore(restore.flags)
    lifeEvents.restore(restore.eventHistory)
    gameplayReady = true
  } else {
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    bus.dispatchCommand(issueCommand(techniquesInitialize, undefined))
    bus.dispatchCommand(issueCommand(inventoryInitialize, undefined))
    bus.dispatchCommand(issueCommand(explorationInitialize, undefined))
    bus.dispatchCommand(issueCommand(forgingInitialize, undefined))
    bus.dispatchCommand(issueCommand(sectInitialize, undefined))
    bus.dispatchCommand(issueCommand(sanctuaryInitialize, undefined))
    bus.dispatchCommand(issueCommand(pagodaInitialize, undefined))
    bus.dispatchCommand(issueCommand(cultivationInitialize, undefined))
    gameplayReady = true
  }
  return (): GameplayState => ({
    battle: bus.executeQuery(runQuery(battleStateQuery, undefined)),
    worldProtection: bus.executeQuery(runQuery(worldProtectionQuery, undefined)),
    resourceCaps: bus.executeQuery(runQuery(resourceCapsQuery, undefined)),
    resources: bus.executeQuery(runQuery(resourcesStateQuery, undefined)),
    techniques: bus.executeQuery(runQuery(techniquesStateQuery, undefined)),
    inventory: bus.executeQuery(runQuery(inventoryStateQuery, undefined)),
    exploration: bus.executeQuery(runQuery(explorationStateQuery, undefined)),
    forging: bus.executeQuery(runQuery(forgingStateQuery, undefined)),
    sect: bus.executeQuery(runQuery(sectStateQuery, undefined)),
    sanctuary: bus.executeQuery(runQuery(sanctuaryStateQuery, undefined)),
    pagoda: bus.executeQuery(runQuery(pagodaStateQuery, undefined)),
    cultivation: bus.executeQuery(runQuery(cultivationStateQuery, undefined)),
    flags: bus.executeQuery(runQuery(flagsStateQuery, undefined)),
    eventHistory: bus.executeQuery(runQuery(lifeEventsStateQuery, undefined)),
  })
}
