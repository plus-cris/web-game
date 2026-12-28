import { completeBattleReports } from "./completeBattleReports.ts"
import { battleReveal } from "../modules/battle/index.ts"
import { battleContinue } from "./BattleRuntime.ts"
import { createGameRuntime } from "./createGameRuntime.ts"
import type { GameRuntime } from "./createGameRuntime.ts"
import { toGameState, toRuntimeRestore } from "./gameStateProjection.ts"
import type { GameState } from "./GameState.ts"
import type { GameCommand } from "./GameCommand.ts"
import type { DomainEvent } from "./GameEvent.ts"
import { issueCommand } from "../core/index.ts"
import { cultivationBreakthrough } from "../modules/cultivation/index.ts"
import type { CultivationConfig, MajorBreakthroughStrategy, GlobalModifierRuntimeOptions } from "../modules/cultivation/index.ts"
import type { LifeEventPoolDefinition } from "../modules/life-events/index.ts"
import type { ResourcesConfig } from "../modules/resources/index.ts"

export interface DispatchResult { state: GameState; events: DomainEvent[] }
export interface CultivationRuntimeOptions {
  config: CultivationConfig
  strategy?: MajorBreakthroughStrategy
  modifiers?: GlobalModifierRuntimeOptions
}

/** Simulator 的命令/快照形状适配；唯一执行器是前端同款 Runtime，无旧引擎结算分支。 */
export class RuntimeGame {
  readonly runtime: GameRuntime
  private view: GameState
  constructor(initial: GameState, pools?: readonly LifeEventPoolDefinition[], cultivation?: CultivationRuntimeOptions, resources?: ResourcesConfig) {
    this.runtime = createGameRuntime({ restore: toRuntimeRestore(initial), pools, cultivation, resources })
    this.view = toGameState(this.runtime.getSnapshot())
  }
  get currentState(): GameState { return this.view }
  dispatch(command: GameCommand): DispatchResult {
    const outcome = command.type === "time.advance"
      ? this.runtime.advanceTicks(command.amount)
      : this.runtime.dispatch(issueCommand(cultivationBreakthrough, undefined))
    // 该适配器只接受两种 GameCommand，拒绝事件中的 command 亦来自这两条公开入口。
    const events = [...outcome.events] as DomainEvent[]
    events.push(...completeBattleReports(this.runtime))
    if (!(events.length === 1 && events[0]?.type === "command.rejected")) this.view = toGameState(this.runtime.getSnapshot())
    return { state: this.view, events }
  }
}
