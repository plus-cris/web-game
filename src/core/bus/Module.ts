import type { CommandHandler } from "./Command.ts"
import type { QueryHandler } from "./Query.ts"
import type { QueuedEvent } from "./Events.ts"
import type { Command, CommandDefinition, ModuleBus } from "../contracts/index.ts"
import type {
  Event,
  EventDefinition,
  EventHandler,
  Unsubscribe,
} from "../contracts/index.ts"
import type { Query, QueryDefinition } from "../contracts/index.ts"
import {
  DuplicateCommandHandlerError,
  DuplicateEventSubscriptionError,
  DuplicateQueryHandlerError,
  MissingCommandHandlerError,
  MissingQueryHandlerError,
  QuerySideEffectError,
  EngineReentrancyError,
} from "../contracts/index.ts"

/**
 * CoreBus：类型安全、同步、确定性的消息总线（核心层通用基础设施）。
 *
 * 三条不变式：
 * 1. 一个 Command 恰好一个 Owner Handler（无 / 重复注册均显式抛错）；
 * 2. 一个 Query 恰好一个 Handler（同上）；
 * 3. Event 允许零到多个订阅者，按订阅顺序同步执行。
 *
 * 同步语义（Sequential Resolution 的命脉）：
 * - dispatchCommand / executeQuery 同步执行并返回结果；
 * - 顶层 publishEvent 的返回点保证「本轮队列的全部订阅者已执行完」，
 *   发布方在 publish 之后读到的状态即订阅者落地后的状态；
 * - 订阅者执行中发布的新 Event 入队（FIFO 尾部），在当前 Event 的
 *   全部订阅者执行完后再处理（非重入），顺序与入队顺序严格一致；
 * - 不吞错误：Handler 抛出的异常原样传播到 dispatch / publish 调用方，
 *   总线不做重试、不做兜底。
 *
 * 确定性：相同注册序列 + 相同消息序列 ⇒ 相同的 handler 调用序列。
 * 订阅顺序即注册顺序，遍历订阅者使用注册时的数组快照——handler
 * 执行中新增的订阅只影响之后发布的事件，取消订阅对进行中的
 * 快照迭代无影响。
 *
 * 通用性：本实现不 import 任何具体游戏 Module、不识别消息名称、
 * 不含游戏数值。类型擦除只发生在注册 / 派发两个泛型边界（unknown
 * 载体 + 边界还原），边界两侧的泛型参数由同一 definition 绑定，
 * 不使用 any。
 */

/** 内部存储的已擦除 Command Handler：签名由注册边界保证 */
type InternalCommandHandler = (payload: unknown) => unknown
/** 内部存储的已擦除 Query Handler：签名由注册边界保证 */
type InternalQueryHandler = (payload: unknown) => unknown
/** 内部存储的已擦除 Event 订阅者：签名由订阅边界保证 */
type InternalEventHandler = (payload: unknown) => void

export class CoreBus implements ModuleBus {
  private readonly commands = new Map<string, InternalCommandHandler>()
  private readonly queries = new Map<string, InternalQueryHandler>()
  private readonly eventSubscribers = new Map<string, InternalEventHandler[]>()
  private allEventListeners: ((type: string, payload: unknown) => void)[] = []
  private traceSinks: QueuedEvent[][] = []
  private readonly eventQueue: QueuedEvent[] = []
  private draining = false
  private queryDepth = 0
  private commandDepth = 0

  private assertWritable(): void {
    if (this.queryDepth > 0) throw new QuerySideEffectError()
  }

  /** Runtime 只能从空闲消息边界进入，防止返回尚未落地的事件与快照。 */
  assertIdle(): void {
    if (this.draining || this.commandDepth > 0 || this.queryDepth > 0) {
      throw new EngineReentrancyError()
    }
  }

  // ---------------------------------------------------------------- Command

  registerCommand<TType extends string, TPayload, TResult>(
    definition: CommandDefinition<TType, TPayload, TResult>,
    handler: CommandHandler<TPayload, TResult>,
  ): void {
    this.assertWritable()
    if (this.commands.has(definition.type)) {
      throw new DuplicateCommandHandlerError(definition.type)
    }
    // 边界擦除：handler 签名与 definition 泛型一致，载荷类型安全
    this.commands.set(definition.type, (payload) => handler(payload as TPayload))
  }

