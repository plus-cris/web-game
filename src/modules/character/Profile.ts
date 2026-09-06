/** 角色先天资料的唯一类型来源；由 Character Owner 持久保存。 */
export type Element = "木" | "火" | "土" | "金" | "水"

export type HeavenlyStem = "甲" | "乙" | "丙" | "丁" | "戊" | "己" | "庚" | "辛" | "壬" | "癸"

export type EarthlyBranch = "子" | "丑" | "寅" | "卯" | "辰" | "巳" | "午" | "未" | "申" | "酉" | "戌" | "亥"

export interface Pillar {
  stem: HeavenlyStem
  branch: EarthlyBranch
}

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

export interface CharacterAttributes {
  constitution: number
  intelligence: number
  willpower: number
  charisma: number
  luck: number
}

export type CharacterAttributeKey = keyof CharacterAttributes

/**
 * 一局角色的完整先天资料：投胎系统一次生成、终身不变。
 * 字段与 reincarnation 的生成结果一一对应（ReincarnationResult 的
 * 领域别名），进入 GameState 后即为长期状态的一部分。
 */
export interface CharacterInnateProfile {
  bazi: Bazi
  mainRootElement: Element
  affinity: Affinity
  sameElementCount: number
  innateTalent: InnateTalent
  attributes: CharacterAttributes
}

/** 属性遍历顺序属于角色契约，影响贡献记录的稳定顺序。 */
export const ATTRIBUTE_KEYS = ["constitution", "intelligence", "willpower", "charisma", "luck"] as const satisfies readonly CharacterAttributeKey[]
