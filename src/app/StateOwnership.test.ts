import { TICKS_PER_YEAR } from "../core/index.ts"
import { describe, expect, it } from "vitest"
import { advanceTicksCommand, emitEvent, issueCommand } from "../core/index.ts"
import { applyCultivationEvent, cultivationAdd, cultivationAdvancePhase, cultivationBreakthrough } from "../modules/cultivation/index.ts"
import { characterDie } from "../modules/character/index.ts"
import { resourcesApplyChange, resourceChanged } from "../modules/resources/index.ts"
import { lifeEventsResolveTick, lifeEventOutcomeResolved } from "../modules/life-events/index.ts"
import { flagsSet, flagsUnset } from "../modules/flags/index.ts"
import { createOwnerHarness } from "../testing/ownerHarness.ts"
import { createTestGameState } from "../testing/gameStateFixtures.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"
import { testEvent, testPool } from "../testing/lifeEventFixtures.ts"
import { applyLifeEffect } from "./LifeEffectCommand.ts"

/** 原全局 reducer 回归迁到实际 Owner；不再保留另一套状态写入逻辑。 */
describe("State Ownership 集成回归", () => {
  it("Outcome 事实不修改任何 Owner 的持久状态，且可以序列化", () => {
    const game = createOwnerHarness(deepFreeze(createTestGameState()))
    const before = game.read()
    const event = { type: "life_event.outcome_resolved", eventId: "杂役磨砺", outcomeId: "坚持磨炼" } as const
    game.bus.publishEvent(emitEvent(lifeEventOutcomeResolved, { eventId: event.eventId, outcomeId: event.outcomeId }))
    expect(game.read()).toEqual(before)
    expect(game.lifeEvents.getState()).toBe(before.eventHistory)
    expect(JSON.parse(JSON.stringify(event))).toEqual(event)
  })

  it("Clock 推进 year，Character 同步推进 age，其他字段不变", () => {
    const game = createOwnerHarness(createTestGameState({ year: 10, player: { cultivation: { exp: 5 } } }))
    game.bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 1 * TICKS_PER_YEAR }))
    expect(game.read().time.year).toBe(11)
    expect(game.read().player.age).toBe(11)
    expect(game.read().player.cultivation.exp).toBe(5)
  })

  it("Cultivation 内部事实落地只累加 amount，不二次乘倍率或修改输入", () => {
    const state = deepFreeze(createTestGameState({ player: { age: 10, cultivation: { exp: 15 } } }))
    const next = applyCultivationEvent(state.player.cultivation, {
      type: "cultivation.gained", characterId: "player", baseAmount: 10, multiplierBps: 20000, amount: 7,
    })
    expect(next.exp).toBe(22)
    expect(state.player.cultivation.exp).toBe(15)
    expect(next).not.toBe(state.player.cultivation)
  })

  it("phase 晋升只更新境界，累计修为完整保留", () => {
    const game = createOwnerHarness(createTestGameState({ player: { cultivation: { stage: "炼气", phase: "初期", exp: 350 } } }))
    game.bus.dispatchCommand(issueCommand(cultivationAdvancePhase, undefined))
    expect(game.cultivation.getState()).toEqual({ stage: "炼气", phase: "中期", exp: 350 })
  })

  it("stage 晋升只更新境界，累计修为完整保留", () => {
    const game = createOwnerHarness(createTestGameState({ seed: 1, player: { cultivation: { exp: 120 } } }))
    game.bus.dispatchCommand(issueCommand(cultivationBreakthrough, undefined))
    expect(game.cultivation.getState()).toEqual({ stage: "炼气", phase: "初期", exp: 120 })
  })

  it("突破尝试和失败是纯事实，Cultivation 保留原状态引用", () => {
    const state = deepFreeze(createTestGameState()).player.cultivation
    expect(applyCultivationEvent(state, {
      type: "cultivation.breakthrough_attempted", characterId: "player", fromStage: "凡人", fromPhase: null,
      toStage: "炼气", toPhase: "初期", kind: "stage", exp: 100, requiredExp: 100,
    })).toBe(state)
    expect(applyCultivationEvent(state, {
      type: "cultivation.breakthrough_failed", characterId: "player", fromStage: "凡人", fromPhase: null,
      toStage: "炼气", toPhase: "初期", exp: 100,
    })).toBe(state)
  })

  it("LifeEvents 记录发生次数及最近季度，重复触发累加", () => {
    const game = createOwnerHarness(createTestGameState({ year: 12 }), { pools: [testPool("池", 0, [testEvent("云游老道")])] })
    game.bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined))
    expect(game.lifeEvents.getState().occurrences["云游老道"]).toEqual({ count: 1, lastTriggeredSeason: 48 })
    game.bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 3 * TICKS_PER_YEAR }))
    game.bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined))
    expect(game.lifeEvents.getState().occurrences["云游老道"]).toEqual({ count: 2, lastTriggeredSeason: 60 })
  })

  it("历史更新隔离输入，并创建新的 occurrences", () => {
    const before = deepFreeze(createTestGameState({ year: 12 }))
    const game = createOwnerHarness(before, { pools: [testPool("池", 0, [testEvent("e")])] })
    game.bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined))
    expect(before.eventHistory.occurrences["e"]).toBeUndefined()
    expect(game.lifeEvents.getState().occurrences).not.toBe(before.eventHistory.occurrences)
  })

  it("死亡保存完整 DeathRecord，不改变时间、修为或事件历史", () => {
    const game = createOwnerHarness(createTestGameState({ year: 26 }))
    const before = game.read()
    game.bus.dispatchCommand(issueCommand(characterDie, { cause: "寿尽", atYear: 26 }))
    const next = game.read()
    expect(next.player.life.status).toBe("dead")
    expect(next.player.life.death).toEqual({ cause: "寿尽", age: 26, atYear: 26 })
    expect(next.time.year).toBe(26)
    expect(next.player.cultivation.exp).toBe(0)
    expect(next.eventHistory).toBe(before.eventHistory)
  })

  it("死亡不修改冻结的输入状态", () => {
    const state = deepFreeze(createTestGameState({ year: 26 }))
    const game = createOwnerHarness(state)
    expect(() => game.bus.dispatchCommand(issueCommand(characterDie, { cause: "寿尽", atYear: 26 }))).not.toThrow()
    expect(state.player.life.status).toBe("alive")
    expect(state.player.life.death).toBeNull()
    expect(game.read().player.life).not.toBe(state.player.life)
  })

  it("Resources 状态与发布的 after 一致，不二次结算或改动其他资源", () => {
    const state = createTestGameState({ year: 10, player: { resources: { 灵石: 7 } } })
    const game = createOwnerHarness(state)
    game.bus.subscribe(resourceChanged, event => expect(game.resources.getState()?.灵石).toBe(event.after))
    const settlement = game.bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: "player", resource: "灵石", requestedDelta: 35 }))
    expect(settlement).toEqual({ before: 7, requestedDelta: 35, appliedDelta: 35, after: 42 })
    expect(game.resources.getState()?.灵石).toBe(42)
    expect(state.player.acquired.resources.灵石).toBe(7)
    expect(game.resources.getState()).not.toBe(state.player.acquired.resources)
    expect(game.resources.getState()?.气血).toBe(100)
  })

  it("资源被截断为零增量，仍产生事实和新状态对象", () => {
    const game = createOwnerHarness(createTestGameState({ year: 10 }))
    const before = game.resources.getState()
    const { events } = game.bus.withEventTrace(() => game.bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: "player", resource: "气血", requestedDelta: 5 })))
    expect(game.resources.getState()?.气血).toBe(100)
    expect(game.resources.getState()).not.toBe(before)
    expect(events).toHaveLength(1)
    expect(events[0]?.payload).toMatchObject({ appliedDelta: 0, after: 100 })
  })

  it("资源变化不修改冻结的输入状态", () => {
    const state = deepFreeze(createTestGameState({ year: 10 }))
    const game = createOwnerHarness(state)
    expect(() => game.bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: "player", resource: "声望", requestedDelta: 20 }))).not.toThrow()
    expect(state.player.acquired.resources.声望).toBe(0)
    expect(game.resources.getState()?.声望).toBe(20)
  })

  it("非法推进被拒绝，Clock 原引用及所有状态 / RNG 不变", () => {
    const game = createOwnerHarness(createTestGameState())
    const before = game.read()
    const clockBefore = game.clock.getState()
    game.bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: -1 }))
    expect(game.clock.getState()).toBe(clockBefore)
    expect(game.read()).toEqual(before)
  })

  it("flag.set 经生产效果命令路由落地，输入不变", () => {
    const state = createTestGameState({ year: 10 })
    const game = createOwnerHarness(state)
    const { events } = game.bus.withEventTrace(() => game.bus.dispatchCommand(issueCommand(applyLifeEffect, { type: "flag.set", key: "has_method" })))
    expect(events).toEqual([{ type: "flag.set", payload: { key: "has_method" } }])
    expect(game.read().flags["has_method"]).toBe(true)
    expect(state.flags["has_method"]).toBeUndefined()
  })

  it("flag.unset 落地为 false，存在语义翻转", () => {
    const game = createOwnerHarness(createTestGameState({ year: 10, flags: { has_method: true } }))
    game.bus.dispatchCommand(issueCommand(applyLifeEffect, { type: "flag.unset", key: "has_method" }))
    const next = game.read()
    expect(next.flags["has_method"]).toBe(false)
    expect(next.flags["has_method"] === true).toBe(false)
    expect(next.flags["has_method"] !== true).toBe(true)
  })

  it("跨 Owner 连续命令不修改冻结的完整输入，含历史和标记", () => {
    const state = deepFreeze(createTestGameState({ year: 10 }))
    const game = createOwnerHarness(state, { pools: [testPool("池", 0, [testEvent("e")])] })
    expect(() => game.bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 1 * TICKS_PER_YEAR }))).not.toThrow()
    expect(() => game.bus.dispatchCommand(issueCommand(cultivationAdd, { baseAmount: 10 }))).not.toThrow()
    expect(() => game.bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined))).not.toThrow()
    expect(() => game.bus.dispatchCommand(issueCommand(flagsSet, { key: "k" }))).not.toThrow()
    expect(() => game.bus.dispatchCommand(issueCommand(flagsUnset, { key: "k" }))).not.toThrow()
    expect(state.eventHistory.occurrences["e"]).toBeUndefined()
    expect(state.flags["k"]).toBeUndefined()
    expect(state.time.year).toBe(10)
    expect(state.player.cultivation.exp).toBe(0)
  })

  it("外部发布资源事实不能绕过 Owner 命令修改状态", () => {
    const game = createOwnerHarness(createTestGameState())
    const before = game.resources.getState()
    game.bus.publishEvent(emitEvent(resourceChanged, { characterId: "player", resource: "灵石", before: 7, requestedDelta: 35, appliedDelta: 35, after: 42 }))
    expect(game.resources.getState()).toBe(before)
    expect(game.resources.getState()?.灵石).toBe(0)
  })
})
