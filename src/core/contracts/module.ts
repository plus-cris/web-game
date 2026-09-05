import type { Command, CommandDefinition } from "./command.ts"
import type { Event, EventDefinition, EventHandler, Unsubscribe } from "./event.ts"
import type { Query, QueryDefinition } from "./query.ts"

/** 模块只通过此端口注册 Owner API、调度命令、查询和订阅事实。 */
export interface ModuleBus {
  registerCommand<TType extends string, TPayload, TResult>(
    definition: CommandDefinition<TType, TPayload, TResult>,
    handler: (payload: TPayload) => TResult,
  ): void
  dispatchCommand<TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ): TResult
  registerQuery<TType extends string, TPayload, TResult>(
    definition: QueryDefinition<TType, TPayload, TResult>,
    handler: (payload: TPayload) => TResult,
  ): void
  executeQuery<TType extends string, TPayload, TResult>(
    query: Query<TType, TPayload, TResult>,
  ): TResult
  publishEvent<TType extends string, TPayload>(event: Event<TType, TPayload>): void
  subscribe<TType extends string, TPayload>(
    definition: EventDefinition<TType, TPayload>,
    handler: EventHandler<TPayload>,
  ): Unsubscribe
}

/** 装配层按依赖顺序注册；Core 不识别任何具体业务模块。 */
export interface GameModule {
  register(bus: ModuleBus): void
}
