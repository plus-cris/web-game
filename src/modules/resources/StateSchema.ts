import type { ResourceId } from "./resource.types.ts"

/**
 * Resources Module 的持久 State Slice（唯一 Owner：modules/resources）。
 *
 * 后天资源当前值：键域 ResourceId（气血 / 灵石 / 声望 / 真气），
 * 仅由 apply_change 命令结算；Owner 落地后发布 resource.changed。
 * 上下限截断规则归本模块（注入配置决定，不硬编码数值）。

 */
export type ResourcesState = Record<ResourceId, number>

export type { ResourceId }

import type { ResourcesConfig } from "./resource.types.ts"
export function withResourceCaps(config: ResourcesConfig, maxHp: number, maxQi: number): ResourcesConfig {
  return { ...config,
    气血: config.气血.scalesWithBattle ? { ...config.气血, max: Math.max(1, maxHp) } : config.气血,
    真气: config.真气.scalesWithBattle ? { ...config.真气, max: Math.max(0, maxQi) } : config.真气,
  }
}
