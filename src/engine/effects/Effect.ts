import type { DeathCause } from "../GameState.ts"
import type { ResourceId } from "../resources/resource.types.ts"

/**
 * Effect 是「内容要求产生什么游戏效果」（如 cultivation.add +10），
 * 不允许直接修改 State——必须先转换为 DomainEvent，再由 applyEvent 生效。
 */
export type Effect =
  | {
      type: "cultivation.add"
      amount: number
    }
  | {
      /**
       * 后天资源变化（v0.9）：amount 为增量（负数即扣除）。
       * 结算按注入的资源配置截断，恰好产生一条 resource.changed
       * （即使截断后 appliedDelta 为 0）。
       */
      type: "resource.change"
      resource: ResourceId
      amount: number
    }
  | {
      type: "flag.set"
      key: string
    }
  | {
      type: "flag.unset"
      key: string
    }
  | {
      type: "character.die"
      cause: DeathCause
    }
