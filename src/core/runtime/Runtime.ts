/** 兼容迁移前的导入路径；新消费者统一使用 core/index.ts 或 runtime/index.ts。 */
export { Runtime } from "./Module.ts"
export type { RuntimeKernel, RuntimeAPI } from "./Module.ts"
export type { DispatchOutcome } from "./Command.ts"
export type { GameEventListener } from "./Events.ts"
