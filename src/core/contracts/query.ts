/**
 * Query 契约定义（核心层通用基础设施）。
 *
 * 一个 Query 表示「只读查询」：
 * - 恰好对应一个 Handler（注册期唯一性由 CoreBus 强制）；
 * - Handler 不得修改 State、不得消费 RNG、不得发布 Event
 *  （Bus 拦截命令、事件与注册副作用；直接 State 写入仍由 Owner 测试保证）；
 * - 派生值经 Query 返回，不重复持久化。
 */

declare const queryTag: unique symbol

interface QueryTag<TPayload, TResult> {
  readonly [queryTag]: readonly [TPayload, TResult]
}

export interface QueryDefinition<TType extends string, TPayload = void, TResult = void> {
  readonly kind: "query"
  readonly type: TType
  readonly [queryTag]?: QueryTag<TPayload, TResult>
}

export interface Query<TType extends string, TPayload = void, TResult = void> {
  readonly type: TType
  readonly payload: TPayload
  readonly [queryTag]?: QueryTag<TPayload, TResult>
}

/** 构造 Query 定义（唯一入口，保证 kind 正确）。 */
export function defineQuery<TType extends string, TPayload = void, TResult = void>(
  type: TType,
): QueryDefinition<TType, TPayload, TResult> {
  return { kind: "query", type }
}

/** 构造 Query 实例。 */
export function runQuery<TType extends string, TPayload, TResult>(
  definition: QueryDefinition<TType, TPayload, TResult>,
  payload: TPayload,
): Query<TType, TPayload, TResult> {
  return { type: definition.type, payload }
}
