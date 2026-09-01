import type { DeathCause } from "../GameState.ts"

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
