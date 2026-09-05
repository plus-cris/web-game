/**
 * Event 契约定义（核心层通用基础设施）。
 *
 * 一个 Event 表示「已经发生的事实」：
 * - 允许零到多个订阅者（顺序 = 订阅顺序，由 CoreBus 强制稳定）；
 * - Event 不承担请求职责——订阅者不得向发布方回传数据；
 * - 顶层发布同步排空队列；订阅者中的嵌套发布只入队，交给外层 FIFO 处理。
 */

declare const eventTag: unique symbol

interface EventTag<TPayload> {
  readonly [eventTag]: readonly [TPayload]
}

export interface EventDefinition<TType extends string, TPayload = void> {
  readonly kind: "event"
  readonly type: TType
  readonly [eventTag]?: EventTag<TPayload>
}

export interface Event<TType extends string, TPayload = void> {
  readonly type: TType
  readonly payload: TPayload
  readonly [eventTag]?: EventTag<TPayload>
}

/** 构造 Event 定义（唯一入口，保证 kind 正确）。 */
export function defineEvent<TType extends string, TPayload = void>(
  type: TType,
): EventDefinition<TType, TPayload> {
  return { kind: "event", type }
}

/** 构造 Event 实例。 */
export function emitEvent<TType extends string, TPayload>(
  definition: EventDefinition<TType, TPayload>,
  payload: TPayload,
): Event<TType, TPayload> {
  return { type: definition.type, payload }
}

/** 取消订阅句柄：调用后该订阅者不再收到后续事件。 */
export type Unsubscribe = () => void

export interface EventHandler<TPayload> {
  (payload: TPayload): void
}
