import { defineCommand } from "../../core/index.ts"
import type { RebirthResult } from "./model.ts"
import type { GeneratedCharacter } from "./generateCharacter.ts"

/** 生成新角色并通过 Character 初始化命令保存；重复开局拒绝且不消费 RNG。 */
export const rebirthCreateCharacter = defineCommand<"rebirth.create_character", { readonly name?: string } | void, GeneratedCharacter>("rebirth.create_character")

/** 生成完整先天命格；消耗 RNG，允许重复调用，不写入 Character。 */
export const rebirthReincarnate = defineCommand<"rebirth.reincarnate", void, RebirthResult>("rebirth.reincarnate")
