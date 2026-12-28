import { defineCommand } from "../../core/index.ts"
import type { CultivationEvent } from "./Events.ts"

/** 旧事件流中的命令事实形状保持不变。 */
export interface BreakthroughCommand { readonly type: "cultivation.breakthrough" }
/** 按配置入口初始化；重复初始化抛错，不消耗随机。 */
export const cultivationInitialize = defineCommand<"cultivation.initialize", void, void>("cultivation.initialize")
/** 基础修为由 Owner 查询最新倍率后结算；终局忽略效果，返回空事件数组。 */
export const cultivationAdd = defineCommand<"cultivation.add", { readonly baseAmount: number }, readonly CultivationEvent[]>("cultivation.add")
/** 每次最多突破一个大境界节点；小境界节点拒绝并提示由修炼事件自动触发。 */
export const cultivationBreakthrough = defineCommand<"cultivation.breakthrough", void, readonly CultivationEvent[]>("cultivation.breakthrough")
/** 仅供小境界突破修炼事件的成功分支调用，推进一个小境界（零 RNG）。 */
export const cultivationAdvancePhase = defineCommand<"cultivation.advance_phase", void, readonly CultivationEvent[]>("cultivation.advance_phase")
/** 战报播放完毕关闭弹窗后结算待决大境界雷劫战果。 */
export const cultivationSettleTribulation = defineCommand<"cultivation.settle_tribulation", void, readonly CultivationEvent[]>("cultivation.settle_tribulation")
