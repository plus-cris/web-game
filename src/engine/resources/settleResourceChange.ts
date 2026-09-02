import type { ResourceDefinition, ResourceId, ResourcesConfig } from "./resource.types.ts"

/** 单次资源变化的结算事实：requestedDelta 是内容表申请值，appliedDelta 是截断后的实际值 */
export interface ResourceSettlement {
  before: number
  requestedDelta: number
  appliedDelta: number
  after: number
}

/**
 * 资源变化结算（v0.9）：按注入配置的上下限截断目标值，
 * 不读取 GameState、不产生随机、不修改入参——纯函数。
 *
 * 截断规则：target = current + requestedDelta，夹在 [min, max] 内
 * （max=null 只夹下限）。appliedDelta = after - before：申请溢出时
 * |appliedDelta| < |requestedDelta|，恰好落在界上时为 0。
 *
 * 上下限一律来自 config，本模块不硬编码任何数值（AGENTS.md §3c）。
 */
export function settleResourceChange(options: {
  current: number
  config: ResourcesConfig
  resource: ResourceId
  requestedDelta: number
}): ResourceSettlement {
  const { current, config, resource, requestedDelta } = options
  if (!Number.isFinite(requestedDelta)) {
    throw new RangeError(`资源 ${resource} 的变化量必须为有限数，收到 ${requestedDelta}`)
  }
  const definition: ResourceDefinition | undefined = config[resource]
  if (definition === undefined) {
    throw new RangeError(`资源配置缺少资源：${resource}`)
  }

  const target = current + requestedDelta
  const after =
    definition.max === null
      ? Math.max(definition.min, target)
      : Math.min(definition.max, Math.max(definition.min, target))

  return {
    before: current,
    requestedDelta,
    appliedDelta: after - current,
    after,
  }
}
