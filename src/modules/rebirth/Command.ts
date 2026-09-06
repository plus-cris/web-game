import { defineCommand } from "../../core/index.ts"
import type { RebirthResult } from "./model.ts"

/** 生成完整先天命格；消耗 RNG，允许重复调用，不写入 Character。 */
export const rebirthReincarnate = defineCommand<"rebirth.reincarnate", void, RebirthResult>("rebirth.reincarnate")

/** 迁移期保留旧命令字符串，委托同一生成实现。 */
export const reincarnationReincarnate = defineCommand<"reincarnation.reincarnate", void, RebirthResult>("reincarnation.reincarnate")
