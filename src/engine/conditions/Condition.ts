import type { GameState } from "../GameState.ts"

/**
 * v0.1 只实现年龄下限条件。所有 conditions 满足才允许事件进入候选池。
 * 未来扩展：realm.equals / attribute.at_least / has_item / talent.exists / sect.equals。
 */
export type Condition = {
  type: "age.at_least"
  value: number
}
