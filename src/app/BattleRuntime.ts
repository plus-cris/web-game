/** 生产装配：只组合各 Owner 的公开命令与查询，不拥有游戏状态。 */
import { defineCommand, defineQuery, issueCommand, runQuery, currentTimeQuery, elapsedSeasons, advanceTicksCommand } from "../core/index.ts"
import type { ModuleBus } from "../core/index.ts"
import { BattleModule, battleStart, battleClose, battleStateQuery, deriveAffinityElementModifiers, deriveBattleStats } from "../modules/battle/index.ts"
import type { BattleConfig, BattleStats, BattleMove, FighterInput, BattleReport } from "../modules/battle/index.ts"
import { characterSnapshotQuery, characterEndgameBlockerQuery } from "../modules/character/index.ts"
import { breakthroughPreviewQuery, cultivationSettleTribulation, cultivationStateQuery } from "../modules/cultivation/index.ts"
import { techniquesLoadoutQuery, techniquesStateQuery } from "../modules/techniques/index.ts"
import { inventoryLoadoutQuery, inventoryStateQuery } from "../modules/inventory/index.ts"
import { explorationSettlePending } from "../modules/exploration/index.ts"
import { forgingLoadoutQuery, forgingStateQuery } from "../modules/forging/index.ts"
import { sectLoadoutQuery, sectSettlePending, sectStateQuery } from "../modules/sect/index.ts"
import { sanctuaryLoadoutQuery, sanctuaryStateQuery } from "../modules/sanctuary/index.ts"
import { pagodaLoadoutQuery, pagodaSettlePending, pagodaStateQuery } from "../modules/pagoda/index.ts"
import { resourcesApplyChange, resourcesStateQuery, resourcesSynchronize, worldProtectionQuery } from "../modules/resources/index.ts"
import type { ResourceBattleContext } from "../modules/resources/index.ts"
import { worldStateQuery } from "../modules/world/index.ts"
import { lifeEventsResume } from "../modules/life-events/index.ts"
import { REALM_BATTLE_STATS, ENEMY_TEMPLATES } from "../data/module/battle/index.ts"
import { buildPlayerCharacterDetails } from "./characterDetails.ts"
import type { PlayerCharacterDetails } from "./characterDetails.ts"

export interface BattleRuntimeOptions {
  readonly config?: BattleConfig
  readonly enemies?: Readonly<Record<string, FighterInput>>
  readonly realms?: Readonly<Record<string, BattleStats>>
  readonly arts?: readonly BattleMove[]
  /** 突破大境界与雷劫化形战斗战败时的终局事件回调（优先于普通战斗失败死亡）。 */
  readonly onTribulationDefeat?: (bus: ModuleBus) => boolean
}
export const playerBattleStatsQuery = defineQuery<"app.battle_stats", void, BattleStats>("app.battle_stats")
export const playerCharacterDetailsQuery = defineQuery<"app.character_details", void, PlayerCharacterDetails>("app.character_details")
export const resourceBattleContext = defineQuery<"app.resource_battle_context", void, ResourceBattleContext>("app.resource_battle_context")
export const gameplayBlocker = defineQuery<"app.gameplay_blocker", void, { code: "GAME_ALREADY_ENDED" | "BATTLE_PENDING"; reason: string } | null>("app.gameplay_blocker")
export const battleContinue = defineCommand<"app.battle_continue", void, void>("app.battle_continue")
export const resolveEncounter = defineCommand<"app.resolve_encounter", { readonly enemyId: string; readonly deathCause?: "气血耗尽" | "战败" | "天劫" }, BattleReport>("app.resolve_encounter")
export const resolveIllusionEncounter = defineCommand<"app.resolve_illusion_encounter", { readonly enemyId: string; readonly fullSpiritProjection?: boolean }, BattleReport>("app.resolve_illusion_encounter")

