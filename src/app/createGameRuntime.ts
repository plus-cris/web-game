import { ClockModule, CoreBus, Runtime, currentYearQuery, issueCommand, runQuery } from "../core/index.ts"
import type { RuntimeAPI } from "../core/index.ts"
import { CharacterModule, characterSnapshotQuery } from "../modules/character/index.ts"
import type { CharacterState } from "../modules/character/index.ts"
import { cultivationInitialize, cultivationStateQuery } from "../modules/cultivation/index.ts"
import type { CultivationState } from "../modules/cultivation/index.ts"
import { FlagsModule, flagsStateQuery } from "../modules/flags/index.ts"
import type { FlagsState } from "../modules/flags/index.ts"
import { GenesisModule, genesisNewGame } from "../modules/genesis/index.ts"
import { lifeEventsStateQuery } from "../modules/life-events/index.ts"
import type { EventHistoryState } from "../modules/life-events/index.ts"
import { LifeModule, lifeEndgameBlockerQuery, lifeStateQuery } from "../modules/life/index.ts"
import type { LifeModuleOptions, LifeState } from "../modules/life/index.ts"
import { ResourcesModule, resourcesInitialize, resourcesStateQuery } from "../modules/resources/index.ts"
import type { ResourcesState } from "../modules/resources/index.ts"
import { RngModule, createRngState, rngStateQuery } from "../modules/rng/index.ts"
import type { RngState } from "../modules/rng/index.ts"
import { RebirthModule } from "../modules/rebirth/index.ts"
import { TechniquesModule, techniquesInitialize, techniquesStateQuery } from "../modules/techniques/index.ts"
import type { TechniqueState } from "../modules/techniques/index.ts"
import { WorldModule, worldStateQuery } from "../modules/world/index.ts"
import type { WorldModuleOptions, WorldState } from "../modules/world/index.ts"
import { isPublicGameEvent, restoreEvent } from "./GameEvents.ts"
import type { PublicGameEvent } from "./GameEvents.ts"
import { registerGameRules } from "./registerGameRules.ts"

export type { PublicGameEvent } from "./GameEvents.ts"

type ReadonlyTree<T> = { readonly [K in keyof T]: ReadonlyTree<T[K]> }

export type GameSnapshot = ReadonlyTree<{
  time: { year: number }
  player: { character: CharacterState }
  life: LifeState
  world: WorldState
  rng: RngState
  cultivation: CultivationState
  resources: ResourcesState
  techniques: TechniqueState
  eventHistory: EventHistoryState
  flags: FlagsState
}>

export interface GameRuntimeRestoreState {
  readonly year: number
  readonly character: CharacterState
  readonly life: LifeState
  readonly world: WorldState
  readonly rng: RngState
  /** 迁移前的新入口存档只有以上五项，缺失的后天状态按开局规则补齐。 */
  readonly cultivation?: CultivationState
  readonly resources?: Readonly<ResourcesState>
  readonly techniques?: TechniqueState
  readonly eventHistory?: EventHistoryState
  readonly flags?: FlagsState
}

/** 旧 GameEngine 序列化的整局形状，恢复时转换为各模块的状态。 */
export interface PreviousGameSave extends Pick<GameSnapshot, "time" | "world" | "rng" | "eventHistory" | "flags"> {
  readonly player: CharacterState & {
    readonly life: LifeState
    readonly cultivation: CultivationState
    readonly acquired: {
      readonly resources: Readonly<ResourcesState>
      readonly techniques: TechniqueState
    }
  }
}

export interface CreateGameRuntimeOptions {
  readonly seed?: number
  readonly restore?: GameRuntimeRestoreState | GameSnapshot | PreviousGameSave
  readonly life?: LifeModuleOptions["life"]
  readonly world?: WorldModuleOptions["tables"]
  /** 额外中断条件。寿终始终停止剩余年份。 */
  readonly interrupted?: () => boolean
}

export interface GameRuntime extends Omit<RuntimeAPI<GameSnapshot, PublicGameEvent>, "advanceTicks"> {
  advanceTicks(amount: number): {
    readonly events: readonly PublicGameEvent[]
    readonly snapshot: GameSnapshot
    readonly executedTicks: number
    readonly interrupted: boolean
  }
}

