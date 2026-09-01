import { describe, expect, it } from "vitest"
import { resolveEffect } from "./EffectResolver.ts"
import { createInitialState } from "../GameState.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"

describe("resolveEffect", () => {
  it("cultivation.add 翻译为 cultivation.gained（characterId 取自当前状态）", () => {
    const state = createInitialState(1)
    const events = resolveEffect(state, { type: "cultivation.add", amount: 10 })
    expect(events).toEqual([
      { type: "cultivation.gained", characterId: "player", amount: 10 },
    ])
  })

  it("Effect 不直接修改 State（冻结入参，翻译过程无 mutation）", () => {
    const state = deepFreeze(createInitialState(1))
    expect(() => resolveEffect(state, { type: "cultivation.add", amount: 20 })).not.toThrow()
    expect(state.player.cultivation.exp).toBe(0)
  })

  it("flag.set / flag.unset 翻译为对应 DomainEvent", () => {
    const state = createInitialState(1)
    expect(resolveEffect(state, { type: "flag.set", key: "has_method" })).toEqual([
      { type: "flag.set", key: "has_method" },
    ])
    expect(resolveEffect(state, { type: "flag.unset", key: "has_method" })).toEqual([
      { type: "flag.unset", key: "has_method" },
    ])
    // 翻译不落地：flags 不在此处变化，落地只发生在 applyEvent
    expect(state.flags["has_method"]).toBeUndefined()
  })
})
