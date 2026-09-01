import type { GameState } from "./GameState.ts"
import type { AdvanceTimeCommand, GameCommand } from "./GameCommand.ts"
import type { DomainEvent } from "./DomainEvent.ts"
import { applyEvent } from "./applyEvent.ts"
import { SeededRandom } from "./rng/SeededRandom.ts"
import { executeTimeSystem } from "../systems/time/TimeSystem.ts"
import { selectLifeEvent } from "../systems/life-events/LifeEventScheduler.ts"
import { resolveLifeEvent } from "../systems/life-events/LifeEventResolver.ts"
import { LIFE_EVENTS } from "../data/life-events.ts"
import type { LifeEventDefinition } from "../systems/life-events/LifeEventDefinition.ts"

export interface DispatchResult {
  state: GameState
  events: DomainEvent[]
}

/**
 * GameEngine 只做 orchestration，不含任何修炼 / 剧情规则。
 *
 * 单年周期（amount 次循环，每轮）：
 *   TimeSystem → TimeAdvanced → applyEvent
 *   → Scheduler 选 LifeEvent → Resolver 出 Effect 事件
 *   → 逐个 applyEvent
 *
 * RNG 状态的读写只在 dispatch 首尾发生一次：入口从 state.rng 重建
 * RandomSource，出口把消耗后的状态写回新 GameState（AGENTS.md §3b）。
 */
export class GameEngine {
  private state: GameState
  private readonly lifeEvents: readonly LifeEventDefinition[]

  constructor(initialState: GameState, lifeEvents: readonly LifeEventDefinition[] = LIFE_EVENTS) {
    this.state = initialState
    this.lifeEvents = lifeEvents
  }

  get currentState(): GameState {
    return this.state
  }

  dispatch(command: GameCommand): DispatchResult {
    switch (command.type) {
      case "time.advance":
        return this.advanceTime(command)
    }
  }

  private advanceTime(command: AdvanceTimeCommand): DispatchResult {
    if (!Number.isInteger(command.amount) || command.amount <= 0) {
      return {
        state: this.state,
        events: [
          {
            type: "command.rejected",
            command,
            reason: `time.advance 的 amount 必须为正整数，收到 ${command.amount}`,
          },
        ],
      }
    }

    const rng = new SeededRandom(this.state.rng.state)
    let state = this.state
    const events: DomainEvent[] = []

    for (let tick = 0; tick < command.amount; tick++) {
      for (const event of executeTimeSystem(state, { type: "time.advance", amount: 1 })) {
        state = applyEvent(state, event)
        events.push(event)
      }

      const definition = selectLifeEvent(this.lifeEvents, state, rng)
      if (definition) {
        for (const event of resolveLifeEvent(state, definition)) {
          state = applyEvent(state, event)
          events.push(event)
        }
      }
    }

    state = { ...state, rng: { state: rng.getState() } }
    this.state = state
    return { state, events }
  }
}
