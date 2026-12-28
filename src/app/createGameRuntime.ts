import { gameplayBlocker } from "./BattleRuntime.ts"
import type { BattleReport } from "../modules/battle/index.ts"
import { resourcesSynchronize } from "../modules/resources/index.ts"
import {
  CoreBus, Runtime, issueCommand, runQuery, commandRejected, currentTimeQuery,
  ClockModule,
  timeAdvanced, seasonAdvanced,
  tickCompleted,
  tickInterrupted,
  tickStarted,
} from "../core/index.ts"
import type { Command, Query, QueuedEvent, RuntimeKernel, RuntimeStatus, CalendarTime, TimeAdvancedPayload, SeasonAdvancedPayload, CommandRejectedPayload } from "../core/index.ts"
import { RngModule, createRngState, rngStateQuery } from "../modules/rng/index.ts"
import type { RngState } from "../modules/rng/index.ts"
import { RebirthModule, rebirthCreateCharacter } from "../modules/rebirth/index.ts"
import { CharacterModule, characterSnapshotQuery } from "../modules/character/index.ts"
import type { CharacterState, CharacterDiedPayload } from "../modules/character/index.ts"
import { characterDied } from "../modules/character/index.ts"
import type { RebirthModuleOptions } from "../modules/rebirth/index.ts"
import { WorldModule, worldStateQuery, worldGenerate } from "../modules/world/index.ts"
import type { WorldState, WorldModuleOptions } from "../modules/world/index.ts"

import { assembleGameplay } from "./assembleGameplay.ts"
import type { GameplayOptions, GameplayState } from "./assembleGameplay.ts"
import type { LifeEventFact } from "../modules/life-events/index.ts"
import type { CultivationEvent } from "../modules/cultivation/index.ts"
import type { ResourceChangedPayload } from "../modules/resources/index.ts"
import type { TechniqueLearnedPayload, TechniqueActivatedPayload } from "../modules/techniques/index.ts"
import type { InventoryEvent } from "../modules/inventory/index.ts"
import type { ExplorationEvent } from "../modules/exploration/index.ts"
import type { ForgingEvent } from "../modules/forging/index.ts"
import type { SectEvent } from "../modules/sect/index.ts"
import type { SanctuaryEvent } from "../modules/sanctuary/index.ts"
import type { PagodaEvent } from "../modules/pagoda/index.ts"
import type { FlagEvent } from "../modules/flags/index.ts"

/** 完整游戏装配：Character 先注册，确保 LifeEvents 读取推进后的年龄。 */
export interface GameSnapshot extends GameplayState {
  readonly time: CalendarTime
  readonly player: { readonly character: CharacterState | null }
  readonly world: WorldState | null
  readonly rng: RngState
}

/** 各 Owner 发布的完整游戏事实；协议消息单独订阅。 */
export type PublicGameEvent =
  | { readonly type: "battle.resolved"; readonly report: BattleReport }
  | LifeEventFact
  | Exclude<CultivationEvent, { type: "command.rejected" }>
  | ({ readonly type: "resource.changed" } & ResourceChangedPayload)
  | ({ readonly type: "technique.learned" } & TechniqueLearnedPayload)
  | ({ readonly type: "technique.activated" } & TechniqueActivatedPayload)
  | InventoryEvent
  | ExplorationEvent
  | ForgingEvent
  | SectEvent
  | SanctuaryEvent
  | PagodaEvent
  | FlagEvent
  | ({ readonly type: "time.advanced" } & TimeAdvancedPayload)
  | ({ readonly type: "time.season_advanced" } & SeasonAdvancedPayload)
  | ({ readonly type: "character.died" } & CharacterDiedPayload)
  | ({ readonly type: "command.rejected" } & CommandRejectedPayload)

/** Tick 协议消息（core.* 前缀，不进入公开事件流） */
const PROTOCOL_MESSAGE_TYPES = new Set<string>([
  tickStarted.type,
  tickCompleted.type,
  tickInterrupted.type,
])

export interface GameRuntimeRestoreState extends GameplayState {
  readonly ticks: number
  readonly character: CharacterState
  readonly world: WorldState
  readonly rng: RngState
}

