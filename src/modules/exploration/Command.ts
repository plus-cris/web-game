import { defineCommand } from "../../core/index.ts"
import type { ExplorationResultSummary } from "./StateSchema.ts"

export const explorationInitialize = defineCommand<"exploration.initialize", void, void>(
  "exploration.initialize",
)

export interface ExplorationChallengePayload {
  readonly monsterId: string
}
export const explorationChallenge = defineCommand<
  "exploration.challenge",
  ExplorationChallengePayload,
  void
>("exploration.challenge")

/** 战报播放完毕且 battleClose 解除封锁后，结算最近一场历练的修为与掉落。 */
export const explorationSettlePending = defineCommand<
  "exploration.settle_pending",
  void,
  ExplorationResultSummary | null
>("exploration.settle_pending")
