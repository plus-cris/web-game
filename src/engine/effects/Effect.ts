import type { DeathCause } from "../GameState.ts"
import type { ResourceId } from "../resources/resource.types.ts"
import type { TechniqueId } from "../techniques/technique.types.ts"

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
      /**
       * 学得功法（v0.15）：入 knownTechniqueIds；当时无主修则自动成为主修。
       * 功法 ID 是否存在由派生器查表快速失败，内容表校验只拦非空字符串。
       */
      type: "technique.learn"
      techniqueId: TechniqueId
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
