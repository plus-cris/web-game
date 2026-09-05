import { defineCommand } from "../../core/contracts/command.ts"
import type { CharacterInnateProfile } from "../../engine/CharacterProfile.ts"

/**
 * Reincarnation Module 对外命令。
 *
 * - reincarnate：投胎一次，生成完整先天命格（八字 / 主灵根 / 亲和 /
 *   天赋 / 属性）。有 RNG 消耗 ⇒ 是 Command 而非 Query；可重复调用
 *   （每次独立生成，模块 Stateless）。
 */
export const reincarnationReincarnate = defineCommand<
  "reincarnation.reincarnate",
  void,
  CharacterInnateProfile
>("reincarnation.reincarnate")
