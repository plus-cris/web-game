/**
 * 人物先天命格的引擎领域类型（v0.6）。
 *
 * 唯一真实定义源：八字、灵根、亲和、天赋与五属性一旦生成即随
 * GameState 长期保存，属于引擎拥有的领域数据。systems/reincarnation
 * 生成它们、data 表约束取值域、simulator 统计它们——依赖方向一律
 * 指向本文件（systems / simulator / data → engine domain types）。
 *
 * 全部为纯数据：可 JSON 序列化、structured-clone friendly、无函数。
 */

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
  dayTier: DayPillarTier
  mainRootElement: Element
  affinity: Affinity
  sameElementCount: number
  innateTalent: InnateTalent
  attributes: CharacterAttributes
}
