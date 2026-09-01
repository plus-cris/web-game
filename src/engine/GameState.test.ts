import { describe, expect, it } from "vitest"
import { createInitialState } from "./GameState.ts"
import { LIFE_CONFIG } from "../data/life.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import type { CharacterInnateProfile } from "./CharacterProfile.ts"

describe("createInitialState（生命状态）", () => {
  it("默认采用 LIFE_CONFIG：alive / lifespan 80 / death null", () => {
    const state = createInitialState({ seed: 1, innate: createTestInnateProfile() })
    expect(state.player.life).toEqual({ status: "alive", lifespan: 80, death: null })
  })

  it("允许注入小型 LifeConfig（测试用短寿命）", () => {
    const state = createInitialState({ seed: 1, innate: createTestInnateProfile(), life: { lifespan: 3 } })
    expect(state.player.life).toEqual({ status: "alive", lifespan: 3, death: null })
    expect(LIFE_CONFIG.lifespan).toBe(80) // 注入不污染内容表
  })

  it("lifespan 非正有限整数 ⇒ 构造期抛错", () => {
    for (const lifespan of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        createInitialState({ seed: 1, innate: createTestInnateProfile(), life: { lifespan } }),
      ).toThrow(RangeError)
    }
  })
})

describe("createInitialState（先天资料）", () => {
  it("innate 必填：创建时显式提供的命格完整落入 player.innate", () => {
    const innate = createTestInnateProfile({ mainRootElement: "METAL" })
    const state = createInitialState({ seed: 7, innate })

    expect(state.player.innate).toEqual(innate)
    expect(state.player.innate.mainRootElement).toBe("METAL")
  })

  it("提供 innate 的同时可注入短寿命，两者互不干扰", () => {
    const innate: CharacterInnateProfile = createTestInnateProfile()
    const state = createInitialState({ seed: 2, innate, life: { lifespan: 5 } })

    expect(state.player.innate).toEqual(innate)
    expect(state.player.life.lifespan).toBe(5)
  })
})
