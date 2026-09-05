import {
  CoreBus, Runtime, issueCommand, runQuery, commandRejected, currentYearQuery,
  ClockModule,
  timeAdvanced,
  tickCompleted,
  tickInterrupted,
  tickStarted,
} from "../core/index.ts"
import type { Command, Query, QueuedEvent, RuntimeKernel, RuntimeStatus } from "../core/index.ts"
import { RngModule, createRngState, rngStateQuery } from "../modules/rng/index.ts"
import type { RngState } from "../modules/rng/index.ts"
import { ReincarnationModule } from "../modules/reincarnation/index.ts"
import { CharacterModule, characterSnapshotQuery } from "../modules/character/index.ts"
import type { CharacterState } from "../modules/character/index.ts"
import { LifeModule, characterDied, lifeEndgameBlockerQuery, lifeStateQuery } from "../modules/life/index.ts"
import type { LifeState, LifeModuleOptions } from "../modules/life/index.ts"
import { WorldModule, worldStateQuery } from "../modules/world/index.ts"
import type { WorldState, WorldModuleOptions } from "../modules/world/index.ts"
import { GenesisModule, genesisNewGame } from "../modules/genesis/index.ts"

/**
 * Composition Root（模块装配层）。
 *
 * 本文件允许 import Core 与各 Module 的公开 index.ts 并完成注册，
 * 但不得实现任何游戏规则——规则全部在各 Owner Module 内。
 *
 * 注册顺序契约（time.advanced 订阅者按注册顺序同步执行）：
 *   rng → character → life → world → reincarnation → genesis → clock
 * Character 必须先于依赖「当年年龄」的模块（life-events 迁入后同样
 * 排在 Character 之后）注册。
 *
 * 迁移期说明（切片 4）：快照组合已迁移切片（time / character /
 * life / world / rng）；cultivation / resources / techniques /
 * flags / eventHistory 随各自模块迁入后扩展。
 */

/** 迁移期快照：已迁移 State Slice 的只读组合 */
export interface GameSnapshot {
  readonly time: { readonly year: number }
  readonly player: { readonly character: CharacterState | null }
  readonly life: LifeState | null
  readonly world: WorldState | null
  readonly rng: RngState
}

/** 公开游戏事件（迁移期：time.advanced / character.died / command.rejected） */
export type PublicGameEvent =
  | { readonly type: "time.advanced"; readonly from: number; readonly to: number }
  | {
      readonly type: "character.died"
      readonly characterId: string
      readonly cause: "寿尽"
      readonly age: number
      readonly atYear: number
    }
  | {
      readonly type: "command.rejected"
      readonly command: unknown
      readonly reason: string
      readonly code?: string
    }

/** Tick 协议消息（core.* 前缀，不进入公开事件流） */
const PROTOCOL_MESSAGE_TYPES = new Set<string>([
  tickStarted.type,
  tickCompleted.type,
  tickInterrupted.type,
])

export interface GameRuntimeRestoreState {
  readonly year: number
  readonly character: CharacterState
  readonly life: LifeState
  readonly world: WorldState
  readonly rng: RngState
}

export interface CreateGameRuntimeOptions {
  /** 本局原始种子：构造期经 genesis 投胎链开局（与 createNewGame 同口径） */
  readonly seed?: number
  /** 存档恢复：直接回填各 Slice，跳过 genesis（与 seed 二选一） */
  readonly restore?: GameRuntimeRestoreState
  /** 提供时覆盖默认生命内容表（测试注入小寿元参数加速终局） */
  readonly life?: LifeModuleOptions["life"]
  /** 提供时覆盖默认世界参数表（测试注入小表验证抽取与分布） */
  readonly world?: WorldModuleOptions["tables"]
  /** 覆盖终局中断谓词（默认：life 状态为 dead 时中断剩余 Tick） */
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
    const payload = envelope.payload as TimeAdvancedShape
    return { type: "time.advanced", from: payload.from, to: payload.to }
  }
  if (envelope.type === characterDied.type) {
    const payload = envelope.payload as CharacterDiedShape
    return {
      type: "character.died",
      characterId: payload.characterId,
      cause: payload.cause,
      age: payload.age,
      atYear: payload.atYear,
    }
  }
  if (envelope.type === commandRejected.type) {
    const payload = envelope.payload as CommandRejectedShape
    if (payload.code === undefined) {
      return { type: "command.rejected", command: payload.command, reason: payload.reason }
    }
    // 键序与旧 GameEngine 带 code 的拒绝事件一致（type, command, code, reason）
    return {
      type: "command.rejected",
      command: payload.command,
      code: payload.code,
      reason: payload.reason,
    }
  }
  throw new RangeError(`未注册的公开事件类型：${envelope.type}`)
}

