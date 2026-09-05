import { defineEvent } from "../../core/contracts/event.ts"
import type { DeathCause } from "./StateSchema.ts"

/**
 * Life Module 拥有并发布的公开事件。
 *
 * character.died：玩家死亡终局事实（v0.5）。事件类型字符串与旧
 * DomainEvent 逐字一致，payload 键序 characterId → cause → age →
 * atYear 与旧事件字面量一致（组合层 restoreEvent 按此序还原，
 * 保证金标事件流哈希逐字节不变）。落地后本 Tick 终止、剩余时间
 * 推进作废（由 Core-Clock 中断谓词消费终局查询实现）。
 */
export interface CharacterDiedPayload {
  readonly characterId: string
  readonly cause: DeathCause
  readonly age: number
  readonly atYear: number
}

export const characterDied = defineEvent<"character.died", CharacterDiedPayload>(
  "character.died",
)
