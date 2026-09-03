import { describe, expect, it } from "vitest"
import { testEvent, testOutcome, testOutcomeEvent, testPool, triggeredIds } from "./lifeEventFixtures.ts"

describe("LifeEvent / Pool 构造 fixture", () => {
  it("testEvent 提供合法默认（无条件、weight 1、空 effects），覆盖生效", () => {
    expect(testEvent("evt")).toEqual({ id: "evt", conditions: [], weight: 1, effects: [] })
    expect(testEvent("evt", { weight: 30, effects: [{ type: "cultivation.add", amount: 5 }] })).toEqual({
      id: "evt",
      conditions: [],
      weight: 30,
      effects: [{ type: "cultivation.add", amount: 5 }],
    })
  })

  it("testOutcomeEvent / testOutcome 提供分支事件的合法默认", () => {
    expect(testOutcomeEvent("evt", [testOutcome("fallback")])).toEqual({
      id: "evt",
      conditions: [],
      weight: 1,
      outcomes: [{ id: "fallback", conditions: [], effects: [] }],
    })
  })

  it("testPool 默认 draws 1，可覆盖 triggerChance / replacement", () => {
    expect(testPool("池", 10, [testEvent("a")]).selection).toEqual({ draws: 1 })
    expect(testPool("池", 10, [testEvent("a")], { triggerChance: 0.5, replacement: true }).selection).toEqual({
      draws: 1,
      triggerChance: 0.5,
      replacement: true,
    })
  })

  it("triggeredIds 只提取 life_event.triggered 且保持发生顺序", () => {
    const ids = triggeredIds([
      { type: "time.advanced", from: 1, to: 2 },
      { type: "life_event.triggered", eventId: "first" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 1, multiplierBps: 10000, amount: 1 },
      { type: "life_event.triggered", eventId: "second" },
    ])
    expect(ids).toEqual(["first", "second"])
  })
})
