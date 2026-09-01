import type {
  Affinity,
  CharacterAttributes,
  DayPillarTier,
  EarthlyBranch,
  Element,
  HeavenlyStem,
  Pillar,
} from "../systems/reincarnation/model.ts"

export const ELEMENTS = ["WOOD", "FIRE", "EARTH", "METAL", "WATER"] as const satisfies readonly Element[]

export const HEAVENLY_STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"] as const satisfies readonly HeavenlyStem[]

export const EARTHLY_BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"] as const satisfies readonly EarthlyBranch[]

export const MONTH_BRANCH_ORDER = ["寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥", "子", "丑"] as const satisfies readonly EarthlyBranch[]

export const HOUR_BRANCH_ORDER = EARTHLY_BRANCHES

export const STEM_ELEMENT = {
  甲: "WOOD",
  乙: "WOOD",
  丙: "FIRE",
  丁: "FIRE",
  戊: "EARTH",
  己: "EARTH",
  庚: "METAL",
  辛: "METAL",
  壬: "WATER",
  癸: "WATER",
} as const satisfies Record<HeavenlyStem, Element>

export const BRANCH_ELEMENT = {
  子: "WATER",
  丑: "EARTH",
  寅: "WOOD",
  卯: "WOOD",
  辰: "EARTH",
  巳: "FIRE",
  午: "FIRE",
  未: "EARTH",
  申: "METAL",
  酉: "METAL",
  戌: "EARTH",
  亥: "WATER",
} as const satisfies Record<EarthlyBranch, Element>

export const ELEMENT_GENERATES = {
  WOOD: "FIRE",
  FIRE: "EARTH",
  EARTH: "METAL",
  METAL: "WATER",
  WATER: "WOOD",
} as const satisfies Record<Element, Element>

export const ELEMENT_CONTROLS = {
  WOOD: "EARTH",
  FIRE: "METAL",
  EARTH: "WATER",
  METAL: "WOOD",
  WATER: "FIRE",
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
  WOOD: "wood",
  FIRE: "fire",
  EARTH: "earth",
  METAL: "metal",
  WATER: "water",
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
  WOOD: { constitution: 1, intelligence: 0, willpower: -1, charisma: 1, luck: -1 },
  FIRE: { constitution: -1, intelligence: -1, willpower: 1, charisma: 1, luck: 0 },
  EARTH: { constitution: 1, intelligence: -1, willpower: 0, charisma: -1, luck: 1 },
  METAL: { constitution: 0, intelligence: 1, willpower: 1, charisma: -1, luck: -1 },
  WATER: { constitution: -1, intelligence: 1, willpower: -1, charisma: 0, luck: 1 },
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
