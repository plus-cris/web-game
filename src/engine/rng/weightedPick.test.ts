import { describe, expect, it } from "vitest"
import { weightedPick } from "./weightedPick.ts"
import type { RandomSource } from "./RandomSource.ts"

/** 固定序列的桩 RNG，附带消耗计数用于断言随机消耗模式 */
class StubRng implements RandomSource {
  constructor(private readonly values: number[]) {}
  private index = 0
  next(): number {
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
  get consumed(): number {
    return this.index
  }
}

const items = [
  { id: "A", weight: 80 },
  { id: "B", weight: 15 },
  { id: "C", weight: 5 },
]

describe("weightedPick", () => {
  it("按权重比例落点选择（80/15/5 边界两侧）", () => {
    const pick = (roll: number) => weightedPick(items, (item) => item.weight, new StubRng([roll]))?.id
    expect(pick(0)).toBe("A")
    expect(pick(0.79)).toBe("A")
    expect(pick(0.80)).toBe("B")
    expect(pick(0.949)).toBe("B")
    expect(pick(0.95)).toBe("C")
    expect(pick(0.9999)).toBe("C")
  })

  it("weight <= 0 的项不参与候选", () => {
    const withZero = [...items, { id: "Z", weight: 0 }]
    // 若 Z 参与候选，总权重 101，roll=0.9999 会落到 Z 的区间
    const picked = weightedPick(withZero, (item) => item.weight, new StubRng([0.9999]))?.id
    expect(picked).toBe("C")
  })

  it("全部 weight <= 0 时返回 null 且不消耗随机数", () => {
    const rng = new StubRng([0.5])
    expect(weightedPick([{ id: "Z", weight: 0 }], (item) => item.weight, rng)).toBeNull()
    expect(rng.consumed).toBe(0)
  })

  it("空列表返回 null 且不消耗随机数", () => {
    const rng = new StubRng([0.5])
    expect(weightedPick([], () => 1, rng)).toBeNull()
    expect(rng.consumed).toBe(0)
  })
})