export function registerBattleRuntime(bus: ModuleBus, options: BattleRuntimeOptions = {}): BattleModule {
  const owner = new BattleModule(options.config)
  owner.register(bus)
  const character = () => {
    const c = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
    if (!c) throw new RangeError("角色尚未初始化")
    return c
  }
  const player = (): FighterInput => {
    const cultivation = bus.executeQuery(runQuery(cultivationStateQuery, undefined))
    const realm = `${cultivation.stage}:${cultivation.phase ?? "根基"}`
    const stats = (options.realms ?? REALM_BATTLE_STATS)[realm]
    if (!stats) throw new RangeError(`缺少境界战斗面板：${realm}`)
    const c = character(); const resources = bus.executeQuery(runQuery(resourcesStateQuery, undefined))
    const tick = bus.executeQuery(runQuery(currentTimeQuery, undefined)).ticks
    const inventoryState = bus.executeQuery(runQuery(inventoryStateQuery, undefined))
    const gear = bus.executeQuery(runQuery(inventoryLoadoutQuery, undefined))
    const tech = bus.executeQuery(runQuery(techniquesLoadoutQuery, { tick, realm, equippedWeaponType: gear.weaponType }))
    const forging = bus.executeQuery(runQuery(forgingLoadoutQuery, { equipped: inventoryState.equipped }))
    const sect = bus.executeQuery(runQuery(sectLoadoutQuery, undefined))
    const sanctuary = bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
    const pagoda = bus.executeQuery(runQuery(pagodaLoadoutQuery, undefined))
    const affinityMods = deriveAffinityElementModifiers(c.innate.affinity)
    return {
      id: c.id,
      name: c.name ?? "玩家",
      hp: resources.气血,
      qi: resources.真气,
      ...(tech.activeElement ? { element: tech.activeElement } : {}),
      stats,
      modifiers: [
        ...affinityMods,
        ...(tech.modifiers ?? []),
        ...gear.modifiers,
        ...forging.modifiers,
        ...sect.modifiers,
        ...sanctuary.modifiers,
        ...pagoda.modifiers,
      ],
      buffs: tech.buffs,
      moves: [...(tech.moves ?? []), ...sanctuary.moves],
      shields: [...(tech.shields ?? []), ...gear.shields, ...sect.shields, ...sanctuary.shields],
    }
  }
  bus.registerQuery(playerBattleStatsQuery, () => { const p = player(); return deriveBattleStats(p.stats, p.modifiers, p.buffs) })
  bus.registerQuery(playerCharacterDetailsQuery, () => {
    const world = bus.executeQuery(runQuery(worldStateQuery, undefined))
    if (!world) throw new RangeError("世界尚未初始化")
    return buildPlayerCharacterDetails({
      character: character(),
      world,
      cultivation: bus.executeQuery(runQuery(cultivationStateQuery, undefined)),
      breakthrough: bus.executeQuery(runQuery(breakthroughPreviewQuery, undefined)),
      resources: bus.executeQuery(runQuery(resourcesStateQuery, undefined)),
      worldProtection: bus.executeQuery(runQuery(worldProtectionQuery, undefined)),
      techniques: bus.executeQuery(runQuery(techniquesStateQuery, undefined)),
      inventory: bus.executeQuery(runQuery(inventoryStateQuery, undefined)),
      forging: bus.executeQuery(runQuery(forgingStateQuery, undefined)),
      sect: bus.executeQuery(runQuery(sectStateQuery, undefined)),
      sanctuary: bus.executeQuery(runQuery(sanctuaryStateQuery, undefined)),
      pagoda: bus.executeQuery(runQuery(pagodaStateQuery, undefined)),
      tick: bus.executeQuery(runQuery(currentTimeQuery, undefined)).ticks,
      realms: options.realms,
    })
  })
  bus.registerQuery(resourceBattleContext, () => {
    const p = player(); const stats = deriveBattleStats(p.stats, p.modifiers, p.buffs)
    const time = bus.executeQuery(runQuery(currentTimeQuery, undefined))
    return { maxHp: stats.maxHp, maxQi: stats.maxQi, shieldPower: stats.shieldPower, shields: p.shields ?? [],
      season: elapsedSeasons(time.ticks), year: time.year, characterId: p.id, alive: character().life.status === "alive" }
  })
  bus.registerQuery(gameplayBlocker, () => bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined))
    ?? (owner.getState().report ? { code: "BATTLE_PENDING", reason: "请先看完战报并继续" } : null))
  bus.registerCommand(resolveEncounter, ({ enemyId, deathCause }) => {
    const block = bus.executeQuery(runQuery(gameplayBlocker, undefined))
    if (block) throw new RangeError(block.reason)
    bus.dispatchCommand(issueCommand(resourcesSynchronize, undefined))
    const enemy = (options.enemies ?? ENEMY_TEMPLATES)[enemyId]
    if (!enemy) throw new RangeError(`未知遭遇敌人：${enemyId}`)
    const input = player()
    const report = bus.dispatchCommand(issueCommand(battleStart, { player: input, enemy }))
    const isTribulationDefeat = deathCause === "天劫" && report.outcome === "defeat"
    // 真气先提交；雷劫化形战败时先抑制普通死亡，再优先触发终局雷劫死亡事件「天雷劫陨」。
    for (const [resource, after] of [["真气", report.player.qi], ["气血", report.player.hp]] as const) {
      const before = bus.executeQuery(runQuery(resourcesStateQuery, undefined))[resource]
      bus.dispatchCommand(issueCommand(resourcesApplyChange, {
        characterId: input.id,
        resource,
        requestedDelta: after - before,
        deathCause: deathCause ?? "战败",
        ...(isTribulationDefeat ? { suppressDeath: true } : {}),
      }))
    }
    if (isTribulationDefeat) {
      const handled = options.onTribulationDefeat ? options.onTribulationDefeat(bus) : false
      if (!handled) {
        bus.dispatchCommand(issueCommand(resourcesApplyChange, {
          characterId: input.id,
          resource: "气血",
          requestedDelta: 0,
          deathCause: "天劫",
        }))
      }
    }
    return report
  })
  bus.registerCommand(resolveIllusionEncounter, ({ enemyId, fullSpiritProjection }) => {
    const block = bus.executeQuery(runQuery(gameplayBlocker, undefined))
    if (block) throw new RangeError(block.reason)
    bus.dispatchCommand(issueCommand(resourcesSynchronize, undefined))
    const enemy = (options.enemies ?? ENEMY_TEMPLATES)[enemyId]
    if (!enemy) throw new RangeError(`未知幻境敌人：${enemyId}`)
    const baseInput = player()
    const input: FighterInput = fullSpiritProjection
      ? (() => {
          const derived = deriveBattleStats(baseInput.stats, baseInput.modifiers, baseInput.buffs)
          return { ...baseInput, hp: derived.maxHp, qi: derived.maxQi }
        })()
      : baseInput
    // 幻境战斗非致命：仅生成战报，不扣减战外气血/真气，也不触发死亡或终局事件。
    return bus.dispatchCommand(issueCommand(battleStart, { player: input, enemy }))
  })
  bus.registerCommand(battleContinue, () => {
    bus.dispatchCommand(issueCommand(battleClose, undefined))
    // 战报关闭后先结算主动历练奖励、待决大境界雷劫、宗门试炼/悬赏与试炼塔战果，再续接可能暂停的人生事件池。
    bus.dispatchCommand(issueCommand(explorationSettlePending, undefined))
    bus.dispatchCommand(issueCommand(cultivationSettleTribulation, undefined))
    bus.dispatchCommand(issueCommand(sectSettlePending, undefined))
    bus.dispatchCommand(issueCommand(pagodaSettlePending, undefined))
    const remaining = bus.dispatchCommand(issueCommand(lifeEventsResume, undefined))
    if (remaining > 0) bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: remaining }))
  })
  return owner
}
