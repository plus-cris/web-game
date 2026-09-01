import { describe, expect, it } from "vitest"
import { evaluateAttributeCheck } from "./attributeCheck.ts"
import type { RandomSource } from "../rng/RandomSource.ts"

/** 预置序列 + 消耗计数的桩 RNG */
class StubRng implements RandomSource {
  private index = 0
  nextCalls = 0
  constructor(private readonly values: number[]) {}
  next(): number {
    this.nextCalls++
    const value = this.values[this.index]
    this.index++
    return value ?? 0
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }
  chance(probability: number): boolean {
    return this.next() < probability
  }
}

function check(
  rawValue: number,
  threshold: number,
  disturbanceRate: number,
  roll: number,
) {
  return evaluateAttributeCheck({ rawValue, threshold, disturbanceRate, rng: new StubRng([roll]) })
}

describe("evaluateAttributeCheck 公式", () => {
  it("roll = 0.5 ⇒ disturbance = 0，effectiveValue = rawValue", () => {
    const result = check(10, 10, 0.15, 0.5)
    expect(result).toEqual({
      rawValue: 10,
      roll: 0.5,
      disturbance: 0,
      effectiveValue: 10,
      passed: true,
    })
  })

  it("roll = 0 ⇒ disturbance = -rate（下限 85%）", () => {
    const result = check(100, 90, 0.15, 0)
    expect(result.disturbance).toBe(-0.15)
    expect(result.effectiveValue).toBeCloseTo(85, 10)
    expect(result.passed).toBe(false)
  })

  it("roll → 1 ⇒ disturbance = +rate（上限 115%）", () => {
    const result = check(100, 110, 0.15, 0.999999)
    expect(result.disturbance).toBeGreaterThan(0)
    expect(result.effectiveValue).toBeLessThanOrEqual(115)
    expect(result.passed).toBe(true)
  })

  it("disturbanceRate = 0.15 时有效范围为原始属性的 85%～115%", () => {
    const low = check(40, 999, 0.15, 0).effectiveValue
    const high = check(40, 0, 0.15, 0.999999).effectiveValue
    expect(low).toBeCloseTo(34, 10)
    expect(high).toBeLessThanOrEqual(46)
  })

  it("边界含等号：effectiveValue 恰等于 threshold ⇒ passed", () => {
    // raw=10, rate=0.5, roll=0.4 ⇒ disturbance=-0.1 ⇒ effective=9
    const result = check(10, 9, 0.5, 0.4)
    expect(result.effectiveValue).toBeCloseTo(9, 10)
    expect(result.passed).toBe(true)
    expect(check(10, 9.0001, 0.5, 0.4).passed).toBe(false)
  })

  it("负数属性合法：不 clamp，公式照常成立（扰动对负数是放大/缩小）", () => {
    // roll=0 ⇒ disturbance=-rate ⇒ effective = -20*0.75 = -15（负数反而更大）
    expect(check(-20, -15, 0.25, 0).passed).toBe(true)
    expect(check(-20, -14.9, 0.25, 0).passed).toBe(false)
    // roll→1 ⇒ effective ≈ -20*1.25 = -25（更小）
    expect(check(-20, -25, 0.25, 0.999999).passed).toBe(true)
    expect(check(-20, -24, 0.25, 0.999999).passed).toBe(false)
  })

  it("threshold 为 0 / 负数均合法（有限数值即可）", () => {
    expect(check(0, 0, 0.15, 0.5).passed).toBe(true)
    expect(check(-5, -5, 0.15, 0.5).passed).toBe(true)
  })
})

describe("RNG 消耗契约", () => {
  it("每次求值恰好调用一次 rng.next()", () => {
    const rng = new StubRng([0.3, 0.7, 0.9])
    evaluateAttributeCheck({ rawValue: 10, threshold: 5, disturbanceRate: 0.15, rng })
    expect(rng.nextCalls).toBe(1)
  })

  it("disturbanceRate = 0 仍消耗一次 RNG 且 effectiveValue = rawValue", () => {
    const rng = new StubRng([0.42])
    const result = evaluateAttributeCheck({
      rawValue: 12,
      threshold: 10,
      disturbanceRate: 0,
      rng,
    })
    expect(result.disturbance).toBeCloseTo(0, 10)
    expect(result.effectiveValue).toBe(12)
    expect(result.passed).toBe(true)
    expect(rng.nextCalls).toBe(1)
  })
})

describe("非法配置 fail fast（RangeError，不静默修正）", () => {
  const valid = { rawValue: 10, threshold: 5 } as const

  it("threshold 非有限数值 ⇒ RangeError", () => {
    for (const threshold of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() =>
        evaluateAttributeCheck({ ...valid, threshold, disturbanceRate: 0.1, rng: new StubRng([0.5]) }),
      ).toThrow(RangeError)
    }
  })

  it("rawValue 非有限数值 ⇒ RangeError", () => {
    for (const rawValue of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() =>
        evaluateAttributeCheck({ rawValue, threshold: 5, disturbanceRate: 0.1, rng: new StubRng([0.5]) }),
      ).toThrow(RangeError)
    }
  })

  it("disturbanceRate 越界 [0,1] ⇒ RangeError", () => {
    for (const rate of [-0.01, -1, 1.01, 2, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        evaluateAttributeCheck({ ...valid, disturbanceRate: rate, rng: new StubRng([0.5]) }),
      ).toThrow(RangeError)
    }
  })

  it("disturbanceRate 边界值 0 与 1 均合法", () => {
    expect(() =>
      evaluateAttributeCheck({ ...valid, disturbanceRate: 0, rng: new StubRng([0.5]) }),
    ).not.toThrow()
    expect(() =>
      evaluateAttributeCheck({ ...valid, disturbanceRate: 1, rng: new StubRng([0.5]) }),
    ).not.toThrow()
  })
})

describe("纯函数性", () => {
  it("结果是纯数据：可 JSON 序列化还原", () => {
    const result = check(10, 9, 0.15, 0.25)
    expect(JSON.parse(JSON.stringify(result))).toEqual(result)
  })

  it("结果只依赖 roll 序列：同输入同 roll ⇒ 同结果", () => {
    const a = check(10, 9, 0.15, 0.2)
    const b = check(10, 9, 0.15, 0.2)
    expect(a).toEqual(b)
  })

  it("使用注入的 rng：预置序列按次序被消费", () => {
    const rng = new StubRng([0.0, 1.0])
    const first = evaluateAttributeCheck({ rawValue: 10, threshold: 5, disturbanceRate: 0.5, rng })
    const second = evaluateAttributeCheck({ rawValue: 10, threshold: 5, disturbanceRate: 0.5, rng })
    // 第一次 roll=0 ⇒ effective=5；第二次 roll=1 ⇒ effective=15
    expect(first.effectiveValue).toBeCloseTo(5, 10)
    expect(second.effectiveValue).toBeCloseTo(15, 10)
    expect(rng.nextCalls).toBe(2)
  })
})
