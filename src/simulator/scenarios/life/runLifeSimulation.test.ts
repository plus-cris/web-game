import { describe, expect, it } from "vitest"
import { createInitialState } from "../../../engine/GameState.ts"
import type { DomainEvent } from "../../../engine/DomainEvent.ts"
import { deepFreeze } from "../../../testing/deepFreeze.ts"
import { runLifeSimulation } from "./runLifeSimulation.ts"

function initialStateAtAge10(seed: number) {
  return {
    ...createInitialState(seed),
    time: { year: 10 },
    player: {
      id: "player",
      age: 10,
      cultivation: { stage: "fanren", phase: null, exp: 0 },
    },
  }
}

function triggeredEventIds(events: readonly DomainEvent[]): string[] {
  return events
    .filter((event) => event.type === "life_event.triggered")
    .map((event) => (event.type === "life_event.triggered" ? event.eventId : ""))
}

describe("runLifeSimulation", () => {
  it("模拟 N 年 ⇒ age 与 year 各 +N，每年至少触发一个人生事件（daily 池必触发）", () => {
    const { finalState, events } = runLifeSimulation({
      initialState: initialStateAtAge10(1),
      years: 20,
    })

    expect(finalState.player.age).toBe(30)
    expect(finalState.time.year).toBe(30)
    expect(triggeredEventIds(events).length).toBeGreaterThanOrEqual(20)
    const total = events
      .filter((event) => event.type === "cultivation.gained")
      .reduce((sum, event) => sum + (event.type === "cultivation.gained" ? event.amount : 0), 0)
    expect(finalState.player.cultivation.exp).toBe(total)
    expect(total).toBeGreaterThan(0)
  })

  it("相同 initialState + seed + 指令 ⇒ 事件、最终状态完全一致", () => {
    const runA = runLifeSimulation({ initialState: initialStateAtAge10(1), seed: 42, years: 30 })
    const runB = runLifeSimulation({ initialState: initialStateAtAge10(1), seed: 42, years: 30 })

    expect(triggeredEventIds(runA.events)).toEqual(triggeredEventIds(runB.events))
    expect(runA.events).toEqual(runB.events)
    expect(runA.finalState).toEqual(runB.finalState)
  })

  it("不传 seed 时 initialState.rng 决定序列", () => {
    const runA = runLifeSimulation({ initialState: initialStateAtAge10(7), years: 10 })
    const runB = runLifeSimulation({ initialState: initialStateAtAge10(7), years: 10 })
    expect(runA.events).toEqual(runB.events)
  })

  it("不同 seed 在多轮模拟下产生不同的事件序列", () => {
    const sequences = [1, 2, 3, 4, 5].map(
      (seed) => runLifeSimulation({ initialState: initialStateAtAge10(0), seed, years: 20 }).events,
    )
    const unique = new Set(sequences.map((events) => JSON.stringify(events)))
    expect(unique.size).toBeGreaterThan(1)
  })

  it("initialState 不被 mutation", () => {
    const frozen = deepFreeze(initialStateAtAge10(3))
    expect(() => runLifeSimulation({ initialState: frozen, years: 20 })).not.toThrow()
    expect(frozen.time.year).toBe(10)
    expect(frozen.player.age).toBe(10)
    expect(frozen.player.cultivation.exp).toBe(0)
  })
})