function restoreSlices(save: NonNullable<CreateGameRuntimeOptions["restore"]>): GameRuntimeRestoreState {
  if ("year" in save) return save
  if ("life" in save) return { ...save, year: save.time.year, character: save.player.character }
  const { id, age, innate, life, cultivation, acquired } = save.player
  return {
    year: save.time.year,
    character: { id, age, innate },
    life,
    cultivation,
    resources: acquired.resources,
    techniques: acquired.techniques,
    world: save.world,
    rng: save.rng,
    eventHistory: save.eventHistory,
    flags: save.flags,
  }
}

/** 按状态归属模块装配游戏，所有跨模块规则经命令、查询与事件接线。 */
export function createGameRuntime(options: CreateGameRuntimeOptions = {}): GameRuntime {
  const { seed, restore: save } = options
  if ((seed === undefined) === (save === undefined)) {
    throw new RangeError("createGameRuntime 需要 seed（新开局）或 restore（存档恢复）二选一")
  }
  const restore = save === undefined ? undefined : restoreSlices(save)

  const bus = new CoreBus()
  const blocked = () => bus.executeQuery(runQuery(lifeEndgameBlockerQuery, undefined))
  const clock = new ClockModule({
    blocked,
    interrupted: () => blocked() !== null || options.interrupted?.() === true,
    commandCarrier: ({ amount }) => ({ type: "time.advance", amount }),
  })
  const character = new CharacterModule()
  const life = new LifeModule({ life: options.life })
  const world = new WorldModule({ tables: options.world })
  const resources = new ResourcesModule()
  const techniques = new TechniquesModule()
  clock.register(bus)
  character.register(bus)
  life.register(bus)
  world.register(bus)
  resources.register(bus)
  techniques.register(bus)
  new FlagsModule(restore?.flags).register(bus)
  new RebirthModule().register(bus)
  new GenesisModule().register(bus)
  const { cultivation, lifeEvents } = registerGameRules(bus)

  if (restore !== undefined) {
    new RngModule(restore.rng).register(bus)
    clock.restore({ year: restore.year })
    character.restore(restore.character)
    life.restore(restore.life)
    world.restore(restore.world)
  } else if (seed !== undefined) {
    new RngModule(createRngState(seed)).register(bus)
    bus.dispatchCommand(issueCommand(genesisNewGame, undefined))
  }

  if (restore?.cultivation !== undefined) cultivation.restore(restore.cultivation)
  else bus.dispatchCommand(issueCommand(cultivationInitialize, undefined))
  if (restore?.resources !== undefined) resources.restore(restore.resources)
  else bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
  if (restore?.techniques !== undefined) techniques.restore(restore.techniques)
  else bus.dispatchCommand(issueCommand(techniquesInitialize, undefined))
  if (restore?.eventHistory !== undefined) lifeEvents.restore(restore.eventHistory)

  const runtime = new Runtime(bus, {
    // 各归属模块返回冻结状态，仅当年和 RNG 查询返回新的普通对象。
    snapshotsAreImmutable: true,
    getSnapshot(): GameSnapshot {
      const characterState = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
      if (characterState === null) throw new Error("角色尚未开局")
      return Object.freeze({
        time: Object.freeze(bus.executeQuery(runQuery(currentYearQuery, undefined))),
        player: Object.freeze({ character: characterState }),
        life: bus.executeQuery(runQuery(lifeStateQuery, undefined)),
        world: bus.executeQuery(runQuery(worldStateQuery, undefined)),
        rng: Object.freeze(bus.executeQuery(runQuery(rngStateQuery, undefined))),
        cultivation: bus.executeQuery(runQuery(cultivationStateQuery, undefined)),
        resources: bus.executeQuery(runQuery(resourcesStateQuery, undefined)),
        techniques: bus.executeQuery(runQuery(techniquesStateQuery, undefined)),
        eventHistory: bus.executeQuery(runQuery(lifeEventsStateQuery, undefined)),
        flags: bus.executeQuery(runQuery(flagsStateQuery, undefined)),
      })
    },
    isPublicGameEvent,
    restoreEvent,
  })

  return {
    advanceTicks(amount) {
      const { events, snapshot, result } = runtime.advanceTicks(amount)
      return { events, snapshot, ...result }
    },
    dispatch: (command) => runtime.dispatch(command),
    query: (query) => runtime.query(query),
    getSnapshot: () => runtime.getSnapshot(),
    subscribe: (listener) => runtime.subscribe(listener),
    subscribeRaw: (listener) => runtime.subscribeRaw(listener),
    subscribeSnapshot: (listener) => runtime.subscribeSnapshot(listener),
    getStatus: () => runtime.getStatus(),
    dispose: () => runtime.dispose(),
  }
}
