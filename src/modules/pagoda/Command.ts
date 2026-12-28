import { defineCommand } from "../../core/index.ts"
import type { PagodaChallengeSummary, PagodaSweepSummary } from "./StateSchema.ts"

export const pagodaInitialize = defineCommand<"pagoda.initialize", void, void>(
  "pagoda.initialize",
)

export interface PagodaChallengePayload {
  /** 省略时默认挑战最高通关层 + 1；指定时仅允许挑战 1..min(highestClearedFloor + 1, totalFloors)。 */
  readonly floor?: number
}

export const pagodaChallenge = defineCommand<
  "pagoda.challenge",
  PagodaChallengePayload,
  void
>("pagoda.challenge")

/** 幻境战报关闭后结算最近一次试炼塔挑战；先清空 pending 保证幂等。 */
export const pagodaSettlePending = defineCommand<
  "pagoda.settle_pending",
  void,
  PagodaChallengeSummary | null
>("pagoda.settle_pending")

/** 扫荡 1..highestClearedFloor 已通关楼层，需满足 4 季冷却。 */
export const pagodaSweep = defineCommand<
  "pagoda.sweep",
  void,
  PagodaSweepSummary
>("pagoda.sweep")
