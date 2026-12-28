import type { CoreBus, QueuedEvent } from "../bus/index.ts"
import { EngineReentrancyError, issueCommand } from "../contracts/index.ts"
import type { Command, Query, Unsubscribe } from "../contracts/index.ts"
import { advanceTicksCommand } from "../clock/index.ts"
import type { AdvanceTicksResult } from "../clock/index.ts"
import type { DispatchOutcome, RuntimeCommands } from "./Command.ts"
import type { RuntimeQueries } from "./Query.ts"
import type {
  GameEventListener, RawEventListener, RuntimeSubscriptions, SnapshotListener,
} from "./Events.ts"
import type { RuntimeStatus } from "./StateSchema.ts"
import { copyInputData, copyReadonlyData } from "./ReadonlyData.ts"

/** 组合层通过各 Owner Query 组合数据，Core 不认识业务状态或游戏规则。 */
export interface RuntimeKernel<TSnapshot, TGameEvent> {
  getSnapshot(): TSnapshot
  isPublicGameEvent(type: string): boolean
  restoreEvent(event: QueuedEvent): TGameEvent
}

export interface RuntimeAPI<TSnapshot, TGameEvent>
  extends RuntimeCommands<TSnapshot, TGameEvent>, RuntimeQueries<TSnapshot>,
    RuntimeSubscriptions<TSnapshot, TGameEvent> {
  dispose(): void
}

interface ListenerEntry<T> { readonly listener: T }

/**
 * 引擎面向 UI / Simulator 的入口。
 * 命令同步完成后，按原始消息顺序交付通知，最后交付一次完整快照。
 * 通知期间允许查询，禁止重入命令；UI 错误不会中断模块结算。
 * 内部模块互相调度应使用 ModuleBus，不能绕回 Runtime。
 */
export class Runtime<TSnapshot, TGameEvent> implements RuntimeAPI<TSnapshot, TGameEvent> {
  private status: RuntimeStatus = "ready"
  private readonly eventListeners = new Set<ListenerEntry<GameEventListener<TGameEvent>>>()
  private readonly rawListeners = new Set<ListenerEntry<RawEventListener>>()
  private readonly snapshotListeners = new Set<ListenerEntry<SnapshotListener<TSnapshot>>>()

  constructor(
    private readonly bus: CoreBus,
    private readonly kernel: RuntimeKernel<TSnapshot, TGameEvent>,
  ) {}

  dispatch<TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ): DispatchOutcome<TGameEvent, TSnapshot, TResult> {
    this.assertReady()
    this.bus.assertIdle()
    const isolatedCommand = copyInputData(command)
    this.status = "dispatching"
    try {
      const trace = this.bus.withEventTrace(() => this.bus.dispatchCommand(isolatedCommand))
      // 整批复制公开事实；无 raw 订阅时不复制内部协议信封。
      // 总线仍逐 Tick 执行全部订阅者，模拟器与界面共用相同结果。
      const rawEvents = this.rawListeners.size > 0 ? copyReadonlyData(trace.events) : []
      const gameEvents = copyReadonlyData(trace.events
        .filter(raw => this.kernel.isPublicGameEvent(raw.type))
        .map(raw => this.kernel.restoreEvent(raw)))
      const outcome = Object.freeze({
        result: copyReadonlyData(trace.result),
        events: gameEvents,
        snapshot: this.getSnapshot(),
      })
      if (this.rawListeners.size === 0 && this.eventListeners.size === 0 && this.snapshotListeners.size === 0) return outcome
      this.status = "notifying"
      const errors: unknown[] = []
      // 本轮通知使用注册快照，通知期间增删订阅从下次 dispatch 生效。
      const rawListeners = [...this.rawListeners]
      const eventListeners = [...this.eventListeners]
      const snapshotListeners = [...this.snapshotListeners]
      const notify = (callback: () => void): void => {
        try {
          callback()
        } catch (error) {
          errors.push(error)
        }
      }
      if (rawListeners.length > 0) {
        let gameEventIndex = 0
        for (const raw of rawEvents) {
          for (const { listener } of rawListeners) notify(() => listener(raw.type, raw.payload))
          if (this.kernel.isPublicGameEvent(raw.type)) {
            const event = gameEvents[gameEventIndex++]!
            for (const { listener } of eventListeners) notify(() => listener(event))
          }
        }
      } else {
        for (const event of gameEvents) {
          for (const { listener } of eventListeners) notify(() => listener(event))
        }
      }
      for (const { listener } of snapshotListeners) notify(() => listener(outcome.snapshot))
      if (errors.length > 0) {
        throw new AggregateError(errors, "命令已完成，但 Runtime 监听器执行失败；游戏状态未回滚")
      }
      return outcome
    } finally {
      this.status = "ready"
    }
  }

  advanceTicks(amount: number): DispatchOutcome<TGameEvent, TSnapshot, AdvanceTicksResult> {
    return this.dispatch(issueCommand(advanceTicksCommand, { amount }))
  }

  query<TType extends string, TPayload, TResult>(query: Query<TType, TPayload, TResult>): TResult {
    this.assertActive()
    return copyReadonlyData(this.bus.executeQuery(copyInputData(query)))
  }

  getSnapshot(): TSnapshot {
    this.assertActive()
    return copyReadonlyData(this.kernel.getSnapshot())
  }

  getStatus(): RuntimeStatus {
    return this.status
  }

  subscribe(listener: GameEventListener<TGameEvent>): Unsubscribe {
    return this.addListener(this.eventListeners, listener)
  }

  subscribeRaw(listener: RawEventListener): Unsubscribe {
    return this.addListener(this.rawListeners, listener)
  }

  subscribeSnapshot(listener: SnapshotListener<TSnapshot>): Unsubscribe {
    return this.addListener(this.snapshotListeners, listener)
  }

  /** 释放 UI 引用；持久状态仍由各 Owner 管理，dispose 不写游戏状态。 */
  dispose(): void {
    if (this.status === "disposed") return
    this.assertReady()
    this.eventListeners.clear()
    this.rawListeners.clear()
    this.snapshotListeners.clear()
    this.status = "disposed"
  }

  private addListener<T>(listeners: Set<ListenerEntry<T>>, listener: T): Unsubscribe {
    this.assertActive()
    const entry = { listener }
    listeners.add(entry)
    return () => { listeners.delete(entry) }
  }

  private assertActive(): void {
    if (this.status === "disposed") throw new Error("Runtime 已释放")
  }

  private assertReady(): void {
    this.assertActive()
    if (this.status !== "ready") throw new EngineReentrancyError()
  }
}
