import { describe, expect, it } from "vitest"
import { createInitialState } from "../../../engine/GameState.ts"
import type { DomainEvent } from "../../../engine/DomainEvent.ts"
import { deepFreeze } from "../../../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../../../testing/characterFixtures.ts"
import { runLifeSimulation } from "./runLifeSimulation.ts"
import { createTestWorld } from "../../../testing/worldFixtures.ts"

function initialStateAtAge10(seed: number) {
  return {
    ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed, innate: createTestInnateProfile() }),
    time: { year: 10 },
    player: {
      id: "player",
      age: 10,
      innate: createTestInnateProfile(),
      acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } },
      cultivation: { stage: "凡人", phase: null, exp: 0 },
      life: { status: "alive" as const, naturalLifespan: 80, lifespanLimit: 80, death: null },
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

  it("寿终年份立即停止：finalState 停在死亡年，事件流终于 character.died，无重复 GAME_ALREADY_ENDED", () => {
    const base = createInitialState({ world: createTestWorld(), seed: 9, innate: createTestInnateProfile(), naturalLifespan: 26 })
    const initialState = {
      ...base,
      time: { year: 10 },
      player: { ...base.player, age: 10 },
    }

    const { finalState, events } = runLifeSimulation({ initialState, years: 50 })

    expect(finalState.player.life.status).toBe("dead")
    expect(finalState.player.life.death).toEqual({ cause: "寿尽", age: 26, atYear: 26 })
    expect(finalState.player.age).toBe(26)
    // 10 → 26 恰好 16 次 time.advanced；死亡后 34 个年份不再产生任何事件
    expect(events.filter((event) => event.type === "time.advanced")).toHaveLength(16)
    expect(events[events.length - 1]).toMatchObject({
      type: "character.died",
      cause: "寿尽",
      age: 26,
    })
    expect(events.some((event) => event.type === "command.rejected")).toBe(false)
    expect(triggeredEventIds(events).filter((id) => id === "寿终正寝")).toHaveLength(1)
  })

  it("同 seed + 短寿命 ⇒ 相同死亡年份与完整事件流", () => {
    const makeInitial = () => {
      const base = createInitialState({ world: createTestWorld(), seed: 5, innate: createTestInnateProfile(), naturalLifespan: 15 })
      return { ...base, time: { year: 10 }, player: { ...base.player, age: 10 } }
    }
    const runA = runLifeSimulation({ initialState: makeInitial(), years: 30 })
    const runB = runLifeSimulation({ initialState: makeInitial(), years: 30 })

    expect(runA.events).toEqual(runB.events)
    expect(runA.finalState).toEqual(runB.finalState)
    expect(runA.finalState.player.life.death?.age).toBe(15)
  })
})

