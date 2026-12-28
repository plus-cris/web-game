import { describe, expect, it } from "vitest"
import { getStemRelation } from "./index.ts"
import type { HeavenlyStem } from "../character/index.ts"

const stems: readonly HeavenlyStem[] = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"]

describe("日干十神只读查询", () => {
  it("阳日主覆盖五种生克关系及阴阳区分", () => {
    expect(stems.map((stem) => getStemRelation("甲", stem))).toEqual([
      "比肩", "劫财", "食神", "伤官", "偏财", "正财", "七杀", "正官", "偏印", "正印",
    ])
  })

  it("阴日主区分正偏，并保持我生与生我方向", () => {
    expect(stems.map((stem) => getStemRelation("丁", stem))).toEqual([
      "正印", "偏印", "劫财", "比肩", "伤官", "食神", "正财", "偏财", "正官", "七杀",
    ])
  })

  it("每个日干对应完整十神，同干与异干同五行关系一致", () => {
    for (const day of stems) {
      expect(new Set(stems.map((stem) => getStemRelation(day, stem))).size).toBe(10)
      expect(getStemRelation(day, day)).toBe("比肩")
    }
  })
})
