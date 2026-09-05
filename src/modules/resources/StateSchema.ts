import type { ResourceId } from "../../engine/resources/resource.types.ts"

/**
 * Resources Module 的持久 State Slice（唯一 Owner：modules/resources）。
 *
 * 后天资源当前值：键域 ResourceId（气血 / 灵石 / 声望 / 真气），
 * 只经 resource.changed 事实落地（apply_change 命令结算并发布）。
 * 上下限截断规则归本模块（注入配置决定，不硬编码数值）。
 *
 * 迁移期说明：类型暂从 engine/resources/ 引用，切片 5 收口。
 */
export type ResourcesState = Record<ResourceId, number>

export type { ResourceId }
