import { registerBattleRuntime, resourceBattleContext } from "../app/BattleRuntime.ts"
import { resourceCapsQuery, worldProtectionQuery, resourcesSynchronize } from "../modules/resources/index.ts"
import { battleStateQuery } from "../modules/battle/index.ts"
import { CoreBus, ClockModule, defineQuery, issueCommand, runQuery, currentTimeQuery, seasonAdvanced } from "../core/index.ts"
import { CharacterModule, characterSnapshotQuery, characterEndgameBlockerQuery } from "../modules/character/index.ts"
import { WorldModule, worldStateQuery } from "../modules/world/index.ts"
import { RngModule, rngStateQuery } from "../modules/rng/index.ts"
import { ResourcesModule, resourcesStateQuery } from "../modules/resources/index.ts"
import { TechniquesModule, techniquesStateQuery } from "../modules/techniques/index.ts"
import { InventoryModule, inventoryConsumeItem, inventoryInitialize, inventoryStateQuery, queryInventoryItem } from "../modules/inventory/index.ts"
import { ExplorationModule, explorationInitialize, explorationStateQuery } from "../modules/exploration/index.ts"
import { ForgingModule, forgingInitialize, forgingStateQuery } from "../modules/forging/index.ts"
import { SectModule, sectAdvanceSeason, sectInitialize, sectStateQuery } from "../modules/sect/index.ts"
import { SanctuaryModule, sanctuaryAdvanceSeason, sanctuaryInitialize, sanctuaryStateQuery } from "../modules/sanctuary/index.ts"
import { PagodaModule, pagodaInitialize, pagodaStateQuery } from "../modules/pagoda/index.ts"
import { CultivationModule, cultivationStateQuery } from "../modules/cultivation/index.ts"
import type { CultivationExternalContext, GlobalModifierRuntimeOptions } from "../modules/cultivation/index.ts"
import { FlagsModule, flagsStateQuery } from "../modules/flags/index.ts"
import { LifeEventsModule, lifeEventsStateQuery } from "../modules/life-events/index.ts"
import type { LifeEventExternalContext, LifeEventPoolDefinition } from "../modules/life-events/index.ts"
import { applyLifeEffect, registerLifeEffectCommand } from "../app/LifeEffectCommand.ts"
import { toRuntimeRestore } from "../app/gameStateProjection.ts"
import type { GameState } from "../app/GameState.ts"

