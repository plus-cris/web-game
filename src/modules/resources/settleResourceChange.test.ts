import { describe, expect, it } from "vitest"
import { settleResourceChange } from "./settleResourceChange.ts"
import { RESOURCE_CONFIG } from "../../data/module/resources/index.ts"
import type { ResourcesConfig } from "./resource.types.ts"

describe("settleResourceChange（生产表口径）", () => {
  it("气血：双端截断（max=100 与 min=0）", () => {
    // 上限截断：100 + 30 → 100，appliedDelta 只有 0
    expect(
      settleResourceChange({ current: 100, config: RESOURCE_CONFIG, resource: "气血", requestedDelta: 30 }),
    ).toEqual({ before: 100, requestedDelta: 30, appliedDelta: 0, after: 100 })
    // 下限截断：3 - 10 → 0，只扣 3
    expect(
      settleResourceChange({ current: 3, config: RESOURCE_CONFIG, resource: "气血", requestedDelta: -10 }),
    ).toEqual({ before: 3, requestedDelta: -10, appliedDelta: -3, after: 0 })
  })

  it("灵石：无上限（max=null）只受 min=0 约束", () => {
    // 巨额增长不截断
    expect(
      settleResourceChange({ current: 999_999, config: RESOURCE_CONFIG, resource: "灵石", requestedDelta: 1_000_000 }),
    ).toEqual({ before: 999_999, requestedDelta: 1_000_000, appliedDelta: 1_000_000, after: 1_999_999 })
    // 下限截断
    expect(
      settleResourceChange({ current: 5, config: RESOURCE_CONFIG, resource: "灵石", requestedDelta: -8 }),
    ).toEqual({ before: 5, requestedDelta: -8, appliedDelta: -5, after: 0 })
  })

  it("声望：负向下限 -100、正向上限 100", () => {
    expect(
      settleResourceChange({ current: -95, config: RESOURCE_CONFIG, resource: "声望", requestedDelta: -20 }),
    ).toEqual({ before: -95, requestedDelta: -20, appliedDelta: -5, after: -100 })
    expect(
      settleResourceChange({ current: 85, config: RESOURCE_CONFIG, resource: "声望", requestedDelta: 40 }),
    ).toEqual({ before: 85, requestedDelta: 40, appliedDelta: 15, after: 100 })
  })

  it("真气（v0.11）：无上限（max=null）只受 min=0 约束，与灵石同口径", () => {
    expect(
      settleResourceChange({ current: 42, config: RESOURCE_CONFIG, resource: "真气", requestedDelta: 58 }),
    ).toEqual({ before: 42, requestedDelta: 58, appliedDelta: -12, after: 30 })
    expect(
      settleResourceChange({ current: 3, config: RESOURCE_CONFIG, resource: "真气", requestedDelta: -8 }),
    ).toEqual({ before: 3, requestedDelta: -8, appliedDelta: -3, after: 0 })
  })

  it("界内变化：requestedDelta === appliedDelta", () => {
    expect(
      settleResourceChange({ current: 60, config: RESOURCE_CONFIG, resource: "气血", requestedDelta: -15 }),
    ).toEqual({ before: 60, requestedDelta: -15, appliedDelta: -15, after: 45 })
  })

  it("恰好落在界上：appliedDelta 为 0 依然是合法结算", () => {
    expect(
      settleResourceChange({ current: 0, config: RESOURCE_CONFIG, resource: "气血", requestedDelta: -5 }),
    ).toEqual({ before: 0, requestedDelta: -5, appliedDelta: 0, after: 0 })
  })

  it("注入自定义配置：截断边界随配置走（不硬编码）", () => {
    const config: ResourcesConfig = {
      气血: { initial: 10, min: 0, max: 20 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -5, max: 5 },
      真气: { initial: 0, min: 0, max: null },
    }
    expect(
      settleResourceChange({ current: 18, config, resource: "气血", requestedDelta: 10 }),
    ).toEqual({ before: 18, requestedDelta: 10, appliedDelta: 2, after: 20 })
  })

  it("requestedDelta 非有限数 ⇒ 抛错（防 NaN 传播）", () => {
    for (const requestedDelta of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        settleResourceChange({ current: 10, config: RESOURCE_CONFIG, resource: "气血", requestedDelta }),
      ).toThrow(RangeError)
    }
  })
})
