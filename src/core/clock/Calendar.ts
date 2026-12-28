/** 固定历法单位；界面、模拟器和时钟共用，不能各自换算。 */
export const TICKS_PER_SEASON = 4
export const SEASONS_PER_YEAR = 4
export const TICKS_PER_YEAR = TICKS_PER_SEASON * SEASONS_PER_YEAR

export const SEASON_NAMES = ["春季", "夏季", "秋季", "冬季"] as const
export type SeasonName = (typeof SEASON_NAMES)[number]

export interface CalendarTime {
  readonly ticks: number
  /** 已度过的完整年数。 */
  readonly year: number
  /** 当前季节，1～4（春/夏/秋/冬）。 */
  readonly season: number
  /** 本季已推进的 Tick 数，0～3。 */
  readonly tickOfSeason: number
}

/** 季节编号（1～4）转中文名；越界显式抛错。 */
export function formatSeason(season: number): SeasonName {
  if (!Number.isSafeInteger(season) || season < 1 || season > SEASONS_PER_YEAR) {
    throw new RangeError(`季节编号必须为 1～${SEASONS_PER_YEAR} 的整数，收到 ${season}`)
  }
  return SEASON_NAMES[season - 1]!
}

/** 从累计 Tick 派生年季，不累计小数，避免长期推进误差。 */
export function calendarFromTicks(ticks: number): CalendarTime {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError("累计 ticks 必须为非负安全整数")
  return {
    ticks,
    year: Math.floor(ticks / TICKS_PER_YEAR),
    season: Math.floor(ticks / TICKS_PER_SEASON) % SEASONS_PER_YEAR + 1,
    tickOfSeason: ticks % TICKS_PER_SEASON,
  }
}

/** 已度过的完整季数，用于季度事件和冷却。 */
export function elapsedSeasons(ticks: number): number {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError("累计 ticks 必须为非负安全整数")
  return Math.floor(ticks / TICKS_PER_SEASON)
}
