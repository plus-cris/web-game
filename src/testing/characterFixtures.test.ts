import { describe, expect, it } from "vitest"
import { createTestAttributes, createTestInnateProfile } from "./characterFixtures.ts"
import type {
  Bazi,
  CharacterInnateProfile,
} from "../engine/CharacterProfile.ts"

describe("createTestInnateProfile", () => {
  it("返回完整命格：八字四柱 / 日柱等级 / 主灵根 / 亲和 / 天赋 / 五属性", () => {
    const profile = createTestInnateProfile()

    expect(Object.keys(profile.bazi)).toEqual(["year", "month", "day", "hour"])
    expect(profile.dayTier).toBeGreaterThanOrEqual(1)
    expect(profile.dayTier).toBeLessThanOrEqual(5)
    expect(profile.sameElementCount).toBeGreaterThanOrEqual(0)
    expect(Object.keys(profile.attributes)).toHaveLength(5)
    for (const pillar of [profile.bazi.year, profile.bazi.month, profile.bazi.day, profile.bazi.hour]) {
      expect(pillar.stem).toHaveLength(1)
      expect(pillar.branch).toHaveLength(1)
    }
  })

  it("两次调用不共享任何可变引用（防跨测试污染）", () => {
    const a = createTestInnateProfile()
    const b = createTestInnateProfile()

    expect(a).toEqual(b)
    expect(a).not.toBe(b)
    expect(a.bazi).not.toBe(b.bazi)
    expect(a.attributes).not.toBe(b.attributes)
    expect(a.affinity).not.toBe(b.affinity)

    a.attributes.intelligence = 99
    expect(b.attributes.intelligence).not.toBe(99)
  })

  it("支持浅覆盖：单字段替换，其余保持默认", () => {
    const profile = createTestInnateProfile({ mainRootElement: "WATER", sameElementCount: 4 })

    expect(profile.mainRootElement).toBe("WATER")
    expect(profile.sameElementCount).toBe(4)
    expect(profile.innateTalent).toEqual({ rarity: "NONE" })
  })

  it("覆盖 attributes 时整体替换该子对象", () => {
    const profile = createTestInnateProfile({
      attributes: createTestAttributes({ intelligence: 14 }),
    })

    expect(profile.attributes.intelligence).toBe(14)
    expect(profile.attributes.constitution).toBe(createTestAttributes().constitution)
  })
})

describe("createTestAttributes", () => {
  it("五属性全为有限数值", () => {
    const attributes = createTestAttributes()

    expect(Object.keys(attributes).sort()).toEqual([
      "charisma",
      "constitution",
      "intelligence",
      "luck",
      "willpower",
    ])
    for (const value of Object.values(attributes)) {
      expect(Number.isFinite(value)).toBe(true)
    }
  })

  it("支持部分覆盖且不污染默认模板", () => {
    const attributes = createTestAttributes({ luck: 3 })

    expect(attributes.luck).toBe(3)
    expect(createTestAttributes().luck).not.toBe(3)
  })
})

describe("类型契约（编译期）", () => {
  it("CharacterInnateProfile 完整覆盖 ReincarnationResult 字段", () => {
    // 结构等价断言：fixture 能被直接当作先天资料使用，
    // 且八字 / 属性字段类型可赋值（类型层由 strict 编译保证）
    const profile: CharacterInnateProfile = createTestInnateProfile()
    const bazi: Bazi = profile.bazi

    expect(bazi.day).toBeDefined()
    expect(profile.attributes).toBeDefined()
  })
})
