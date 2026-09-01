import { describe, expect, it } from "vitest"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { deriveHourPillar, deriveMonthPillar } from "./bazi.ts"
import { generateBazi } from "./baziGenerator.ts"
import { SIXTY_JIAZI } from "../../data/reincarnation.ts"

describe("五虎遁", () => {
  it.each([
    ["甲", "寅", { stem: "丙", branch: "寅" }],
    ["己", "寅", { stem: "丙", branch: "寅" }],
    ["乙", "寅", { stem: "戊", branch: "寅" }],
    ["庚", "寅", { stem: "戊", branch: "寅" }],
    ["丙", "寅", { stem: "庚", branch: "寅" }],
    ["辛", "寅", { stem: "庚", branch: "寅" }],
    ["丁", "寅", { stem: "壬", branch: "寅" }],
    ["壬", "寅", { stem: "壬", branch: "寅" }],
    ["戊", "寅", { stem: "甲", branch: "寅" }],
    ["癸", "寅", { stem: "甲", branch: "寅" }],
    ["甲", "卯", { stem: "丁", branch: "卯" }],
    ["己", "子", { stem: "丙", branch: "子" }],
  ] as const)("由 %s年和%s月推出月柱", (yearStem, monthBranch, expected) => {
    expect(deriveMonthPillar(yearStem, monthBranch)).toEqual(expected)
  })
})

describe("五鼠遁", () => {
  it.each([
    ["甲", "子", { stem: "甲", branch: "子" }],
    ["己", "子", { stem: "甲", branch: "子" }],
    ["乙", "子", { stem: "丙", branch: "子" }],
    ["庚", "子", { stem: "丙", branch: "子" }],
    ["丙", "子", { stem: "戊", branch: "子" }],
    ["辛", "子", { stem: "戊", branch: "子" }],
    ["丁", "子", { stem: "庚", branch: "子" }],
    ["壬", "子", { stem: "庚", branch: "子" }],
    ["戊", "子", { stem: "壬", branch: "子" }],
    ["癸", "子", { stem: "壬", branch: "子" }],
    ["甲", "丑", { stem: "乙", branch: "丑" }],
    ["壬", "亥", { stem: "辛", branch: "亥" }],
  ] as const)("由 %s日和%s时推出时柱", (dayStem, hourBranch, expected) => {
    expect(deriveHourPillar(dayStem, hourBranch)).toEqual(expected)
  })
})

describe("八字生成", () => {
  it("六十甲子包含 60 个唯一且阴阳配对合法的柱", () => {
    const names = new Set(SIXTY_JIAZI.map(({ stem, branch }) => `${stem}${branch}`))
    const yangStems = new Set(["甲", "丙", "戊", "庚", "壬"])
    const yangBranches = new Set(["子", "寅", "辰", "午", "申", "戌"])

    expect(SIXTY_JIAZI).toHaveLength(60)
    expect(names.size).toBe(60)
    for (const pillar of SIXTY_JIAZI) {
      expect(yangStems.has(pillar.stem)).toBe(yangBranches.has(pillar.branch))
    }
  })

  it("批量生成的四柱结构始终合法", () => {
    const legalPillars = new Set(SIXTY_JIAZI.map(({ stem, branch }) => `${stem}${branch}`))
    const rng = new SeededRandom(20260901)

    for (let index = 0; index < 10_000; index++) {
      const bazi = generateBazi(rng)
      expect(legalPillars.has(`${bazi.year.stem}${bazi.year.branch}`)).toBe(true)
      expect(legalPillars.has(`${bazi.month.stem}${bazi.month.branch}`)).toBe(true)
      expect(legalPillars.has(`${bazi.day.stem}${bazi.day.branch}`)).toBe(true)
      expect(legalPillars.has(`${bazi.hour.stem}${bazi.hour.branch}`)).toBe(true)
      expect(bazi.month).toEqual(deriveMonthPillar(bazi.year.stem, bazi.month.branch))
      expect(bazi.hour).toEqual(deriveHourPillar(bazi.day.stem, bazi.hour.branch))
    }
  }, 20_000)

  it("同一 seed 生成完全相同的八字序列", () => {
    const first = new SeededRandom(42)
    const second = new SeededRandom(42)

    expect(Array.from({ length: 100 }, () => generateBazi(first))).toEqual(
      Array.from({ length: 100 }, () => generateBazi(second)),
    )
  })

  it("修改一次生成结果不会污染六十甲子静态表或后续结果", () => {
    const first = generateBazi(new SeededRandom(1234))
    const originalYear = { ...first.year }
    first.year.stem = first.year.stem === "甲" ? "乙" : "甲"

    const second = generateBazi(new SeededRandom(1234))
    expect(second.year).toEqual(originalYear)
  })
})
