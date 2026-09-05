/**
 * modules/genesis 唯一公开出口：只导出 Public API 与注册入口，
 * 不导出内部实现细节。
 */
export { GenesisModule } from "./Module.ts"
export type { GenesisState } from "./StateSchema.ts"
export { genesisNewGame } from "./Command.ts"
export type { GenesisNewGameResult } from "./Command.ts"
export type { GenesisEvent } from "./Events.ts"
export type { GenesisQuery } from "./Query.ts"
