/**
 * Command 契约定义（核心层通用基础设施，不含任何游戏规则）。
 *
 * 一个 Command 表示「请求某 Module 执行行为」：
 * - 恰好对应一个 Owner Handler（注册期唯一性由 CoreBus 强制）；
 * - TPayload 为入参（无参数命令用 void）；
 * - TResult 为同步执行结果；
 * - 拒绝 / 失败也走正常返回值（稳定错误类型），总线不把业务失败当异常。
 *
 * 类型标记（CommandTag）保证不同 (TPayload, TResult) 组合的
 * CommandDefinition 互不兼容，防止误注册错签名的 handler。
 */

declare const commandTag: unique symbol

interface CommandTag<TPayload, TResult> {
  readonly [commandTag]: readonly [TPayload, TResult]
}

export interface CommandDefinition<TType extends string, TPayload = void, TResult = void> {
  readonly kind: "command"
  readonly type: TType
  readonly [commandTag]?: CommandTag<TPayload, TResult>
}

export interface Command<TType extends string, TPayload = void, TResult = void> {
  readonly type: TType
  readonly payload: TPayload
  readonly [commandTag]?: CommandTag<TPayload, TResult>
}

/** 构造 Command 定义（唯一入口，保证 kind 正确）。 */
export function defineCommand<TType extends string, TPayload = void, TResult = void>(
  type: TType,
): CommandDefinition<TType, TPayload, TResult> {
  return { kind: "command", type }
}

/** 构造 Command 实例。 */
export function issueCommand<TType extends string, TPayload, TResult>(
  definition: CommandDefinition<TType, TPayload, TResult>,
  payload: TPayload,
): Command<TType, TPayload, TResult> {
  return { type: definition.type, payload }
}
