import { describe, expect, it } from "vitest"
import { createTestGameState } from "./gameStateFixtures.ts"

describe("createTestGameState", () => {
  it("默认返回完整、中性的开局状态", () => {
    const state = createTestGameState()

    expect(state.time.year).toBe(0)
    expect(state.player.age).toBe(0)
    expect(state.player.cultivation).toEqual({ stage: "凡人", phase: null, exp: 0 })
    expect(state.player.acquired.resources).toEqual({ 气血: 100, 灵石: 0, 声望: 0, 真气: 0 })
    expect(state.player.acquired.techniques).toEqual({
      knownTechniqueIds: [],
      activeTechniqueId: null,
    })
  })

  it("year 默认同步 player.age，显式 age 可以独立覆盖", () => {
    expect(createTestGameState({ year: 12 }).player.age).toBe(12)
    expect(createTestGameState({ year: 12, player: { age: 7 } }).player.age).toBe(7)
  })

  it("深层局部覆盖不要求重写完整 player/acquired/life", () => {
    const state = createTestGameState({
      year: 20,
      player: {
        cultivation: { stage: "炼气", phase: "中期", exp: 350 },
        life: { lifespanLimit: 120 },
        resources: { 灵石: 42 },
        techniques: {
          knownTechniqueIds: ["厚土培元功"],
          activeTechniqueId: "厚土培元功",
        },
      },
      flags: { joined_sect: true },
      eventHistory: {
        occurrences: { 云游老道: { count: 1, lastTriggeredSeason: 18 } },
      },
    })

    expect(state.player.cultivation).toEqual({ stage: "炼气", phase: "中期", exp: 350 })
    expect(state.player.life).toEqual({
      status: "alive",
      naturalLifespan: 80,
      lifespanLimit: 120,
      death: null,
    })
    expect(state.player.acquired.resources).toEqual({ 气血: 100, 灵石: 42, 声望: 0, 真气: 0 })
    expect(state.player.acquired.techniques.activeTechniqueId).toBe("厚土培元功")
    expect(state.flags).toEqual({ joined_sect: true })
    expect(state.eventHistory.occurrences["云游老道"]).toEqual({
      count: 1,
      lastTriggeredSeason: 18,
    })
  })

  it("每次构造都返回独立的深层可变容器", () => {
    const a = createTestGameState()
    const b = createTestGameState()

    expect(a).not.toBe(b)
    expect(a.player).not.toBe(b.player)
    expect(a.player.acquired.resources).not.toBe(b.player.acquired.resources)
    expect(a.player.acquired.techniques.knownTechniqueIds).not.toBe(
      b.player.acquired.techniques.knownTechniqueIds,
    )
    expect(a.eventHistory.occurrences).not.toBe(b.eventHistory.occurrences)
    expect(a.flags).not.toBe(b.flags)
  })
})