interface TimeAdvancedShape {
  readonly from: number
  readonly to: number
}

interface CharacterDiedShape {
  readonly characterId: string
  readonly cause: "寿尽"
  readonly age: number
  readonly atYear: number
}

interface CommandRejectedShape {
  readonly command: unknown
  readonly reason: string
  readonly code?: string
}

export function createGameRuntime(options: CreateGameRuntimeOptions = {}): GameRuntime {
  if (options.seed === undefined && options.restore === undefined) {
    throw new RangeError("createGameRuntime 需要 seed（新开局）或 restore（存档恢复）")
  }
  if (options.seed !== undefined && options.restore !== undefined) {
    throw new RangeError("seed 与 restore 互斥：新开局与存档恢复二选一")
  }

  const bus = new CoreBus()

  // —— 注册顺序契约：rng → character → life → world → reincarnation → genesis ——
  const rngModule = new RngModule(
    options.restore ? options.restore.rng : createRngState(requireSeed(options)),
  )
  rngModule.register(bus)
  const characterModule = new CharacterModule()
  characterModule.register(bus)
  const lifeModule = new LifeModule(options.life ? { life: options.life } : {})
  lifeModule.register(bus)
  const worldModule = new WorldModule(options.world ? { tables: options.world } : {})
  worldModule.register(bus)
  new ReincarnationModule().register(bus)
  new GenesisModule().register(bus)

  if (options.restore !== undefined) {
    characterModule.restore(options.restore.character)
    lifeModule.restore(options.restore.life)
    worldModule.restore(options.restore.world)
  }

  const snapshot = (): GameSnapshot => ({
    time: bus.executeQuery(runQuery(currentYearQuery, undefined)),
    player: { character: bus.executeQuery(runQuery(characterSnapshotQuery, undefined)) },
    life: bus.executeQuery(runQuery(lifeStateQuery, undefined)),
    world: bus.executeQuery(runQuery(worldStateQuery, undefined)),
    rng: bus.executeQuery(runQuery(rngStateQuery, undefined)),
  })

  const interrupted =
    options.interrupted ??
    (() => {
      return bus.executeQuery(runQuery(lifeEndgameBlockerQuery, undefined)) !== null
    })

  const clock = new ClockModule({
    // 终局封锁：life 终局查询经总线接线（封锁规则文本归 life Owner）
    blocked: () => bus.executeQuery(runQuery(lifeEndgameBlockerQuery, undefined)),
    interrupted,
    // 拒绝事件携带外部命令形状（旧 GameCommand 形态透传）
    commandCarrier: (payload) => ({ type: "time.advance", amount: payload.amount }),
  })
  clock.register(bus)
  if (options.restore !== undefined) {
    clock.restore({ year: options.restore.year })
  }

  const kernel: RuntimeKernel<GameSnapshot, PublicGameEvent> = {
    getSnapshot: snapshot,
    isPublicGameEvent: (type) => !PROTOCOL_MESSAGE_TYPES.has(type),
    restoreEvent,
  }
  const runtime = new Runtime(bus, kernel)

  // 新开局：构造期经 genesis 投胎链（与旧 createNewGame 同一消耗序）
  if (options.seed !== undefined) {
    bus.dispatchCommand(issueCommand(genesisNewGame, undefined))
  }

  return {
    advanceTicks(amount) {
      const outcome = runtime.advanceTicks(amount)
      const detail = outcome.result
      return {
        events: outcome.events,
        snapshot: outcome.snapshot,
        executedTicks: detail.executedTicks,
        interrupted: detail.interrupted,
      }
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

/** seed/restore 互斥已在前置校验：restore 分支不会走到这里 */
function requireSeed(options: CreateGameRuntimeOptions): number {
  if (options.seed === undefined) {
    throw new RangeError("restore 分支不应读取 seed")
  }
  return options.seed
}
