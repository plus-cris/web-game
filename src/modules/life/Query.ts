import { defineQuery } from "../../core/contracts/query.ts"
import type { LifeState } from "./StateSchema.ts"

/**
 * Life Module 只读查询。
 *
 * - life.state：生命状态全量只读视图（终局封锁、Tick 中断谓词、
 *   寿命条件判定都从这里读取）；
 * - life.endgame_blocker：终局封锁描述（死亡后非 null，携带稳定
 *   错误码 GAME_ALREADY_ENDED 与人类可读原因）。Clock 的命令门控
 *   经 Composition Root 接线消费——封锁规则文本归死亡事实的 Owner。
 *
 * Query 不修改 State、不消费 RNG、不产生 Event。
 */
export const lifeStateQuery = defineQuery<"life.state", void, LifeState>("life.state")

export interface LifeEndgameBlocker {
  readonly code: "GAME_ALREADY_ENDED"
  readonly reason: string
}

export const lifeEndgameBlockerQuery = defineQuery<
  "life.endgame_blocker",
  void,
  LifeEndgameBlocker | null
>("life.endgame_blocker")
