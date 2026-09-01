import { describe, expect, it } from "vitest"
import { evaluateCondition, evaluateConditions } from "./evaluateCondition.ts"
import { createInitialState } from "../GameState.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"

describe("evaluateCondition / evaluateConditions", () => {
  it("age.at_least 在边界值上满足（>=）", () => {
    const state = { ...createInitialState({ seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 10, innate: createTestInnateProfile(), cultivation: { stage: "fanren", phase: null, exp: 0 }, life: { status: "alive" as const, lifespan: 80, death: null } } }
    expect(evaluateCondition({ type: "age.at_least", value: 10 }, state)).toBe(true)
    expect(evaluateCondition({ type: "age.at_least", value: 11 }, state)).toBe(false)
  })

  it("cultivation.at_least 在边界值上满足（>=）", () => {
    const state = { ...createInitialState({ seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 10, innate: createTestInnateProfile(), cultivation: { stage: "fanren", phase: null, exp: 30 }, life: { status: "alive" as const, lifespan: 80, death: null } } }
    expect(evaluateCondition({ type: "cultivation.at_least", value: 30 }, state)).toBe(true)
    expect(evaluateCondition({ type: "cultivation.at_least", value: 31 }, state)).toBe(false)
  })

  it("conditions 全部满足才通过，任一不满足即失败", () => {
    const state = { ...createInitialState({ seed: 1, innate: createTestInnateProfile() }), player: { id: "player", age: 15, innate: createTestInnateProfile(), cultivation: { stage: "fanren", phase: null, exp: 0 }, life: { status: "alive" as const, lifespan: 80, death: null } } }
    expect(evaluateConditions([{ type: "age.at_least", value: 10 }, { type: "age.at_least", value: 12 }], state)).toBe(true)
    expect(evaluateConditions([{ type: "age.at_least", value: 10 }, { type: "age.at_least", value: 18 }], state)).toBe(false)
  })

  it("空条件列表视为满足", () => {
    expect(evaluateConditions([], createInitialState({ seed: 1, innate: createTestInnateProfile() }))).toBe(true)
  })

  it("flag.exists / flag.not_exists 按 === true 判定（unset 或缺省都算不存在）", () => {
    const state = { ...createInitialState({ seed: 1, innate: createTestInnateProfile() }), flags: { joined_sect: true, left_sect: false } }
    expect(evaluateCondition({ type: "flag.exists", key: "joined_sect" }, state)).toBe(true)
    expect(evaluateCondition({ type: "flag.not_exists", key: "joined_sect" }, state)).toBe(false)
    // 显式 false 与从未设置的 key 都视为不存在
    expect(evaluateCondition({ type: "flag.exists", key: "left_sect" }, state)).toBe(false)
    expect(evaluateCondition({ type: "flag.not_exists", key: "left_sect" }, state)).toBe(true)
    expect(evaluateCondition({ type: "flag.exists", key: "unknown" }, state)).toBe(false)
    expect(evaluateCondition({ type: "flag.not_exists", key: "unknown" }, state)).toBe(true)
  })

  it("Test 5：event.occurred 事件发生前 false，发生后 true", () => {
    const before = createInitialState({ seed: 1, innate: createTestInnateProfile() })
    const after = {
      ...createInitialState({ seed: 1, innate: createTestInnateProfile() }),
      eventHistory: { occurrences: { meet_old_taoist: { count: 1, lastTriggeredAt: 12 } } },
    }
    const condition = { type: "event.occurred", eventId: "meet_old_taoist" } as const
    expect(evaluateCondition(condition, before)).toBe(false)
    expect(evaluateCondition(condition, after)).toBe(true)
  })

  it("Test 6：event.occurred minCount 逐级判定（0→false，1→false，2→true）", () => {
    const withCount = (count: number) => ({
      ...createInitialState({ seed: 1, innate: createTestInnateProfile() }),
      eventHistory: { occurrences: { sect_mission: { count, lastTriggeredAt: 12 } } },
    })
    const condition = { type: "event.occurred", eventId: "sect_mission", minCount: 2 } as const
    expect(evaluateCondition(condition, withCount(0))).toBe(false)
    expect(evaluateCondition(condition, withCount(1))).toBe(false)
    expect(evaluateCondition(condition, withCount(2))).toBe(true)
    expect(evaluateCondition(condition, withCount(5))).toBe(true)
  })

  it("Test 7：event.not_occurred 事件发生前 true，发生后 false", () => {
    const before = createInitialState({ seed: 1, innate: createTestInnateProfile() })
    const after = {
      ...createInitialState({ seed: 1, innate: createTestInnateProfile() }),
      eventHistory: { occurrences: { meet_old_taoist: { count: 1, lastTriggeredAt: 12 } } },
    }
    const condition = { type: "event.not_occurred", eventId: "meet_old_taoist" } as const
    expect(evaluateCondition(condition, before)).toBe(true)
    expect(evaluateCondition(condition, after)).toBe(false)
  })

  it("求值不修改传入 State（冻结入参，含 history / flags 读取路径）", () => {
    const state = deepFreeze({
      ...createInitialState({ seed: 1, innate: createTestInnateProfile() }),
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

describe("life 条件（v0.5 终局）", () => {
  function stateAtLife(age: number, lifespan: number, status: "alive" | "dead" = "alive") {
    const base = createInitialState({ seed: 1, innate: createTestInnateProfile(), life: { lifespan } })
    return {
      ...base,
      player: { ...base.player, age, life: { status, lifespan, death: null } },
    }
  }

  it("life.alive：alive 为 true，dead 为 false", () => {
    expect(evaluateCondition({ type: "life.alive" }, stateAtLife(10, 80, "alive"))).toBe(true)
    expect(evaluateCondition({ type: "life.alive" }, stateAtLife(80, 80, "dead"))).toBe(false)
  })

  it("life.lifespan_reached 在边界值上满足（age >= lifespan）", () => {
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(79, 80))).toBe(false)
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(80, 80))).toBe(true)
    expect(evaluateCondition({ type: "life.lifespan_reached" }, stateAtLife(81, 80))).toBe(true)
  })

  it("life 条件求值零随机、零 mutation（冻结入参）", () => {
    const state = deepFreeze(stateAtLife(80, 80))
    expect(() =>
      evaluateConditions([{ type: "life.alive" }, { type: "life.lifespan_reached" }], state),
    ).not.toThrow()
    expect(state.player.age).toBe(80)
    expect(state.player.life.status).toBe("alive")
    expect(state.player.life.death).toBeNull()
  })
})
