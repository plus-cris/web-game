import { describe, expect, it } from "vitest"
import { createInitialState } from "./createInitialState.ts"
import { LIFE_CONFIG } from "../data/module/rebirth/index.ts"
import { RESOURCE_CONFIG } from "../data/module/resources/index.ts"
import type { ResourcesConfig } from "../modules/resources/index.ts"
import { createTestInnateProfile } from "./characterFixtures.ts"
import type { CharacterInnateProfile } from "../modules/character/index.ts"
import { createTestWorld } from "./worldFixtures.ts"

describe("createInitialState（生命状态，v0.12）", () => {
  it("接收已结算寿元：alive 且 naturalLifespan === lifespanLimit", () => {
    const state = createInitialState({ world: createTestWorld(),
      seed: 1,
      innate: createTestInnateProfile(),
      naturalLifespan: 80,
    })
    expect(state.player.life).toEqual({
      status: "alive",
      naturalLifespan: 80,
      lifespanLimit: 80,
      death: null,
    })
  })

  it("允许注入短寿元（测试加速终局），寿元进状态不污染任何内容表", () => {
    const state = createInitialState({ world: createTestWorld(),
      seed: 1,
      innate: createTestInnateProfile(),
      naturalLifespan: 3,
    })
    expect(state.player.life).toEqual({
      status: "alive",
      naturalLifespan: 3,
      lifespanLimit: 3,
      death: null,
    })
    expect(LIFE_CONFIG.baseLifespan).toBe(70) // 注入不污染内容表
  })

  it("naturalLifespan 非正有限整数 ⇒ 构造期抛错", () => {
    for (const naturalLifespan of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        createInitialState({ world: createTestWorld(), seed: 1, innate: createTestInnateProfile(), naturalLifespan }),
      ).toThrow(RangeError)
    }
  })
})

describe("createInitialState（先天资料）", () => {
  it("innate 必填：创建时显式提供的命格完整落入 player.innate", () => {
    const innate = createTestInnateProfile({ mainRootElement: "金" })
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 7, innate })

    expect(state.player.innate).toEqual(innate)
    expect(state.player.innate.mainRootElement).toBe("金")
  })

  it("提供 innate 的同时可注入短寿命，两者互不干扰", () => {
    const innate: CharacterInnateProfile = createTestInnateProfile()
    const state = createInitialState({ world: createTestWorld(), seed: 2, innate, naturalLifespan: 5 })

    expect(state.player.innate).toEqual(innate)
    expect(state.player.life.naturalLifespan).toBe(5)
  })
})

describe("createInitialState（后天资源，v0.9）", () => {
  it("默认采用 RESOURCE_CONFIG：气血 100 / 灵石 0 / 声望 0", () => {
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })

    expect(state.player.acquired).toEqual({
      resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 },
      // v0.15：初始无功法（known 空、active null），展示名「无功法」但表无假定义
      techniques: { knownTechniqueIds: [], activeTechniqueId: null },
    })
    expect(RESOURCE_CONFIG["气血"].initial).toBe(100) // 注入不污染内容表
  })

  it("两次创建的 acquired 对象互不共享（改一个不影响另一个）", () => {
    const a = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    const b = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })

    expect(a.player.acquired).not.toBe(b.player.acquired)
    expect(a.player.acquired.resources).not.toBe(b.player.acquired.resources)
    expect(a.player.acquired.techniques).not.toBe(b.player.acquired.techniques)
    a.player.acquired.resources["气血"] = 1
    expect(b.player.acquired.resources["气血"]).toBe(100)
  })

  it("允许注入自定义资源配置（初值来自注入表）", () => {
    const resources: ResourcesConfig = {
      气血: { initial: 30, min: 0, max: 50 },
      灵石: { initial: 5, min: 0, max: null },
      声望: { initial: -10, min: -50, max: 50 },
      真气: { initial: 0, min: 0, max: null },
    }
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile(), resources })

    expect(state.player.acquired.resources).toEqual({ 气血: 30, 灵石: 5, 声望: -10, 真气: 0 })
    expect(RESOURCE_CONFIG["气血"].initial).toBe(100) // 注入不污染内容表
  })

  it("非法资源配置 ⇒ 构造期抛错（initial 越界等由 validateResourcesConfig 单测覆盖）", () => {
    const bad: ResourcesConfig = {
      气血: { initial: 120, min: 0, max: 100 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 0, min: 0, max: null },
    }
    expect(() =>
      createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile(), resources: bad }),
    ).toThrow(/资源配置非法/)
  })
})
