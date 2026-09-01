import { describe, expect, it } from "vitest"
import {
  controls,
  generates,
  getBranchElement,
  getElementRelationCoefficient,
  getStemElement,
} from "./elements.ts"
import { getDayPillarTier } from "./bazi.ts"

describe("五行映射", () => {
  it.each([
    ["甲", "WOOD"],
    ["乙", "WOOD"],
    ["丙", "FIRE"],
    ["丁", "FIRE"],
    ["戊", "EARTH"],
    ["己", "EARTH"],
    ["庚", "METAL"],
    ["辛", "METAL"],
    ["壬", "WATER"],
    ["癸", "WATER"],
  ] as const)("天干 %s 映射为 %s", (stem, expected) => {
    expect(getStemElement(stem)).toBe(expected)
  })

  it.each([
    ["子", "WATER"],
    ["丑", "EARTH"],
    ["寅", "WOOD"],
    ["卯", "WOOD"],
    ["辰", "EARTH"],
    ["巳", "FIRE"],
    ["午", "FIRE"],
    ["未", "EARTH"],
    ["申", "METAL"],
    ["酉", "METAL"],
    ["戌", "EARTH"],
    ["亥", "WATER"],
  ] as const)("地支 %s 映射为 %s", (branch, expected) => {
    expect(getBranchElement(branch)).toBe(expected)
  })
})

describe("五行生克", () => {
  it("识别相生方向", () => {
    expect(generates("WOOD", "FIRE")).toBe(true)
    expect(generates("WATER", "WOOD")).toBe(true)
    expect(generates("FIRE", "WOOD")).toBe(false)
  })

  it("识别相克方向", () => {
    expect(controls("WOOD", "EARTH")).toBe(true)
    expect(controls("METAL", "WOOD")).toBe(true)
    expect(controls("EARTH", "WOOD")).toBe(false)
  })

  it("按 source → target 方向返回五档关系系数", () => {
    expect(getElementRelationCoefficient("WOOD", "WOOD")).toBe(2)
    expect(getElementRelationCoefficient("WOOD", "FIRE")).toBe(1)
    expect(getElementRelationCoefficient("WOOD", "WATER")).toBe(0.5)
    expect(getElementRelationCoefficient("WOOD", "METAL")).toBe(-0.25)
    expect(getElementRelationCoefficient("WOOD", "EARTH")).toBe(-0.5)
  })
})

describe("日柱五档", () => {
  it.each([
    [{ stem: "乙", branch: "卯" }, 1],
    [{ stem: "甲", branch: "子" }, 2],
    [{ stem: "壬", branch: "寅" }, 3],
    [{ stem: "庚", branch: "寅" }, 4],
    [{ stem: "甲", branch: "申" }, 5],
  ] as const)("将 $stem$branch 判为第 %s 档", (pillar, expected) => {
    expect(getDayPillarTier(pillar)).toBe(expected)
  })
})
