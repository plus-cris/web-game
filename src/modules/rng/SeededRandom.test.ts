import { describe, expect, it } from "vitest"
import { SeededRandom } from "./SeededRandom.ts"

describe("SeededRandom", () => {
  it("相同 state（seed）产生完全相同的随机序列", () => {
    const a = new SeededRandom(42)
    const b = new SeededRandom(42)
    const seqA = Array.from({ length: 100 }, () => a.next())
    const seqB = Array.from({ length: 100 }, () => b.next())
    expect(seqA).toEqual(seqB)
  })

  it("不同 seed 产生不同序列", () => {
    const a = new SeededRandom(1)
    const b = new SeededRandom(2)
    const seqA = Array.from({ length: 20 }, () => a.next())
    const seqB = Array.from({ length: 20 }, () => b.next())
    expect(seqA).not.toEqual(seqB)
  })

  it("next() 始终落在 [0, 1)", () => {
    const rng = new SeededRandom(7)
    for (let i = 0; i < 1000; i++) {
      const value = rng.next()
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })

  it("int() 返回 [min, max] 闭区间整数且同 state 确定", () => {
    const a = new SeededRandom(99)
    const b = new SeededRandom(99)
    for (let i = 0; i < 200; i++) {
      const value = a.int(3, 8)
      expect(Number.isInteger(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(3)
      expect(value).toBeLessThanOrEqual(8)
      expect(value).toBe(b.int(3, 8))
    }
  })

  it("getState() 可用于跨 dispatch 延续随机序列", () => {
    const first = new SeededRandom(5)
    first.next()
    first.next()

    // 从导出状态重建，应与连续调用完全一致
    const resumed = new SeededRandom(first.getState())
    const continuous = new SeededRandom(5)
    continuous.next()
    continuous.next()

    expect(resumed.next()).toBe(continuous.next())
  })

  it("chance(p) 严格等价于 next() < p，且同 seed 确定", () => {
    const probe = new SeededRandom(123)
    const expected = Array.from({ length: 100 }, () => probe.next() < 0.3)

    const rng = new SeededRandom(123)
    const actual = Array.from({ length: 100 }, () => rng.chance(0.3))
    expect(actual).toEqual(expected)
  })

  it("chance 的边界：p=0 恒假，p=1 恒真", () => {
    const never = new SeededRandom(9)
    const always = new SeededRandom(9)
    for (let i = 0; i < 100; i++) {
      expect(never.chance(0)).toBe(false)
      expect(always.chance(1)).toBe(true)
    }
  })
})
