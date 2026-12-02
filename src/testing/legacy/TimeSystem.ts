import type { GameState } from "../../engine/GameState.ts"
import type { AdvanceTimeCommand } from "../../engine/GameCommand.ts"
import type { DomainEvent } from "../../engine/DomainEvent.ts"

/**
 * 时间系统：产出 TimeAdvancedEvent，由 applyEvent 落地 year / age。
 * System 不允许直接 mutation GameState。
 *
 * 由 GameEngine 保证以 amount = 1 单步调用（校验与多步循环在引擎层完成），
 * 因此本函数不读取 command.amount。
 */
export function executeTimeSystem(
  state: GameState,
  _command: AdvanceTimeCommand,
): DomainEvent[] {
  return [
    {
      type: "time.advanced",
      from: state.time.year,
      to: state.time.year + 1,
    },
  ]
}
