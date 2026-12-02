/**
 * modules/resources 唯一公开出口：只导出 Public API 与注册入口，
 * 不导出内部实现细节。
 */
export { ResourcesModule } from "./Module.ts"
export type { ResourcesModuleOptions } from "./Module.ts"
export type { ResourceId, ResourcesState } from "./StateSchema.ts"
export { resourcesApplyChange, resourcesInitialize } from "./Command.ts"
export type { ResourcesApplyChangePayload } from "./Command.ts"
export { resourceChanged } from "./Events.ts"
export type { ResourceChangedPayload } from "./Events.ts"
export { resourcesStateQuery, resourcesValueQuery } from "./Query.ts"
export type { ResourcesValuePayload } from "./Query.ts"

export { RESOURCE_IDS } from "../../engine/resources/resource.types.ts"
