export type Element = "WOOD" | "FIRE" | "EARTH" | "METAL" | "WATER"

export type HeavenlyStem = "甲" | "乙" | "丙" | "丁" | "戊" | "己" | "庚" | "辛" | "壬" | "癸"

export type EarthlyBranch = "子" | "丑" | "寅" | "卯" | "辰" | "巳" | "午" | "未" | "申" | "酉" | "戌" | "亥"

export interface Pillar {
  stem: HeavenlyStem
  branch: EarthlyBranch
}

export type DayPillarTier = 1 | 2 | 3 | 4 | 5

export interface Bazi {
  year: Pillar
  month: Pillar
  day: Pillar
  hour: Pillar
}

export interface Affinity {
  wood: number
  fire: number
  earth: number
  metal: number
  water: number
}

export type InnateTalent =
  | { rarity: "NONE" }
  | { rarity: "SR" | "SSR"; element: Element }

export interface InnateTalentEvaluation {
  sameElementCount: number
  innateTalent: InnateTalent
}

export interface CharacterAttributes {
  constitution: number
  intelligence: number
  willpower: number
  charisma: number
  luck: number
}

export interface ReincarnationResult {
  bazi: Bazi
  dayTier: DayPillarTier
  mainRootElement: Element
  affinity: Affinity
  sameElementCount: number
  innateTalent: InnateTalent
  attributes: CharacterAttributes
}
