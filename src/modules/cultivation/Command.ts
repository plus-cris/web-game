import { defineCommand } from "../../core/index.ts"
import type { CultivationEvent } from "./Events.ts"

/** 旧事件流中的命令事实形状保持不变。 */
export interface BreakthroughCommand { readonly type: "cultivation.breakthrough" }
/** 按配置入口初始化；重复初始化抛错，不消耗随机。 */
export const cultivationInitialize = defineCommand<"cultivation.initialize", void, void>("cultivation.initialize")
/** 基础修为由 Owner 查询最新倍率后结算；终局忽略效果，返回空事件数组。 */
export const cultivationAdd = defineCommand<"cultivation.add", { readonly baseAmount: number }, readonly CultivationEvent[]>("cultivation.add")
/** 每次最多突破一个节点，拒绝与小阶段突破均不消耗随机。 */
export const cultivationBreakthrough = defineCommand<"cultivation.breakthrough", void, readonly CultivationEvent[]>("cultivation.breakthrough")
