import { describe, expect, it } from "vitest"
import { addNumericValue, createNumericSummary } from "./NumericSummary.ts"

describe("NumericSummary", () => {
  it("增量维护 count、sum、min、max 与 average", () => {
    const summary = createNumericSummary()
    for (const value of [5, 15, 8, -2]) {
      addNumericValue(summary, value)
    }

    expect(summary).toEqual({
      count: 4,
      sum: 26,
      min: -2,
      max: 15,
      average: 6.5,
    })
  })

  it("首个值同时建立 min/max，空状态和结果均可 JSON 序列化", () => {
    const summary = createNumericSummary()
    expect(JSON.parse(JSON.stringify(summary))).toEqual({
      count: 0,
      sum: 0,
      min: 0,
      max: 0,
      average: 0,
    })

    addNumericValue(summary, 12)
    expect(summary).toEqual({ count: 1, sum: 12, min: 12, max: 12, average: 12 })
  })
})
