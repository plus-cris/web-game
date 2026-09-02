import { describe, expect, it } from "vitest"
import { createInitialState } from "./GameState.ts"
import { LIFE_CONFIG } from "../data/life.ts"
import { RESOURCE_CONFIG } from "../data/resources.ts"
import type { ResourcesConfig } from "./resources/resource.types.ts"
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
    const innate = createTestInnateProfile({ mainRootElement: "金" })
    const state = createInitialState({ seed: 7, innate })

    expect(state.player.innate).toEqual(innate)
    expect(state.player.innate.mainRootElement).toBe("金")
  })

  it("提供 innate 的同时可注入短寿命，两者互不干扰", () => {
    const innate: CharacterInnateProfile = createTestInnateProfile()
    const state = createInitialState({ seed: 2, innate, life: { lifespan: 5 } })

    expect(state.player.innate).toEqual(innate)
    expect(state.player.life.lifespan).toBe(5)
  })
})

describe("createInitialState（后天资源，v0.9）", () => {
  it("默认采用 RESOURCE_CONFIG：气血 100 / 灵石 0 / 声望 0", () => {
    const state = createInitialState({ seed: 1, innate: createTestInnateProfile() })

    expect(state.player.acquired).toEqual({
      resources: { 气血: 100, 灵石: 0, 声望: 0 },
    })
    expect(RESOURCE_CONFIG["气血"].initial).toBe(100) // 注入不污染内容表
  })

  it("两次创建的 acquired 对象互不共享（改一个不影响另一个）", () => {
    const a = createInitialState({ seed: 1, innate: createTestInnateProfile() })
    const b = createInitialState({ seed: 1, innate: createTestInnateProfile() })

    expect(a.player.acquired).not.toBe(b.player.acquired)
    expect(a.player.acquired.resources).not.toBe(b.player.acquired.resources)
    a.player.acquired.resources["气血"] = 1
    expect(b.player.acquired.resources["气血"]).toBe(100)
  })

  it("允许注入自定义资源配置（初值来自注入表）", () => {
    const resources: ResourcesConfig = {
      气血: { initial: 30, min: 0, max: 50 },
      灵石: { initial: 5, min: 0, max: null },
      声望: { initial: -10, min: -50, max: 50 },
    }
    const state = createInitialState({ seed: 1, innate: createTestInnateProfile(), resources })

    expect(state.player.acquired.resources).toEqual({ 气血: 30, 灵石: 5, 声望: -10 })
    expect(RESOURCE_CONFIG["气血"].initial).toBe(100) // 注入不污染内容表
  })

  it("非法资源配置 ⇒ 构造期抛错（initial 越界等由 validateResourcesConfig 单测覆盖）", () => {
    const bad: ResourcesConfig = {
      气血: { initial: 120, min: 0, max: 100 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
    }
    expect(() =>
      createInitialState({ seed: 1, innate: createTestInnateProfile(), resources: bad }),
    ).toThrow(/资源配置非法/)
  })
})