export interface CreateGameRuntimeOptions extends GameplayOptions {
  /** 本局原始种子：构造期经 Rebirth 投胎链开局（与 createNewGame 同口径） */
  readonly seed?: number
  /** 可选角色姓名（真随机抽取或玩家在投胎页编辑，不消耗游戏内 RNG）。 */
  readonly characterName?: string
  /** 存档恢复：直接回填各 Slice，跳过 Rebirth（与 seed 二选一） */
  readonly restore?: GameRuntimeRestoreState
  /** 提供时覆盖默认生命内容表（测试注入小寿元参数加速终局） */
  readonly life?: RebirthModuleOptions["life"]
  /** 提供时覆盖默认世界参数表（测试注入小表验证抽取与分布） */
  readonly world?: WorldModuleOptions["tables"]
  /** 额外中断谓词；不能覆盖角色死亡时的强制中断。 */
  readonly interrupted?: () => boolean
}

export interface DispatchOutcomeView<TResult> {
  readonly events: readonly PublicGameEvent[]
  readonly snapshot: GameSnapshot
  readonly result: TResult
}

export interface GameRuntime {
  /** 推进若干 Tick：返回公开事件流、最新快照与执行详情 */
  advanceTicks(amount: number): {
    events: readonly PublicGameEvent[]
    snapshot: GameSnapshot
    executedTicks: number
    interrupted: boolean
  }
  /** 通用命令派发（UI / Simulator 经此访问全部公开命令） */
  dispatch<TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ): DispatchOutcomeView<TResult>
  /** 通用只读查询（UI / Simulator 经此访问全部公开查询） */
  query<TType extends string, TPayload, TResult>(
    query: Query<TType, TPayload, TResult>,
  ): TResult
  /** 只读快照 */
  getSnapshot(): GameSnapshot
  /** 订阅公开游戏事件 */
  subscribe(listener: (event: PublicGameEvent) => void): () => void
  /** 订阅全部总线消息（含 core.* 协议消息，调试 / 进度 UI 用） */
  subscribeRaw(listener: (type: string, payload: unknown) => void): () => void
  /** 每次命令完成后通知完整快照，适合 UI 更新。 */
  subscribeSnapshot(listener: (snapshot: GameSnapshot) => void): () => void
  getStatus(): RuntimeStatus
  dispose(): void
}

/** 把总线事件信封还原为公开事件对象（键序与旧 DomainEvent 一致） */
function restoreEvent(envelope: QueuedEvent): PublicGameEvent {
  if (envelope.type === timeAdvanced.type) {
    const payload = envelope.payload as TimeAdvancedPayload
    return { type: "time.advanced", from: payload.from, to: payload.to }
  }
  if (envelope.type === seasonAdvanced.type) {
    const payload = envelope.payload as SeasonAdvancedPayload
    return { type: "time.season_advanced", from: payload.from, to: payload.to }
  }
  if (envelope.type === characterDied.type) {
    const payload = envelope.payload as CharacterDiedPayload
    return {
      type: "character.died",
      characterId: payload.characterId,
      cause: payload.cause,
      age: payload.age,
      atYear: payload.atYear,
    }
  }
  if (envelope.type === commandRejected.type) {
    const payload = envelope.payload as CommandRejectedPayload
    if (payload.code === undefined) {
      return { type: "command.rejected", command: payload.command, reason: payload.reason }
    }
    // 键序与旧 RuntimeGame 带 code 的拒绝事件一致（type, command, code, reason）
    return {
      type: "command.rejected",
      command: payload.command,
      code: payload.code,
      reason: payload.reason,
    }
  }
  switch (envelope.type) {
    case "battle.resolved":
    case "life_event.triggered":
    case "life_event.outcome_resolved":
    case "cultivation.gained":
    case "cultivation.breakthrough_attempted":
    case "cultivation.phase_advanced":
    case "cultivation.stage_advanced":
    case "cultivation.breakthrough_failed":
    case "resource.changed":
    case "technique.learned":
    case "technique.activated":
    case "inventory.item_acquired":
    case "inventory.equipment_changed":
    case "inventory.consumable_used":
    case "inventory.recipe_crafted":
    case "inventory.item_consumed":
    case "exploration.started":
    case "exploration.completed":
    case "forging.currency_changed":
    case "forging.equipment_forged":
    case "forging.equipment_salvaged":
    case "sect.joined":
    case "sect.left":
    case "sect.promoted":
    case "sect.contribution_changed":
    case "sect.mission_completed":
    case "sect.treasury_purchased":
    case "sanctuary.facility_upgraded":
    case "sanctuary.beast_unlocked":
    case "sanctuary.beast_evolved":
    case "sanctuary.beast_deployed":
    case "sanctuary.natal_condensed":
    case "sanctuary.natal_tempered":
    case "sanctuary.periodic_yield":
    case "pagoda.challenge_started":
    case "pagoda.floor_cleared":
    case "pagoda.challenge_failed":
    case "pagoda.swept":
    case "flag.set":
    case "flag.unset":
      // 总线信封来自已注册 Owner 的类型化 Event API；保留 payload 字段原始顺序。
      return { type: envelope.type, ...envelope.payload as Record<string, unknown> } as PublicGameEvent
  }
  throw new RangeError(`未注册的公开事件类型：${envelope.type}`)
}

