import type {
  CharacterAttributes,
  CharacterInnateProfile,
} from "../engine/CharacterProfile.ts"

/**
 * 统一人物 fixture（v0.6）：GameState.player.innate 必填后，
 * 测试不再手写整套八字 / 亲和 / 属性对象，一律从这里派生。
 *
 * 工厂每次返回全新字面量——任意深度的子对象都不共享引用，
 * 测试内改写不会污染其他用例。
 */

const DEFAULT_ATTRIBUTES: CharacterAttributes = {
  constitution: 10,
  intelligence: 10,
  willpower: 10,
  charisma: 10,
  luck: 10,
}

/** 标准测试命格：戊辰日主（EARTH）、无天赋、五属性全 10 */
const createDefaultInnate = (): CharacterInnateProfile => ({
  bazi: {
    year: { stem: "甲", branch: "子" },
    month: { stem: "丙", branch: "寅" },
    day: { stem: "戊", branch: "辰" },
    hour: { stem: "庚", branch: "午" },
  },
  dayTier: 3,
  mainRootElement: "EARTH",
  affinity: { wood: 1.5, fire: 1.25, earth: 2.5, metal: 0.75, water: 1 },
  sameElementCount: 2,
  innateTalent: { rarity: "NONE" },
  attributes: { ...DEFAULT_ATTRIBUTES },
})

/** 五属性 fixture：部分覆盖 + 独立副本 */
export function createTestAttributes(
  overrides: Partial<CharacterAttributes> = {},
): CharacterAttributes {
  return { ...DEFAULT_ATTRIBUTES, ...overrides }
}

/** 完整先天命格 fixture：浅覆盖顶层字段，子对象每次全新 */
export function createTestInnateProfile(
  overrides: Partial<CharacterInnateProfile> = {},
): CharacterInnateProfile {
  const base = createDefaultInnate()
  return { ...base, ...overrides }
}
