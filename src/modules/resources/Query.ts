import { defineQuery } from "../../core/index.ts"
import type { ResourceId, ResourcesState } from "./StateSchema.ts"

/**
 * Resources Module 只读查询。
 *
 * - resources.state：全部资源当前值（只读视图）；
 * - resources.value：单项资源当前值。
 *
 * Query 不修改 State、不消费 RNG、不产生 Event。
 */
export const resourcesStateQuery = defineQuery<"resources.state", void, ResourcesState>(
  "resources.state",
)

export interface ResourcesValuePayload {
  readonly resource: ResourceId
}

export const resourcesValueQuery = defineQuery<
  "resources.value",
  ResourcesValuePayload,
  number
>("resources.value")

import type { ResourcesConfig } from "./resource.types.ts"
import type { ShieldSource } from "../battle/index.ts"
import type { WorldProtectionState } from "./WorldProtection.ts"
export interface ResourceBattleContext {
  readonly maxHp: number; readonly maxQi: number; readonly shieldPower: number
  readonly shields: readonly ShieldSource[]; readonly season: number
  readonly characterId: string; readonly year: number; readonly alive: boolean
}
export const resourceCapsQuery = defineQuery<"resources.caps", void, ResourcesConfig>("resources.caps")
export const worldProtectionQuery = defineQuery<"resources.world_protection", void, WorldProtectionState>("resources.world_protection")
