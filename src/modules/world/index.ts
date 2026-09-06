/**
 * modules/world 唯一公开出口：只导出 Public API 与注册入口，
 * 不导出内部实现细节。
 */
export { WorldModule } from "./Module.ts"
export type { WorldModuleOptions } from "./Module.ts"
export type { QiConcentrationId, WorldBackgroundId, WorldState } from "./StateSchema.ts"
export { worldGenerate } from "./Command.ts"
export type { WorldEvent } from "./Events.ts"
export { worldStateQuery } from "./Query.ts"

export type { WorldTablesConfig } from "../../engine/world/world.types.ts"
export { validateWorldTables } from "../../systems/world/validateWorldTables.ts"
