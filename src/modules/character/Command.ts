import { defineCommand } from "../../core/contracts/command.ts"
import type { CharacterInnateProfile } from "../../engine/CharacterProfile.ts"

/**
 * Character Module 对外命令。
 *
 * - initialize：开局一次性写入先天命格（genesis 编排经总线派发）。
 *   已初始化时再调用属编程错误，显式抛错（不走 rejected 事件——
 *   那是玩家命令校验通道，初始化不变量是装配期契约）；
 * - age 推进：本模块订阅 clock 公开事件 time.advanced 自主落地
 *   （任务规定的跨 Owner 拆分方式），不对外暴露写命令；
 * - 死亡相关命令归 life Module（player.life 切片的 Owner）。
 */
export interface CharacterInitializePayload {
  /** 投胎系统生成的先天命格（reincarnation.reincarnate 的结果） */
  readonly innate: CharacterInnateProfile
}

export const characterInitialize = defineCommand<
  "character.initialize",
  CharacterInitializePayload,
  void
>("character.initialize")
