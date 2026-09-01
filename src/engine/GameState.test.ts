import { describe, expect, it } from "vitest"
import { createInitialState } from "./GameState.ts"
import { LIFE_CONFIG } from "../data/life.ts"

describe("createInitialState（生命状态）", () => {
  it("默认采用 LIFE_CONFIG：alive / lifespan 80 / death null", () => {
    const state = createInitialState(1)
    expect(state.player.life).toEqual({ status: "alive", lifespan: 80, death: null })
  })

  it("允许注入小型 LifeConfig（测试用短寿命）", () => {
    const state = createInitialState(1, { lifespan: 3 })
    expect(state.player.life).toEqual({ status: "alive", lifespan: 3, death: null })
    expect(LIFE_CONFIG.lifespan).toBe(80) // 注入不污染内容表
  })

  it("lifespan 非正有限整数 ⇒ 构造期抛错", () => {
    for (const lifespan of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => createInitialState(1, { lifespan })).toThrow(RangeError)
    }
  })
})
