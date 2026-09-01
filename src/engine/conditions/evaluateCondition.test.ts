import { describe, expect, it } from "vitest"
import { evaluateCondition, evaluateConditions } from "./evaluateCondition.ts"
import { createInitialState } from "../GameState.ts"

describe("evaluateCondition / evaluateConditions", () => {
  it("age.at_least 在边界值上满足（>=）", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: 0 } }
    expect(evaluateCondition({ type: "age.at_least", value: 10 }, state)).toBe(true)
    expect(evaluateCondition({ type: "age.at_least", value: 11 }, state)).toBe(false)
  })

  it("conditions 全部满足才通过，任一不满足即失败", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 15, cultivation: 0 } }
    expect(evaluateConditions([{ type: "age.at_least", value: 10 }, { type: "age.at_least", value: 12 }], state)).toBe(true)
    expect(evaluateConditions([{ type: "age.at_least", value: 10 }, { type: "age.at_least", value: 18 }], state)).toBe(false)
  })

  it("空条件列表视为满足", () => {
    expect(evaluateConditions([], createInitialState(1))).toBe(true)
  })
})
