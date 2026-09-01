import type {
  Affinity,
  CharacterAttributes,
  DayPillarTier,
  EarthlyBranch,
  Element,
  HeavenlyStem,
  Pillar,
} from "../engine/CharacterProfile.ts"

export const ELEMENTS = ["木", "火", "土", "金", "水"] as const satisfies readonly Element[]

export const HEAVENLY_STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const satisfies readonly HeavenlyStem[]

export const EARTHLY_BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const satisfies readonly EarthlyBranch[]

export const MONTH_BRANCH_ORDER = ["寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥", "子", "丑"] as const satisfies readonly EarthlyBranch[]

export const HOUR_BRANCH_ORDER = EARTHLY_BRANCHES

export const STEM_ELEMENT = {
  甲: "木",
  乙: "木",
  丙: "火",
  丁: "火",
  戊: "土",
  己: "土",
  庚: "金",
  辛: "金",
  壬: "水",
  癸: "水",
} as const satisfies Record<HeavenlyStem, Element>

export const BRANCH_ELEMENT = {
  子: "水",
  丑: "土",
  寅: "木",
  卯: "木",
  辰: "土",
  巳: "火",
  午: "火",
  未: "土",
  申: "金",
  酉: "金",
  戌: "土",
  亥: "水",
} as const satisfies Record<EarthlyBranch, Element>

export const ELEMENT_GENERATES = {
  木: "火",
  火: "土",
  土: "金",
  金: "水",
  水: "木",
} as const satisfies Record<Element, Element>

export const ELEMENT_CONTROLS = {
  木: "土",
  火: "金",
  土: "水",
  金: "木",
  水: "火",
} as const satisfies Record<Element, Element>

export const RELATION_COEFFICIENT = {
  SAME: 2,
  SOURCE_GENERATES_TARGET: 1,
  TARGET_GENERATES_SOURCE: 0.5,
  TARGET_CONTROLS_SOURCE: -0.25,
  SOURCE_CONTROLS_TARGET: -0.5,
} as const satisfies Record<
  | "SAME"
  | "SOURCE_GENERATES_TARGET"
  | "TARGET_GENERATES_SOURCE"
  | "TARGET_CONTROLS_SOURCE"
  | "SOURCE_CONTROLS_TARGET",
  number
>

export const AFFINITY_KEY_BY_ELEMENT = {
  木: "wood",
  火: "fire",
  土: "earth",
  金: "metal",
  水: "water",
} as const satisfies Record<Element, keyof Affinity>

export const PILLAR_WEIGHT = {
  DAY: 0.6,
  YEAR: 0.25,
  MONTH: 0.1,
  HOUR: 0.05,
} as const satisfies Record<"DAY" | "YEAR" | "MONTH" | "HOUR", number>

export const CHARACTER_BASE_SCORE = {
  STEM: 400,
  BRANCH: 200,
} as const satisfies Record<"STEM" | "BRANCH", number>

export const DAY_AFFINITY_SCORE = {
  1: { main: 800, branch: 0 },
  2: { main: 500, branch: 200 },
  3: { main: 300, branch: 300 },
  4: { main: 250, branch: 150 },
  5: { main: 200, branch: 100 },
} as const satisfies Record<DayPillarTier, { main: number; branch: number }>

export const TALENT_SAME_ELEMENT_COUNT = {
  SR: 4,
  SSR: 5,
} as const satisfies Record<"SR" | "SSR", number>

export const ATTRIBUTE_KEYS = [
  "constitution",
  "intelligence",
  "willpower",
  "charisma",
  "luck",
] as const satisfies readonly (keyof CharacterAttributes)[]

export const ATTRIBUTE_RANDOM_RANGE = {
  MIN: 5,
  MAX: 15,
} as const satisfies Record<"MIN" | "MAX", number>

export const ATTRIBUTE_ELEMENT_MATRIX = {
  木: { constitution: 1, intelligence: 0, willpower: -1, charisma: 1, luck: -1 },
  火: { constitution: -1, intelligence: -1, willpower: 1, charisma: 1, luck: 0 },
  土: { constitution: 1, intelligence: -1, willpower: 0, charisma: -1, luck: 1 },
  金: { constitution: 0, intelligence: 1, willpower: 1, charisma: -1, luck: -1 },
  水: { constitution: -1, intelligence: 1, willpower: -1, charisma: 0, luck: 1 },
} as const satisfies Record<Element, CharacterAttributes>

export const BRANCH_WEIGHT = {
  子: 1,
  丑: 0.5,
  寅: 1,
  卯: 1,
  辰: 0.5,
  巳: 1,
  午: 1,
  未: 0.5,
  申: 1,
  酉: 1,
  戌: 0.5,
  亥: 1,
} as const satisfies Record<EarthlyBranch, number>

export const DAY_TIER_WEIGHT = {
  1: 1,
  2: 1,
  3: 1,
  4: 1,
  5: 1,
} as const satisfies Record<DayPillarTier, number>

export const FIVE_TIGER_START_STEM = {
  甲: "丙",
  乙: "戊",
  丙: "庚",
  丁: "壬",
  戊: "甲",
  己: "丙",
  庚: "戊",
  辛: "庚",
  壬: "壬",
  癸: "甲",
} as const satisfies Record<HeavenlyStem, HeavenlyStem>

export const FIVE_RAT_START_STEM = {
  甲: "甲",
  乙: "丙",
  丙: "戊",
  丁: "庚",
  戊: "壬",
  己: "甲",
  庚: "丙",
  辛: "戊",
  壬: "庚",
  癸: "壬",
} as const satisfies Record<HeavenlyStem, HeavenlyStem>

function buildSixtyJiazi(): readonly Pillar[] {
  const pillars: Pillar[] = []
  for (let index = 0; index < JIAZI_CYCLE_LENGTH; index++) {
    const stem = HEAVENLY_STEMS[index % HEAVENLY_STEMS.length]
    const branch = EARTHLY_BRANCHES[index % EARTHLY_BRANCHES.length]
    if (stem === undefined || branch === undefined) {
      throw new Error("六十甲子配置缺少天干或地支")
    }
    pillars.push({ stem, branch })
  }
  return pillars
}

export const JIAZI_CYCLE_LENGTH = 60
export const SIXTY_JIAZI = buildSixtyJiazi() satisfies readonly Pillar[]
