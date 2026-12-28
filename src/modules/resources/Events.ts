import { defineEvent } from "../../core/index.ts"
import type { ResourceId } from "./StateSchema.ts"

/**
 * Resources Module 拥有并发布的公开事件。
 *
 * resource.changed：一个 resource.change 效果恰好产生一条（v0.9）。
 * payload 键序 characterId → resource → before → requestedDelta →
 * appliedDelta → after 与旧事件字面量一致（组合层 restoreEvent
 * 按此序还原，保证金标事件流哈希逐字节不变）。事件是结算完成的
 * 不可变事实——落地只按 after 写入，不重算规则。
 */
export interface ResourceChangedPayload {
  readonly characterId: string
  readonly resource: ResourceId
  readonly before: number
  readonly requestedDelta: number
  readonly appliedDelta: number
  readonly after: number
  readonly maximum?: number | null
}

export const resourceChanged = defineEvent<"resource.changed", ResourceChangedPayload>(
  "resource.changed",
)
