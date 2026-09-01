import {
  FIVE_RAT_START_STEM,
  FIVE_TIGER_START_STEM,
  HEAVENLY_STEMS,
  HOUR_BRANCH_ORDER,
  MONTH_BRANCH_ORDER,
} from "../../data/reincarnation.ts"
import { controls, generates, getBranchElement, getStemElement } from "./elements.ts"
import type {
  Bazi,
  DayPillarTier,
  EarthlyBranch,
  Element,
  HeavenlyStem,
  Pillar,
} from "./model.ts"

function advanceStem(startStem: HeavenlyStem, offset: number): HeavenlyStem {
  const startIndex = HEAVENLY_STEMS.indexOf(startStem)
  const stem = HEAVENLY_STEMS[(startIndex + offset) % HEAVENLY_STEMS.length]
  if (stem === undefined) {
    throw new Error("天干顺序配置不完整")
  }
  return stem
}

function derivePillar(
  startStem: HeavenlyStem,
  branch: EarthlyBranch,
  branchOrder: readonly EarthlyBranch[],
): Pillar {
  const offset = branchOrder.indexOf(branch)
  if (offset < 0) {
    throw new Error(`地支 ${branch} 不在推导顺序中`)
  }
  return { stem: advanceStem(startStem, offset), branch }
}

export function deriveMonthPillar(
  yearStem: HeavenlyStem,
  monthBranch: EarthlyBranch,
): Pillar {
  return derivePillar(FIVE_TIGER_START_STEM[yearStem], monthBranch, MONTH_BRANCH_ORDER)
}

export function deriveHourPillar(
  dayStem: HeavenlyStem,
  hourBranch: EarthlyBranch,
): Pillar {
  return derivePillar(FIVE_RAT_START_STEM[dayStem], hourBranch, HOUR_BRANCH_ORDER)
}

export function getBaziElements(bazi: Bazi): readonly Element[] {
  return [
    getStemElement(bazi.year.stem),
    getBranchElement(bazi.year.branch),
    getStemElement(bazi.month.stem),
    getBranchElement(bazi.month.branch),
    getStemElement(bazi.day.stem),
    getBranchElement(bazi.day.branch),
    getStemElement(bazi.hour.stem),
    getBranchElement(bazi.hour.branch),
  ]
}

export function getDayPillarTier(dayPillar: Pillar): DayPillarTier {
  const stemElement = getStemElement(dayPillar.stem)
  const branchElement = getBranchElement(dayPillar.branch)

  if (stemElement === branchElement) {
    return 1
  }
  if (generates(branchElement, stemElement)) {
    return 2
  }
  if (generates(stemElement, branchElement)) {
    return 3
  }
  if (controls(stemElement, branchElement)) {
    return 4
  }
  return 5
}