/** Owner 集成测试装配：只接线、恢复和查询；所有游戏规则由生产模块执行。 */
export function createOwnerHarness(initial: GameState, options: {
  pools?: readonly LifeEventPoolDefinition[]
  modifiers?: GlobalModifierRuntimeOptions
  subscribeToTicks?: boolean
} = {}) {
  const bus = new CoreBus()
  const restored = toRuntimeRestore(initial)
  const rng = new RngModule(initial.rng)
  rng.register(bus)
  const character = new CharacterModule()
  character.register(bus)
  character.restore(restored.character)
  const world = new WorldModule()
  world.register(bus)
  world.restore(initial.world)
  const clock = new ClockModule()
  clock.register(bus)
  clock.restore(initial.time)
  registerBattleRuntime(bus)
  const resources = new ResourcesModule({ battleContext: runQuery(resourceBattleContext, undefined) })
  resources.register(bus)
  resources.restore(restored.resources)
  const techniques = new TechniquesModule({ changed: issueCommand(resourcesSynchronize, undefined) })
  techniques.register(bus)
  techniques.restore(restored.techniques)
  const inventory = new InventoryModule({ changed: issueCommand(resourcesSynchronize, undefined) })
  inventory.register(bus)
  if (restored.inventory) inventory.restore(restored.inventory)
  else bus.dispatchCommand(issueCommand(inventoryInitialize, undefined))
  const exploration = new ExplorationModule()
  exploration.register(bus)
  if (restored.exploration) exploration.restore(restored.exploration)
  else bus.dispatchCommand(issueCommand(explorationInitialize, undefined))
  let harnessReady = false
  const forging = new ForgingModule({
    getInventoryState: runQuery(inventoryStateQuery, undefined),
    consumeItem: (itemId, count) => issueCommand(inventoryConsumeItem, { itemId, amount: count, allowEquipped: false }),
    getItemDef: queryInventoryItem,
    changed: issueCommand(resourcesSynchronize, undefined),
  })
  forging.register(bus)
  if (restored.forging) forging.restore(restored.forging)
  else bus.dispatchCommand(issueCommand(forgingInitialize, undefined))
  const sect = new SectModule({
    changed: () => { if (harnessReady) bus.dispatchCommand(issueCommand(resourcesSynchronize, undefined)) },
  })
  sect.register(bus)
  if (restored.sect) sect.restore(restored.sect)
  else bus.dispatchCommand(issueCommand(sectInitialize, undefined))
  const sanctuary = new SanctuaryModule({
    changed: issueCommand(resourcesSynchronize, undefined),
  })
  sanctuary.register(bus)
  if (restored.sanctuary) sanctuary.restore(restored.sanctuary)
  else bus.dispatchCommand(issueCommand(sanctuaryInitialize, undefined))
  const pagoda = new PagodaModule({
    changed: issueCommand(resourcesSynchronize, undefined),
  })
  pagoda.register(bus)
  if (restored.pagoda) pagoda.restore(restored.pagoda)
  else bus.dispatchCommand(issueCommand(pagodaInitialize, undefined))
  const flags = new FlagsModule()
  flags.register(bus)
  flags.restore(initial.flags)
  const cultivationContext = defineQuery<"测试.修炼上下文", void, CultivationExternalContext>("测试.修炼上下文")
  bus.registerQuery(cultivationContext, () => ({
    characterId: initial.player.id,
    blocker: bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined)),
    player: {
      innate: bus.executeQuery(runQuery(characterSnapshotQuery, undefined))!.innate,
      acquired: { techniques: bus.executeQuery(runQuery(techniquesStateQuery, undefined)) },
    },
    world: bus.executeQuery(runQuery(worldStateQuery, undefined))!,
  }))
  const cultivation = new CultivationModule({ context: runQuery(cultivationContext, undefined), modifiers: options.modifiers })
  cultivation.register(bus)
  cultivation.restore(restored.cultivation)
  bus.subscribe(seasonAdvanced, () => {
    bus.dispatchCommand(issueCommand(sectAdvanceSeason, undefined))
    bus.dispatchCommand(issueCommand(sanctuaryAdvanceSeason, undefined))
  })
  harnessReady = true
  registerLifeEffectCommand(bus)
  const read = (): GameState => ({
    battle: bus.executeQuery(runQuery(battleStateQuery, undefined)),
    worldProtection: bus.executeQuery(runQuery(worldProtectionQuery, undefined)),
    resourceCaps: bus.executeQuery(runQuery(resourceCapsQuery, undefined)),
    inventory: bus.executeQuery(runQuery(inventoryStateQuery, undefined)),
    exploration: bus.executeQuery(runQuery(explorationStateQuery, undefined)),
    forging: bus.executeQuery(runQuery(forgingStateQuery, undefined)),
    sect: bus.executeQuery(runQuery(sectStateQuery, undefined)),
    sanctuary: bus.executeQuery(runQuery(sanctuaryStateQuery, undefined)),
    pagoda: bus.executeQuery(runQuery(pagodaStateQuery, undefined)),
    time: bus.executeQuery(runQuery(currentTimeQuery, undefined)),
    player: {
      ...bus.executeQuery(runQuery(characterSnapshotQuery, undefined))!,
      cultivation: bus.executeQuery(runQuery(cultivationStateQuery, undefined)),
      acquired: {
        resources: bus.executeQuery(runQuery(resourcesStateQuery, undefined)),
        techniques: bus.executeQuery(runQuery(techniquesStateQuery, undefined)),
      },
    },
    world: bus.executeQuery(runQuery(worldStateQuery, undefined))!,
    rng: bus.executeQuery(runQuery(rngStateQuery, undefined)),
    flags: bus.executeQuery(runQuery(flagsStateQuery, undefined)),
    eventHistory: bus.executeQuery(runQuery(lifeEventsStateQuery, undefined)),
  })
  const context = defineQuery<"测试.事件上下文", void, LifeEventExternalContext>("测试.事件上下文")
  bus.registerQuery(context, read)
  const lifeEvents = new LifeEventsModule({
    pools: options.pools ?? [], context: runQuery(context, undefined),
    effectCommand: effect => issueCommand(applyLifeEffect, effect),
    subscribeToTicks: options.subscribeToTicks ?? false,
  })
  lifeEvents.register(bus)
  lifeEvents.restore(initial.eventHistory)
  return { bus, rng, character, clock, world, resources, techniques, forging, sect, sanctuary, pagoda, flags, cultivation, lifeEvents, read }
}
