/**
 * Resources 的资源契约（v0.9）。
 *
 * 资源是「后天获得」状态（GameState.player.acquired.resources）的键域，
 * 与先天命格（innate，终身不变）相对：资源的当前值随 life_event 结算变动。
 * 领域值直接使用中文；运行时合法键由 RESOURCE_IDS 约束（数据驱动，
 * 新增资源时同表扩展，不在各处手写字面量）。
 */

/** 资源 ID：v0.9 三种 + v0.11 真气，领域值中文 */
export type ResourceId = "气血" | "灵石" | "声望" | "真气"

/** ResourceId 的全量常量表：初始化与校验的唯一迭代源 */
export const RESOURCE_IDS = ["气血", "灵石", "声望", "真气"] as const satisfies readonly ResourceId[]

/** 单项资源配置：initial 落在 [min, max] 内，max=null 表示无上限 */
export interface ResourceDefinition {
  readonly scalesWithBattle?: boolean
  initial: number
  min: number
  max: number | null
}

/** 资源内容表形状：全部资源都必须声明（Record 键完备性由 satisfies 保证） */
export type ResourcesConfig = Record<ResourceId, ResourceDefinition>
