import { describe, expect, it } from "vitest"
import {
  controls,
  generates,
  getBranchElement,
  getElementRelationCoefficient,
  getStemElement,
} from "./elements.ts"

describe("五行映射", () => {
  it.each([
    ["甲", "木"],
    ["乙", "木"],
    ["丙", "火"],
    ["丁", "火"],
    ["戊", "土"],
    ["己", "土"],
    ["庚", "金"],
    ["辛", "金"],
    ["壬", "水"],
    ["癸", "水"],
  ] as const)("天干 %s 映射为 %s", (stem, expected) => {
    expect(getStemElement(stem)).toBe(expected)
  })

  it.each([
    ["子", "水"],
    ["丑", "土"],
    ["寅", "木"],
    ["卯", "木"],
    ["辰", "土"],
    ["巳", "火"],
    ["午", "火"],
    ["未", "土"],
    ["申", "金"],
    ["酉", "金"],
    ["戌", "土"],
    ["亥", "水"],
  ] as const)("地支 %s 映射为 %s", (branch, expected) => {
    expect(getBranchElement(branch)).toBe(expected)
  })
})

describe("五行生克", () => {
  it("识别相生方向", () => {
    expect(generates("木", "火")).toBe(true)
    expect(generates("水", "木")).toBe(true)
    expect(generates("火", "木")).toBe(false)
  })

  it("识别相克方向", () => {
    expect(controls("木", "土")).toBe(true)
    expect(controls("金", "木")).toBe(true)
    expect(controls("土", "木")).toBe(false)
  })

  it("按 source → target 方向返回五档关系系数", () => {
    expect(getElementRelationCoefficient("木", "木")).toBe(2)
    expect(getElementRelationCoefficient("木", "火")).toBe(1)
    expect(getElementRelationCoefficient("木", "水")).toBe(0.5)
    expect(getElementRelationCoefficient("木", "金")).toBe(-0.25)
    expect(getElementRelationCoefficient("木", "土")).toBe(-0.5)
  })

  it("关系方向由 RELATION_COEFFICIENT 唯一决定：金生水 / 火克金 反向系数", () => {
    // source 金 → target 水：SOURCE_GENERATES_TARGET = 1
    expect(getElementRelationCoefficient("金", "水")).toBe(1)
    // source 金 → target 火：TARGET_CONTROLS_SOURCE（火克金）= -0.25
    expect(getElementRelationCoefficient("金", "火")).toBe(-0.25)
  })
})
