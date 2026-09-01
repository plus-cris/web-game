import { describe, expect, it } from "vitest"
import { GameEngine } from "./GameEngine.ts"
import { createInitialState } from "./GameState.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"
import { LIFE_EVENTS } from "../data/life-events.ts"
import type { DomainEvent } from "./DomainEvent.ts"

function initialStateAtAge10(seed: number) {
  return {
    ...createInitialState(seed),
    time: { year: 10 },
    player: { id: "player", age: 10, cultivation: 0 },
  }
}

function eventIds(events: readonly DomainEvent[]): string[] {
  return events.map((event) => event.type)
}

describe("GameEngine.dispatch(time.advance)", () => {
  it("Test 1：推进一年 ⇒ year +1、age +1", () => {
    const engine = new GameEngine(initialStateAtAge10(1))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 1 })

    expect(state.time.year).toBe(11)
    expect(state.player.age).toBe(11)
    expect(events[0]).toEqual({ type: "time.advanced", from: 10, to: 11 })
  })

  it("Test 2：时间推进后从满足条件的 LifeEvent 中选出事件", () => {
    const engine = new GameEngine(initialStateAtAge10(1))
    const { events } = engine.dispatch({ type: "time.advance", amount: 1 })

    const triggered = events.find((event) => event.type === "life_event.triggered")
    expect(triggered).toBeDefined()
    if (triggered?.type === "life_event.triggered") {
      expect(LIFE_EVENTS.map((definition) => definition.id)).toContain(triggered.eventId)
    }
  })

  it("Test 3：事件链为 time.advanced → life_event.triggered → cultivation.gained，修为经 applyEvent 生效", () => {
    const engine = new GameEngine(initialStateAtAge10(1))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 1 })

    expect(eventIds(events)).toEqual([
      "time.advanced",
      "life_event.triggered",
      "cultivation.gained",
    ])

    const triggered = events[1]
    const gained = events[2]
    if (triggered?.type === "life_event.triggered" && gained?.type === "cultivation.gained") {
      const definition = LIFE_EVENTS.find((item) => item.id === triggered.eventId)
      // 修为增量与内容表声明的 Effect 一致
      expect(gained.amount).toBe(definition?.effects[0]?.type === "cultivation.add"
        ? (definition.effects[0] as { amount: number }).amount
        : undefined)
      expect(state.player.cultivation).toBe(gained.amount)
    }
  })

  it("amount 非正整数 ⇒ CommandRejected 且状态不变", () => {
    for (const amount of [0, -1, 1.5, Number.NaN]) {
      const engine = new GameEngine(initialStateAtAge10(1))
      const { state, events } = engine.dispatch({ type: "time.advance", amount })
      expect(events).toHaveLength(1)
      expect(events[0]?.type).toBe("command.rejected")
      expect(state.time.year).toBe(10)
      expect(state.player.age).toBe(10)
      expect(engine.currentState).toBe(state)
    }
  })

  it("amount = 3 ⇒ 三个完整单年周期，age/年各 +3", () => {
    const engine = new GameEngine(initialStateAtAge10(1))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 3 })

    expect(state.time.year).toBe(13)
    expect(state.player.age).toBe(13)
    // 每年一组 [time.advanced, life_event.triggered, cultivation.gained]
    expect(eventIds(events)).toEqual([
      "time.advanced",
      "life_event.triggered",
      "cultivation.gained",
      "time.advanced",
      "life_event.triggered",
      "cultivation.gained",
      "time.advanced",
      "life_event.triggered",
      "cultivation.gained",
    ])
    const cultivation = events
      .filter((event): event is Extract<DomainEvent, { type: "cultivation.gained" }> =>
        event.type === "cultivation.gained")
      .reduce((sum, event) => sum + event.amount, 0)
    expect(state.player.cultivation).toBe(cultivation)
  })

  it("连续 dispatch 时 RNG 状态在 GameState 中延续（第二次结果 ≠ 第一次复现）", () => {
    // 同一个引擎连推两年 vs 两个引擎各推一年：随机序列不同，
    // 证明 rng state 随 GameState 走、不依赖引擎实例
    const sequential = new GameEngine(initialStateAtAge10(1))
    const first = sequential.dispatch({ type: "time.advance", amount: 1 })
    const second = sequential.dispatch({ type: "time.advance", amount: 1 })

    const fresh = new GameEngine(first.state)
    const rerun = fresh.dispatch({ type: "time.advance", amount: 1 })

    expect(second.events).toEqual(rerun.events)
    expect(second.state).toEqual(rerun.state)
    expect(second.state.rng.state).not.toBe(first.state.rng.state)
  })

  it("Test 6：传入引擎的初始 GameState 不被 mutation（冻结入参）", () => {
    const frozen = deepFreeze(initialStateAtAge10(1))
    const engine = new GameEngine(frozen)
    expect(() => engine.dispatch({ type: "time.advance", amount: 2 })).not.toThrow()
    expect(frozen.time.year).toBe(10)
    expect(frozen.player.age).toBe(10)
    expect(frozen.player.cultivation).toBe(0)
  })
})
