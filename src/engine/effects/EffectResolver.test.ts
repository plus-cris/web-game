import { describe, expect, it } from "vitest"
import { resolveEffect } from "./EffectResolver.ts"
import { createInitialState } from "../GameState.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import type { ResourcesConfig } from "../resources/resource.types.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"

describe("resolveEffect", () => {
  it("cultivation.add 翻译为 cultivation.gained（characterId 取自当前状态）", () => {
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    const events = resolveEffect(state, { type: "cultivation.add", amount: 10 })
    expect(events).toEqual([
      { type: "cultivation.gained", characterId: "player", amount: 10 },
    ])
  })

  it("Effect 不直接修改 State（冻结入参，翻译过程无 mutation）", () => {
    const state = deepFreeze(createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }))
    expect(() => resolveEffect(state, { type: "cultivation.add", amount: 20 })).not.toThrow()
    expect(state.player.cultivation.exp).toBe(0)
  })

  it("flag.set / flag.unset 翻译为对应 DomainEvent", () => {
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    expect(resolveEffect(state, { type: "flag.set", key: "has_method" })).toEqual([
      { type: "flag.set", key: "has_method" },
    ])
    expect(resolveEffect(state, { type: "flag.unset", key: "has_method" })).toEqual([
      { type: "flag.unset", key: "has_method" },
    ])
    // 翻译不落地：flags 不在此处变化，落地只发生在 applyEvent
    expect(state.flags["has_method"]).toBeUndefined()
  })

  it("character.die 翻译为 character.died，age / atYear 取结算时刻的 GameState", () => {
    const base = createInitialState({ world: createTestWorld(), seed: 1, innate: createTestInnateProfile(), naturalLifespan: 80 })
    const state = {
      ...base,
      time: { year: 37 },
      player: { ...base.player, age: 37 },
    }
    expect(resolveEffect(state, { type: "character.die", cause: "寿尽" })).toEqual([
      {
        type: "character.died",
        characterId: "player",
        cause: "寿尽",
        age: 37,
        atYear: 37,
      },
    ])
  })

  it("resource.change 翻译为恰好一条 resource.changed（界内：appliedDelta === requestedDelta）", () => {
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    const events = resolveEffect(state, { type: "resource.change", resource: "气血", amount: -15 })
    expect(events).toEqual([
      {
        type: "resource.changed",
        characterId: "player",
        resource: "气血",
        before: 100,
        requestedDelta: -15,
        appliedDelta: -15,
        after: 85,
      },
    ])
    // 翻译不落地：资源值不在此处变化
    expect(state.player.acquired.resources["气血"]).toBe(100)
  })

  it("resource.change 恰好落在界上 ⇒ appliedDelta 0 也产生一条事件", () => {
    const state = {
      ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }),
      player: {
        ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }).player,
        acquired: { resources: { 气血: 0, 灵石: 0, 声望: 0, 真气: 0 } },
      },
    }
    expect(resolveEffect(state, { type: "resource.change", resource: "气血", amount: -5 })).toEqual([
      {
        type: "resource.changed",
        characterId: "player",
        resource: "气血",
        before: 0,
        requestedDelta: -5,
        appliedDelta: 0,
        after: 0,
      },
    ])
  })

  it("resource.change 截断用注入配置：自定义上下限生效（运行时注入契约）", () => {
    const resources: ResourcesConfig = {
      气血: { initial: 100, min: 0, max: 120 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 0, min: 0, max: null },
    }
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile(), resources })
    const events = resolveEffect(
      state,
      { type: "resource.change", resource: "气血", amount: 50 },
      resources,
    )
    expect(events).toEqual([
      {
        type: "resource.changed",
        characterId: "player",
        resource: "气血",
        before: 100,
        requestedDelta: 50,
        appliedDelta: 20,
        after: 120,
      },
    ])
  })

  it("character.die 翻译不修改 State（冻结入参）", () => {
    const state = deepFreeze(
      createInitialState({ world: createTestWorld(), seed: 1, innate: createTestInnateProfile(), naturalLifespan: 3 }),
    )
    expect(() => resolveEffect(state, { type: "character.die", cause: "寿尽" })).not.toThrow()
    expect(state.player.life.status).toBe("alive")
    expect(state.player.life.death).toBeNull()
  })
})
