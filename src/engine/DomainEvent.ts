import type { GameCommand } from "./GameCommand.ts"

/**
 * DomainEvent 表示「已经发生的游戏事实」——不是剧情内容，也不是 UI 指令。
 * 只允许经 applyEvent() 修改 GameState，System / Resolver 不得直接改状态。
 */
export interface TimeAdvancedEvent {
  type: "time.advanced"
  from: number
  to: number
}

export interface LifeEventTriggeredEvent {
  type: "life_event.triggered"
  eventId: string
}

export interface CultivationGainedEvent {
  type: "cultivation.gained"
  characterId: string
  amount: number
}

export interface CommandRejectedEvent {
  type: "command.rejected"
  command: GameCommand
  reason: string
}

export type DomainEvent =
  | TimeAdvancedEvent
  | LifeEventTriggeredEvent
  | CultivationGainedEvent
  | CommandRejectedEvent
