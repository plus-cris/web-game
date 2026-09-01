import { describe, expect, it } from "vitest"
import { selectLifeEvent } from "./LifeEventScheduler.ts"
import type { LifeEventDefinition } from "./LifeEventDefinition.ts"
import { createInitialState } from "../../engine/GameState.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"

/** 固定序列的桩 RNG，用于精确验证权重选择逻辑 */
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
}

const definitions: readonly LifeEventDefinition[] = [
  {
    id: "basic_cultivation",
    conditions: [{ type: "age.at_least", value: 10 }],
    weight: 80,
    effects: [{ type: "cultivation.add", amount: 10 }],
  },
  {
    id: "cultivation_insight",
    conditions: [{ type: "age.at_least", value: 10 }],
    weight: 20,
    effects: [{ type: "cultivation.add", amount: 20 }],
  },
  {
    id: "child_event",
    conditions: [{ type: "age.at_least", value: 4 }],
    weight: 50,
    effects: [],
  },
]

describe("selectLifeEvent", () => {
  it("条件不满足的事件不进入候选池", () => {
    const age5 = { ...createInitialState(1), player: { id: "player", age: 5, cultivation: 0 } }
    // age=5 时只有 child_event（age>=4）满足
    const picked = selectLifeEvent(definitions, age5, new StubRng([0.99]))
    expect(picked?.id).toBe("child_event")
  })

  it("无候选事件时返回 null", () => {
    const age1 = { ...createInitialState(1), player: { id: "player", age: 1, cultivation: 0 } }
    expect(selectLifeEvent(definitions, age1, new StubRng([0.5]))).toBeNull()
  })

  it("按 weight 比例选择（80/20 边界两侧）", () => {
    const age10 = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: 0 } }
    // 只取前两条内容：basic(80) + insight(20)，total=100
    const pool = definitions.slice(0, 2)
    expect(selectLifeEvent(pool, age10, new StubRng([0.79]))?.id).toBe("basic_cultivation")
    expect(selectLifeEvent(pool, age10, new StubRng([0.80]))?.id).toBe("cultivation_insight")
    expect(selectLifeEvent(pool, age10, new StubRng([0.99]))?.id).toBe("cultivation_insight")
  })

  it("所有随机消耗均来自注入的 RandomSource", () => {
    const age10 = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: 0 } }
    // 桩只提供一次 next()；若实现额外消耗随机，第二次调用会得到 0 并选中 basic
    const picked = selectLifeEvent(definitions.slice(0, 2), age10, new StubRng([0.95]))
    expect(picked?.id).toBe("cultivation_insight")
  })
})
