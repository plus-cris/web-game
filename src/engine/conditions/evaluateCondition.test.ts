import { describe, expect, it } from "vitest"
import { evaluateCondition, evaluateConditions } from "./evaluateCondition.ts"
import { createInitialState } from "../GameState.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"

describe("evaluateCondition / evaluateConditions", () => {
  it("age.at_least 在边界值上满足（>=）", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: { stage: "fanren", phase: null, exp: 0 } } }
    expect(evaluateCondition({ type: "age.at_least", value: 10 }, state)).toBe(true)
    expect(evaluateCondition({ type: "age.at_least", value: 11 }, state)).toBe(false)
  })

  it("cultivation.at_least 在边界值上满足（>=）", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: { stage: "fanren", phase: null, exp: 30 } } }
    expect(evaluateCondition({ type: "cultivation.at_least", value: 30 }, state)).toBe(true)
    expect(evaluateCondition({ type: "cultivation.at_least", value: 31 }, state)).toBe(false)
  })

  it("conditions 全部满足才通过，任一不满足即失败", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 15, cultivation: { stage: "fanren", phase: null, exp: 0 } } }
    expect(evaluateConditions([{ type: "age.at_least", value: 10 }, { type: "age.at_least", value: 12 }], state)).toBe(true)
    expect(evaluateConditions([{ type: "age.at_least", value: 10 }, { type: "age.at_least", value: 18 }], state)).toBe(false)
  })

  it("空条件列表视为满足", () => {
    expect(evaluateConditions([], createInitialState(1))).toBe(true)
  })

  it("flag.exists / flag.not_exists 按 === true 判定（unset 或缺省都算不存在）", () => {
    const state = { ...createInitialState(1), flags: { joined_sect: true, left_sect: false } }
    expect(evaluateCondition({ type: "flag.exists", key: "joined_sect" }, state)).toBe(true)
    expect(evaluateCondition({ type: "flag.not_exists", key: "joined_sect" }, state)).toBe(false)
    // 显式 false 与从未设置的 key 都视为不存在
    expect(evaluateCondition({ type: "flag.exists", key: "left_sect" }, state)).toBe(false)
    expect(evaluateCondition({ type: "flag.not_exists", key: "left_sect" }, state)).toBe(true)
    expect(evaluateCondition({ type: "flag.exists", key: "unknown" }, state)).toBe(false)
    expect(evaluateCondition({ type: "flag.not_exists", key: "unknown" }, state)).toBe(true)
  })

  it("Test 5：event.occurred 事件发生前 false，发生后 true", () => {
    const before = createInitialState(1)
    const after = {
      ...createInitialState(1),
      eventHistory: { occurrences: { meet_old_taoist: { count: 1, lastTriggeredAt: 12 } } },
    }
    const condition = { type: "event.occurred", eventId: "meet_old_taoist" } as const
    expect(evaluateCondition(condition, before)).toBe(false)
    expect(evaluateCondition(condition, after)).toBe(true)
  })

  it("Test 6：event.occurred minCount 逐级判定（0→false，1→false，2→true）", () => {
    const withCount = (count: number) => ({
      ...createInitialState(1),
      eventHistory: { occurrences: { sect_mission: { count, lastTriggeredAt: 12 } } },
    })
    const condition = { type: "event.occurred", eventId: "sect_mission", minCount: 2 } as const
    expect(evaluateCondition(condition, withCount(0))).toBe(false)
    expect(evaluateCondition(condition, withCount(1))).toBe(false)
    expect(evaluateCondition(condition, withCount(2))).toBe(true)
    expect(evaluateCondition(condition, withCount(5))).toBe(true)
  })

  it("Test 7：event.not_occurred 事件发生前 true，发生后 false", () => {
    const before = createInitialState(1)
    const after = {
      ...createInitialState(1),
      eventHistory: { occurrences: { meet_old_taoist: { count: 1, lastTriggeredAt: 12 } } },
    }
    const condition = { type: "event.not_occurred", eventId: "meet_old_taoist" } as const
    expect(evaluateCondition(condition, before)).toBe(true)
    expect(evaluateCondition(condition, after)).toBe(false)
  })

  it("求值不修改传入 State（冻结入参，含 history / flags 读取路径）", () => {
    const state = deepFreeze({
      ...createInitialState(1),
      eventHistory: { occurrences: { e: { count: 2, lastTriggeredAt: 5 } } },
      flags: { k: true },
    })
    expect(() =>
      evaluateConditions(
        [
          { type: "flag.exists", key: "k" },
          { type: "event.occurred", eventId: "e", minCount: 2 },
          { type: "event.not_occurred", eventId: "other" },
        ],
        state,
      ),
    ).not.toThrow()
    expect(state.eventHistory.occurrences["e"]?.count).toBe(2)
    expect(state.flags["k"]).toBe(true)
  })
})