export function createGameRuntime(options: CreateGameRuntimeOptions = {}): GameRuntime {
  if (options.seed === undefined && options.restore === undefined) {
    throw new RangeError("createGameRuntime 需要 seed（新开局）或 restore（存档恢复）")
  }
  if (options.seed !== undefined && options.restore !== undefined) {
    throw new RangeError("seed 与 restore 互斥：新开局与存档恢复二选一")
  }

  const bus = new CoreBus()

  // —— 注册顺序契约：rng → character → world → rebirth ——
  const rngModule = new RngModule(
    options.restore ? options.restore.rng : createRngState(requireSeed(options)),
  )
  rngModule.register(bus)
  const characterModule = new CharacterModule()
  characterModule.register(bus)
  const worldModule = new WorldModule(options.world ? { tables: options.world } : {})
  worldModule.register(bus)
  new RebirthModule(options.life ? { life: options.life } : {}).register(bus)

  if (options.restore !== undefined) {
    characterModule.restore(options.restore.character)
    worldModule.restore(options.restore.world)
  }

  const gameplaySnapshot = assembleGameplay(bus, options, options.restore)

  const snapshot = (): GameSnapshot => ({
    ...gameplaySnapshot(),
    time: bus.executeQuery(runQuery(currentTimeQuery, undefined)),
    player: { character: bus.executeQuery(runQuery(characterSnapshotQuery, undefined)) },
    world: bus.executeQuery(runQuery(worldStateQuery, undefined)),
    rng: bus.executeQuery(runQuery(rngStateQuery, undefined)),
  })

  const interrupted = () => bus.executeQuery(runQuery(gameplayBlocker, undefined)) !== null
    || (options.interrupted?.() ?? false)

  const clock = new ClockModule({
    // 终局封锁：经 Character 公开查询读取死亡状态和描述。
    blocked: () => bus.executeQuery(runQuery(gameplayBlocker, undefined)),
    interrupted,
    // 拒绝事件携带外部命令形状（旧 GameCommand 形态透传）
    commandCarrier: (payload) => ({ type: "time.advance", amount: payload.amount }),
  })
  clock.register(bus)
  if (options.restore !== undefined) {
    clock.restore({ ticks: options.restore.ticks })
  }

  const kernel: RuntimeKernel<GameSnapshot, PublicGameEvent> = {
    getSnapshot: snapshot,
    isPublicGameEvent: (type) => !PROTOCOL_MESSAGE_TYPES.has(type),
    restoreEvent,
  }
  const runtime = new Runtime(bus, kernel)

  // 新开局：构造期经 Rebirth 投胎链（角色后生成世界，保持随机消耗序）
  if (options.seed !== undefined) {
    const normalizedName = options.characterName?.trim()
    bus.dispatchCommand(issueCommand(
      rebirthCreateCharacter,
      normalizedName ? { name: normalizedName } : undefined,
    ))
    bus.dispatchCommand(issueCommand(worldGenerate, undefined))
  }

  // 装配完成后才读取 Clock / Character，并处理旧快照中气血为零的角色。
  bus.dispatchCommand(issueCommand(resourcesSynchronize, undefined))
  return {
    advanceTicks(amount) {
      const { events, snapshot, result } = runtime.advanceTicks(amount)
      return { events, snapshot, ...result }
    },
    dispatch: command => runtime.dispatch(command),
    query: (query) => runtime.query(query),
    getSnapshot: () => runtime.getSnapshot(),
    subscribe: (listener) => runtime.subscribe(listener),
    subscribeRaw: (listener) => runtime.subscribeRaw(listener),
    subscribeSnapshot: (listener) => runtime.subscribeSnapshot(listener),
    getStatus: () => runtime.getStatus(),
    dispose: () => runtime.dispose(),
  }
}

/** seed/restore 互斥已在前置校验：restore 分支不会走到这里 */
function requireSeed(options: CreateGameRuntimeOptions): number {
  if (options.seed === undefined) {
    throw new RangeError("restore 分支不应读取 seed")
  }
  return options.seed
}
