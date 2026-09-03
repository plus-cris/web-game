import { describe, expect, it } from "vitest"
import { StubRng } from "./stubRng.ts"

describe("StubRng（统一桩 RNG fixture）", () => {
  it("next() 按预置序列依序返回，耗尽后回退 0", () => {
    const rng = new StubRng([0.25, 0.75])
    expect(rng.next()).toBe(0.25)
    expect(rng.next()).toBe(0.75)
    expect(rng.next()).toBe(0)
    expect(rng.next()).toBe(0)
  })

  it("nextCalls / consumed 只统计 next()（含被 int / chance 派生的调用）", () => {
    const rng = new StubRng([0.5, 0.5])
    rng.next()
    rng.chance(1)
    expect(rng.nextCalls).toBe(2)
    expect(rng.consumed).toBe(2)
  })

  it("int / chance 各自计数，且派生自 next()（消耗同一序列）", () => {
    const rng = new StubRng([0.5, 0.0])
    expect(rng.int(10, 19)).toBe(15)
    // 第二个序列值 0.0 被 chance 消耗：0.0 < 0.5 ⇒ true
    expect(rng.chance(0.5)).toBe(true)
    expect({ next: rng.nextCalls, int: rng.intCalls, chance: rng.chanceCalls }).toEqual({
      next: 2,
      int: 1,
      chance: 1,
    })
  })

  it("空序列不抛错：next() 直接回退 0", () => {
    const rng = new StubRng([])
    expect(rng.next()).toBe(0)
    expect(rng.consumed).toBe(1)
  })
})
