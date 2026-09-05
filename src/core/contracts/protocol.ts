import { defineEvent } from "./event.ts"
import type { Unsubscribe } from "./event.ts"

/**
 * 命令拒绝协议（基础设施级，非游戏规则）。
 *
 * 「命令被拒绝」是总线命令协议的组成部分：参数非法、前置条件
 * 不满足等场景由命令 Owner 发布本事件，携带稳定错误码与人类可读
 * 原因。payload.command 载体为 unknown——具体命令形状由 Composition
 * Root（app 层）在构造时透传原始命令对象，保证外部事件流的
 * 序列化形态不变。
 *
 * 稳定错误码沿用旧架构口径（GAME_ALREADY_ENDED /
 * CULTIVATION_* 等），由各 Owner 模块在发布时声明。
 */
export interface CommandRejectedPayload {
  readonly command: unknown
  readonly reason: string
  readonly code?: string
}

export const commandRejected = defineEvent<"command.rejected", CommandRejectedPayload>(
  "command.rejected",
)

/** 订阅全部命令拒绝事件（组合层 / UI 便捷入口） */
export type CommandRejectedListener = (payload: CommandRejectedPayload) => void

export function subscribeCommandRejected(
  subscribeImpl: (listener: (payload: CommandRejectedPayload) => void) => Unsubscribe,
  listener: CommandRejectedListener,
): Unsubscribe {
  return subscribeImpl(listener)
}
