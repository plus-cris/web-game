import { describe, expect, it } from "vitest"
import { resolveEffect } from "../../testing/lifeEventHarness.ts"
import type { EffectResolutionContext } from "../../testing/lifeEventHarness.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { createNeutralModifiers, createFlatMultiplierModifiers } from "../../testing/modifierFixtures.ts"
import type { ResourcesConfig } from "../resources/index.ts"
import { RESOURCE_CONFIG } from "../../data/module/resources/index.ts"

/** 中性 context（×1 + 生产资源表）：不关注倍率的Owner 结算测试统一使用 */
function neutralContext(resources: ResourcesConfig = RESOURCE_CONFIG): EffectResolutionContext {
  return { resources, modifiers: createNeutralModifiers() }
}

describe("resolveEffect", () => {
  it("cultivation.add Owner 结算为 cultivation.gained（中性倍率下数值不变，characterId 取自当前状态）", () => {
    const state = createTestGameState()
    const events = resolveEffect(state, { type: "cultivation.add", amount: 10 }, neutralContext())
    expect(events).toEqual([
      { type: "cultivation.gained", characterId: "player", baseAmount: 10, multiplierBps: 10000, amount: 10 },
    ])
  })

  it("cultivation.add 应用注入倍率：20 × 11320 BPS ⇒ 23，事件记录完整结算事实", () => {
    const state = createTestGameState()
    const events = resolveEffect(
      state,
      { type: "cultivation.add", amount: 20 },
      { resources: RESOURCE_CONFIG, modifiers: createFlatMultiplierModifiers(11320) },
    )
    expect(events).toEqual([
      { type: "cultivation.gained", characterId: "player", baseAmount: 20, multiplierBps: 11320, amount: 23 },
    ])
    // Owner 结算不落地：exp 不在此处变化
    expect(state.player.cultivation.exp).toBe(0)
  })

  it("非法倍率 / 基础值在结算入口抛 RangeError（配置错误不静默回退）", () => {
    const state = createTestGameState()
    expect(() =>
      resolveEffect(
        state,
        { type: "cultivation.add", amount: 10 },
        { resources: RESOURCE_CONFIG, modifiers: createFlatMultiplierModifiers(0) },
      ),
    ).toThrow(RangeError)
    expect(() =>
      resolveEffect(
        state,
        { type: "cultivation.add", amount: -3 },
        { resources: RESOURCE_CONFIG, modifiers: createFlatMultiplierModifiers(10000) },
      ),
    ).toThrow(RangeError)
  })

  it("Effect 不直接修改 State（冻结入参，Owner 结算过程无 mutation）", () => {
    const state = deepFreeze(createTestGameState())
    expect(() =>
      resolveEffect(
        state,
        { type: "cultivation.add", amount: 20 },
        { resources: RESOURCE_CONFIG, modifiers: createFlatMultiplierModifiers(12830) },
      ),
    ).not.toThrow()
    expect(state.player.cultivation.exp).toBe(0)
  })

  it("flag.set / flag.unset Owner 结算为对应 DomainEvent", () => {
    const state = createTestGameState()
    expect(resolveEffect(state, { type: "flag.set", key: "has_method" }, neutralContext())).toEqual([
      { type: "flag.set", key: "has_method" },
    ])
    expect(resolveEffect(state, { type: "flag.unset", key: "has_method" }, neutralContext())).toEqual([
      { type: "flag.unset", key: "has_method" },
    ])
    // Owner 结算不落地：flags 不在此处变化，新状态只保存在 Owner 内
    expect(state.flags["has_method"]).toBeUndefined()
  })

  it("character.die Owner 结算为 character.died，age / atYear 取结算时刻的 GameState", () => {
    const state = createTestGameState({ year: 37 })
    expect(resolveEffect(state, { type: "character.die", cause: "寿尽" }, neutralContext())).toEqual([
      {
        type: "character.died",
        characterId: "player",
        cause: "寿尽",
        age: 37,
        atYear: 37,
      },
    ])
  })

  it("resource.change Owner 结算为恰好一条 resource.changed（界内：appliedDelta === requestedDelta）", () => {
    const state = createTestGameState()
    const events = resolveEffect(state, { type: "resource.change", resource: "气血", amount: -15 }, neutralContext())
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
    // Owner 结算不落地：资源值不在此处变化
    expect(state.player.acquired.resources["气血"]).toBe(100)
  })

  it("resource.change 恰好落在界上 ⇒ appliedDelta 0 也产生一条事件", () => {
    const state = createTestGameState({ player: { resources: { 气血: 0 } } })
    expect(resolveEffect(state, { type: "resource.change", resource: "气血", amount: -5 }, neutralContext())).toEqual([
      {
        type: "resource.changed",
        characterId: "player",
        resource: "气血",
        before: 0,
        requestedDelta: -5,
        appliedDelta: 0,
        after: 0,
      },
      { type: "character.died", characterId: "player", cause: "气血耗尽", age: 0, atYear: 0 },
    ])
  })

  it("resource.change 截断用注入配置：自定义上下限生效（运行时注入契约）", () => {
    const resources: ResourcesConfig = {
      气血: { initial: 100, min: 0, max: 120 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 0, min: 0, max: null },
    }
    const state = createTestGameState()
    const events = resolveEffect(
      state,
      { type: "resource.change", resource: "气血", amount: 50 },
      neutralContext(resources),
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

  it("character.die Owner 结算不修改 State（冻结入参）", () => {
    const state = deepFreeze(createTestGameState({ player: { life: { naturalLifespan: 3 } } }))
    expect(() => resolveEffect(state, { type: "character.die", cause: "寿尽" }, neutralContext())).not.toThrow()
    expect(state.player.life.status).toBe("alive")
    expect(state.player.life.death).toBeNull()
  })
})
