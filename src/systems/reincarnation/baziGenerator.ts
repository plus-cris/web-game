import {
  BRANCH_WEIGHT,
  EARTHLY_BRANCHES,
  SIXTY_JIAZI,
} from "../../data/reincarnation.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { weightedPick } from "../../engine/rng/weightedPick.ts"
import { deriveHourPillar, deriveMonthPillar } from "./bazi.ts"
import type { Bazi, EarthlyBranch, Pillar } from "./model.ts"

function pickRequired<T>(
  items: readonly T[],
  getWeight: (item: T) => number,
  rng: RandomSource,
): T {
  const picked = weightedPick(items, getWeight, rng)
  if (picked === null) {
    throw new Error("投胎配置没有正权重候选")
  }
  return picked
}

function pickBranch(rng: RandomSource): EarthlyBranch {
  return pickRequired(EARTHLY_BRANCHES, (branch) => BRANCH_WEIGHT[branch], rng)
}

function pickYearPillar(rng: RandomSource): Pillar {
  const pillar = pickRequired(SIXTY_JIAZI, (candidate) => BRANCH_WEIGHT[candidate.branch], rng)
  return { ...pillar }
}

/**
 * 日柱抽取：与年柱同为地支加权的六十甲子均匀抽样。
 * （v0.12 起不再有档位权重层；抽取序列与结果与旧实现逐字节一致。）
 */
function pickDayPillar(rng: RandomSource): Pillar {
  const pillar = pickRequired(SIXTY_JIAZI, (candidate) => BRANCH_WEIGHT[candidate.branch], rng)
  return { ...pillar }
}

export function generateBazi(rng: RandomSource): Bazi {
  const year = pickYearPillar(rng)
  const monthBranch = pickBranch(rng)
  const month = deriveMonthPillar(year.stem, monthBranch)
  const day = pickDayPillar(rng)
  const hourBranch = pickBranch(rng)
  const hour = deriveHourPillar(day.stem, hourBranch)

  return { year, month, day, hour }
}
