import {
  BRANCH_WEIGHT,
  DAY_TIER_WEIGHT,
  EARTHLY_BRANCHES,
  SIXTY_JIAZI,
} from "../../data/reincarnation.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { weightedPick } from "../../engine/rng/weightedPick.ts"
import { deriveHourPillar, deriveMonthPillar, getDayPillarTier } from "./bazi.ts"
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

function pickDayPillar(rng: RandomSource): Pillar {
  const pillar = pickRequired(
    SIXTY_JIAZI,
    (candidate) => BRANCH_WEIGHT[candidate.branch] * DAY_TIER_WEIGHT[getDayPillarTier(candidate)],
    rng,
  )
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
