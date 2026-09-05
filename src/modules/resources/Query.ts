import { defineQuery } from "../../core/contracts/query.ts"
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
