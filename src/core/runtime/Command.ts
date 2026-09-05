import type { Command } from "../contracts/index.ts"
import type { AdvanceTicksResult } from "../clock/index.ts"

export interface DispatchOutcome<TGameEvent, TSnapshot, TResult> {
  readonly events: readonly TGameEvent[]
  readonly snapshot: TSnapshot
  readonly result: TResult
}

/** 外部命令统一入口，具体命令校验与游戏规则仍由 Owner 负责。 */
export interface RuntimeCommands<TSnapshot, TGameEvent> {
  dispatch<TType extends string, TPayload, TResult>(
    command: Command<TType, TPayload, TResult>,
  ): DispatchOutcome<TGameEvent, TSnapshot, TResult>
  advanceTicks(amount: number): DispatchOutcome<TGameEvent, TSnapshot, AdvanceTicksResult>
}