  dispatchCommand<TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ): TResult {
    this.assertWritable()
    const handler = this.commands.get(command.type)
    if (handler === undefined) {
      throw new MissingCommandHandlerError(command.type)
    }
    // 边界还原：handler 由 registerCommand 以同泛型注册，结果类型一致
    this.commandDepth++
    try {
      return handler(command.payload) as TResult
    } finally {
      this.commandDepth--
    }
  }

  // ------------------------------------------------------------------ Query

  registerQuery<TType extends string, TPayload, TResult>(
    definition: QueryDefinition<TType, TPayload, TResult>,
    handler: QueryHandler<TPayload, TResult>,
  ): void {
    this.assertWritable()
    if (this.queries.has(definition.type)) {
      throw new DuplicateQueryHandlerError(definition.type)
    }
    this.queries.set(definition.type, (payload) => handler(payload as TPayload))
  }

  executeQuery<TType extends string, TPayload, TResult>(
    query: Query<TType, TPayload, TResult>,
  ): TResult {
    const handler = this.queries.get(query.type)
    if (handler === undefined) {
      throw new MissingQueryHandlerError(query.type)
    }
    this.queryDepth++
    try {
      return handler(query.payload) as TResult
    } finally {
      this.queryDepth--
    }
  }

  // ------------------------------------------------------------------ Event

  subscribe<TType extends string, TPayload>(
    definition: EventDefinition<TType, TPayload>,
    handler: EventHandler<TPayload>,
  ): Unsubscribe {
    this.assertWritable()
    const type = definition.type
    const existing = this.eventSubscribers.get(type) ?? []
    if (existing.includes(handler as InternalEventHandler)) {
      throw new DuplicateEventSubscriptionError(type)
    }
    this.eventSubscribers.set(type, [...existing, handler as InternalEventHandler])

    let active = true
    return () => {
      this.assertWritable()
      if (!active) return
      active = false
      const current = this.eventSubscribers.get(type)
      if (current === undefined) return
      this.eventSubscribers.set(
        type,
        current.filter((candidate) => candidate !== (handler as InternalEventHandler)),
      )
    }
  }

  /**
   * 发布事件并同步驱动 FIFO 队列：
   * 顶层调用（非 drain 中）发布后立即处理直到队列清空；
   * drain 中发布的嵌套事件入队，由外层循环继续处理。
   *
   * 错误语义：订阅者抛错时原样传播，并丢弃队列中全部剩余事件
   * （含嵌套发布的未处理事件）——已执行的部分订阅无法回滚
   * （与旧 applyEvent 链路的部分落地语义一致），调用方收到异常
   * 后需处理部分落地状态；总线自身结构保持完整，后续调用从空队列
   * 开始，不重放已失败的事件。
   */
  publishEvent<TType extends string, TPayload>(
    event: Event<TType, TPayload>,
  ): void {
    this.assertWritable()
    this.eventQueue.push({ type: event.type, payload: event.payload })
    if (this.draining) return
    this.draining = true
    try {
      for (let index = 0; index < this.eventQueue.length; index++) {
        const current = this.eventQueue[index] as QueuedEvent
        // 事务收集与全局监听先于类型订阅者执行：
        // 保证 withEventTrace 记录顺序与处理顺序严格一致
        const subscribers = [...(this.eventSubscribers.get(current.type) ?? [])]
        for (const sink of [...this.traceSinks]) {
          sink.push(current)
        }
        for (const listener of [...this.allEventListeners]) {
          listener(current.type, current.payload)
        }
        // 迭代注册顺序快照：handler 中新增订阅不影响本次迭代
        for (const subscriber of subscribers) {
          subscriber(current.payload)
        }
      }
      this.eventQueue.length = 0
    } catch (error) {
      this.eventQueue.length = 0
      throw error
    } finally {
      this.draining = false
    }
  }

  /** 时钟生命周期保护：事件处理期间不能嵌套启动 Tick 循环。 */
  isDraining(): boolean {
    return this.draining
  }

  // ------------------------------------------------------- 通用消息审计能力

  /**
   * 订阅全部事件（不限类型），按处理顺序回调。
   * 用途：内部消息审计；UI 通过 Runtime 在命令完成后接收通知。
   * 与按类型订阅共用同一份顺序保证（处理顺序 = 队列顺序）。
   */
  subscribeAll(listener: (type: string, payload: unknown) => void): Unsubscribe {
    this.assertWritable()
    // 独立注册句柄：相同函数两次注册，退订一个不影响另一个。
    const entry = (type: string, payload: unknown): void => listener(type, payload)
    this.allEventListeners.push(entry)
    let active = true
    return () => {
      this.assertWritable()
      if (!active) return
      active = false
      this.allEventListeners = this.allEventListeners.filter(
        (candidate) => candidate !== entry,
      )
    }
  }

  /**
   * 事务收集：执行 fn 期间经总线处理的全部事件按处理顺序记录，
   * 返回 { result, events }。fn 结束后停止收集。
   * 事件记录形态为 { type, payload } 信封（已擦除），由组合层还原。
   */
  withEventTrace<T>(fn: () => T): { result: T; events: readonly QueuedEvent[] } {
    const collected: QueuedEvent[] = []
    this.traceSinks.push(collected)
    try {
      const result = fn()
      return { result, events: [...collected] }
    } finally {
      this.traceSinks = this.traceSinks.filter((sink) => sink !== collected)
    }
  }
}
