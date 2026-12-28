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

export { RESOURCE_IDS } from "./resource.types.ts"
export type { ResourceDefinition, ResourcesConfig } from "./resource.types.ts"
export { settleResourceChange } from "./settleResourceChange.ts"
export type { ResourceSettlement } from "./settleResourceChange.ts"
export { validateResourcesConfig } from "./validateResourcesConfig.ts"

export { resourcesSynchronize, resourcesRestorePercent } from "./Command.ts"
export { resourceCapsQuery, worldProtectionQuery } from "./Query.ts"
export type { ResourceBattleContext } from "./Query.ts"
export { withResourceCaps } from "./StateSchema.ts"
export * from "./WorldProtection.ts"
