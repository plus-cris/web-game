import { describe, expect, it } from "vitest"
import { applyEvent } from "./applyEvent.ts"
import { createInitialState } from "./GameState.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"

describe("applyEvent", () => {
  it("time.advanced 同时推进 year 与 age，不动其他字段", () => {
    const state = { ...createInitialState(1), time: { year: 10 }, player: { id: "player", age: 10, cultivation: 5 } }
    const next = applyEvent(state, { type: "time.advanced", from: 10, to: 11 })
    expect(next.time.year).toBe(11)
    expect(next.player.age).toBe(11)
    expect(next.player.cultivation).toBe(5)
  })

  it("cultivation.gained 累加修为", () => {
    const state = { ...createInitialState(1), player: { id: "player", age: 10, cultivation: 15 } }
    const next = applyEvent(state, { type: "cultivation.gained", characterId: "player", amount: 10 })
    expect(next.player.cultivation).toBe(25)
  })

  it("life_event.triggered 与 command.rejected 是纯记录，不改状态", () => {
    const state = createInitialState(1)
    expect(applyEvent(state, { type: "life_event.triggered", eventId: "basic_cultivation" })).toBe(state)
    expect(
      applyEvent(state, { type: "command.rejected", command: { type: "time.advance", amount: -1 }, reason: "x" }),
    ).toBe(state)
  })

  it("immutable：不修改传入的 state（冻结入参）", () => {
    const state = deepFreeze(
      { ...createInitialState(1), time: { year: 10 }, player: { id: "player", age: 10, cultivation: 0 } },
    )
    expect(() => applyEvent(state, { type: "time.advanced", from: 10, to: 11 })).not.toThrow()
    expect(() =>
      applyEvent(state, { type: "cultivation.gained", characterId: "player", amount: 10 }),
    ).not.toThrow()
  })
})
