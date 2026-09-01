import type { GameState } from "../GameState.ts"

/**
 * v0.3 条件集：属性下限 + flag + 事件历史。
 * 所有 conditions 满足才允许事件进入候选池（纯 AND，无 OR / NOT / 嵌套）。
 * flag / event 条件让「过去发生过什么 + 当前处于什么状态」共同决定事件空间。
 * 未来扩展：realm.equals / attribute.at_least / has_item / talent.exists / sect.equals。
 */
export type Condition =
  | {
      type: "age.at_least"
      value: number
    }
  | {
      type: "life.alive"
    }
  | {
      type: "life.lifespan_reached"
    }
  | {
      type: "cultivation.at_least"
      value: number
    }
  | {
      type: "flag.exists"
      key: string
    }
  | {
      type: "flag.not_exists"
      key: string
    }
  | {
      type: "event.occurred"
      eventId: string
      /** 至少发生次数，默认 1 */
      minCount?: number
    }
  | {
      type: "event.not_occurred"
      eventId: string
    }
