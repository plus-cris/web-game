import { defineCommand } from "../../core/contracts/command.ts"
import type { ResourceId } from "./StateSchema.ts"
import type { ResourceSettlement } from "../../engine/resources/settleResourceChange.ts"

/**
 * Resources Module 对外命令。
 *
 * - initialize：开局按注入配置写入各资源初值（一次；重复调用抛错）；
 * - apply_change：资源变化结算——按配置上下限截断（截断规则归本
 *   Owner），落地新值并发布 resource.changed 公开事实（携带完整
 *   结算数据：before / requestedDelta / appliedDelta / after）。
 *   由 life-events 的效果翻译（原 EffectResolver 职责）派发。
 */
export const resourcesInitialize = defineCommand<"resources.initialize", void, void>(
  "resources.initialize",
)

export interface ResourcesApplyChangePayload {
  readonly characterId: string
  readonly resource: ResourceId
  readonly requestedDelta: number
}

export const resourcesApplyChange = defineCommand<
  "resources.apply_change",
  ResourcesApplyChangePayload,
  ResourceSettlement
>("resources.apply_change")
