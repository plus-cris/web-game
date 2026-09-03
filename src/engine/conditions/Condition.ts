import type { GameState } from "../GameState.ts"
import type { CharacterAttributeKey, Element } from "../CharacterProfile.ts"
import type { ResourceId } from "../resources/resource.types.ts"

/**
 * v0.3 条件集：属性下限 + flag + 事件历史。
 * 所有 conditions 满足才允许事件进入候选池（纯 AND，无 OR / NOT / 嵌套）。
 * flag / event 条件让「过去发生过什么 + 当前处于什么状态」共同决定事件空间。
 * v0.6 新增 attribute.at_least：随机属性下限判定（唯一含随机的条件类型）。
 * v0.9 新增 resource.at_least / resource.at_most：后天资源门槛（确定性、零 RNG）。
 * v0.15 新增 innate.main_root_is / technique.active / technique.none：
 * 主灵根五行等值与主修功法有无（全部确定性、零 RNG）。
 * 未来扩展：realm.equals / has_item / talent.exists / sect.equals。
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
  | {
      /**
       * 随机属性下限（v0.6）：原始属性经 seeded RNG 扰动后与 value 比较。
       * effective = raw * (1 + (roll*2-1) * disturbanceRate) >= value。
       * 每次执行恰好消耗一次 rng.next()（rate=0 也消耗）。
       */
      type: "attribute.at_least"
      attribute: CharacterAttributeKey
      value: number
      /** 扰动率 ∈ [0,1]：0.15 即有效范围 85%～115% */
      disturbanceRate: number
    }
  | {
      /** 后天资源下限（v0.9）：当前值 >= value。确定性条件，零 RNG 消耗 */
      type: "resource.at_least"
      resource: ResourceId
      value: number
    }
  | {
      /** 后天资源上限（v0.9）：当前值 <= value。确定性条件，零 RNG 消耗 */
      type: "resource.at_most"
      resource: ResourceId
      value: number
    }
  | {
      /** 主灵根五行等值判定（v0.15）：innate.mainRootElement === element。零 RNG */
      type: "innate.main_root_is"
      element: Element
    }
  | {
      /** 已有主修功法（v0.15）：activeTechniqueId !== null。零 RNG */
      type: "technique.active"
    }
  | {
      /** 尚无主修功法（v0.15）：activeTechniqueId === null。零 RNG */
      type: "technique.none"
    }
