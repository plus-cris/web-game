import { defineQuery } from "../../core/index.ts"
import { TRIBULATION_ENEMY_BY_TARGET_STAGE } from "../../data/module/battle/index.ts"
import type { BattleState } from "./StateSchema.ts"
export const battleStateQuery = defineQuery<"battle.state", void, BattleState>("battle.state")
/** 查询目标大境界对应的雷劫化形敌人 ID（只读查表，避免跨模块直引数据文件）。 */
export function queryTribulationEnemyByStage(stage: string): string | null {
  return TRIBULATION_ENEMY_BY_TARGET_STAGE[stage] ?? null
}
