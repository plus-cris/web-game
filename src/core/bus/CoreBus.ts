/** 兼容旧导入路径；新消费者使用 bus/index.ts。 */
export { CoreBus } from "./Module.ts"
export type { CommandHandler } from "./Command.ts"
export type { QueryHandler } from "./Query.ts"
export type { QueuedEvent } from "./Events.ts"
