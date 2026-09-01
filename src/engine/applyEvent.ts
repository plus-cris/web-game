import type { GameState } from "./GameState.ts"
import type { DomainEvent } from "./DomainEvent.ts"

/**
 * 唯一合法的 GameState 修改入口。immutable update，不改入参。
 *
 * 约定（v0.1，1 tick = 1 year）：time.advanced 同时推进 age，
 * 增量 = to - from。时间粒度细化时需要独立的 AgeIncreased 事件。
 *
 * 纯事实记录类事件（life_event.triggered / command.rejected）
 * 不修改状态，直接返回原引用。
 */
export function applyEvent(state: GameState, event: DomainEvent): GameState {
  switch (event.type) {
    case "time.advanced":
      return {
        ...state,
        time: { ...state.time, year: event.to },
        player: {
          ...state.player,
          age: state.player.age + (event.to - event.from),
        },
      }
    case "cultivation.gained":
      return {
        ...state,
        player: {
          ...state.player,
          cultivation: state.player.cultivation + event.amount,
        },
      }
    case "life_event.triggered":
      return state
    case "command.rejected":
      return state
  }
}
