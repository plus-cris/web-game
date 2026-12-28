import { describe, expect, it } from "vitest"
import {
  AFFINITY_LABELS, AFFINITY_ORDER, ATTRIBUTE_LABELS, ATTRIBUTE_ORDER, describeBazi, formatBazi, formatMainRoot, formatTalent,
} from "./presentation.ts"
import { ATTRIBUTE_KEYS } from "../modules/character/index.ts"
import type { Affinity, Bazi } from "../modules/character/index.ts"

const AFFINITY_KEYS: readonly (keyof Affinity)[] = ["wood", "fire", "earth", "metal", "water"]

describe("app/presentation 展示投影", () => {
  it("属性标签覆盖 Character 契约的全部稳定键序", () => {
    expect(ATTRIBUTE_ORDER).toEqual(ATTRIBUTE_KEYS)
    for (const key of ATTRIBUTE_KEYS) {
      expect(ATTRIBUTE_LABELS[key]).toBeTypeOf("string")
      expect(ATTRIBUTE_LABELS[key].length).toBeGreaterThan(0)
    }
  })

  it("亲和标签覆盖全部五行键", () => {
    for (const key of AFFINITY_KEYS) {
      expect(AFFINITY_ORDER).toContain(key)
      expect(AFFINITY_LABELS[key]).toBeTypeOf("string")
    }
    expect(AFFINITY_ORDER).toHaveLength(AFFINITY_KEYS.length)
  })

  it("命格品级展示", () => {
    expect(formatTalent({ rarity: "NONE" })).toBe("无")
    expect(formatTalent({ rarity: "SR", element: "木" })).toBe("SR · 木")
    expect(formatTalent({ rarity: "SSR", element: "火" })).toBe("SSR · 火")
  })

  it("八字四柱格式化", () => {
    const bazi: Bazi = {
      year: { stem: "甲", branch: "子" },
      month: { stem: "乙", branch: "丑" },
      day: { stem: "丙", branch: "寅" },
      hour: { stem: "丁", branch: "卯" },
    }
    expect(formatBazi(bazi)).toEqual(["甲子年", "乙丑月", "丙寅日", "丁卯时"])
  })

  it("主灵根展示", () => {
    expect(formatMainRoot("水")).toBe("水灵根")
  })

  it("参考图四柱映射到干神和五行，日柱使用日主且不依赖性别", () => {
    const bazi: Bazi = {
      year: { stem: "丁", branch: "丑" },
      month: { stem: "乙", branch: "巳" },
      day: { stem: "甲", branch: "子" },
      hour: { stem: "辛", branch: "未" },
    }
    const before = structuredClone(bazi)
    expect(describeBazi(bazi)).toEqual([
      { key: "year", label: "年柱", stem: "丁", branch: "丑", stemElement: "火", branchElement: "土", relation: "伤官" },
      { key: "month", label: "月柱", stem: "乙", branch: "巳", stemElement: "木", branchElement: "火", relation: "劫财" },
      { key: "day", label: "日柱", stem: "甲", branch: "子", stemElement: "木", branchElement: "水", relation: "日主" },
      { key: "hour", label: "时柱", stem: "辛", branch: "未", stemElement: "金", branchElement: "土", relation: "正官" },
    ])
    expect(bazi).toStrictEqual(before)
  })
})
