import { createLifeState } from "./index.ts"
import { describe, expect, it } from "vitest"
import { CoreBus, issueCommand, runQuery } from "../../core/index.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { aggregateCharacterAttributes } from "../../testing/characterAttributesProjection.ts"
import { CharacterModule, characterAttributesQuery, characterInitialize, characterSnapshotQuery } from "./index.ts"
import type { CharacterStatsConfig } from "./index.ts"

function setup(stats?: CharacterStatsConfig) {
  const bus = new CoreBus()
  const module = new CharacterModule(stats === undefined ? {} : { stats })
  module.register(bus)
  return { bus, module }
}

describe("角色属性公开查询与 Owner 边界", () => {
  it("未初始化时属性查询失败，快照仍为空", () => {
    const { bus } = setup()
    expect(() => bus.executeQuery(runQuery(characterAttributesQuery, { stage: "凡人", phase: null }))).toThrow(RangeError)
    expect(bus.executeQuery(runQuery(characterSnapshotQuery, undefined))).toBeNull()
  })

  it("Query 与旧适配一致，境界变化立即重新派生且不写状态、不发事件", () => {
    const stats: CharacterStatsConfig = { attributeFloor: 0, modifiers: [
      { sourceId: "境界", stage: "炼气", phase: "初期", attributes: { luck: 5 } },
    ] }
    const { bus, module } = setup(stats)
    const legacy = createTestGameState()
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: legacy.player.innate, naturalLifespan: 80 }))
    const before = JSON.stringify(module.getState())
    for (const cultivation of [{ stage: "凡人", phase: null }, { stage: "炼气", phase: "初期" }]) {
      const { result, events } = bus.withEventTrace(() => bus.executeQuery(runQuery(characterAttributesQuery, cultivation)))
      expect(result).toEqual(aggregateCharacterAttributes({ ...legacy, player: { ...legacy.player, cultivation: { ...cultivation, exp: 0 } } }, stats))
      expect(events).toEqual([])
    }
    expect(JSON.stringify(module.getState())).toBe(before)
  })

  it("构造时拒绝非法配置，隔离后续配置变更", () => {
    expect(() => setup({ attributeFloor: 0.5, modifiers: [] })).toThrow(/属性配置非法/)
    const stats: CharacterStatsConfig = { attributeFloor: 0, modifiers: [] }
    const { bus } = setup(stats)
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: createTestInnateProfile(), naturalLifespan: 80 }))
    stats.attributeFloor = 999
    expect(bus.executeQuery(runQuery(characterAttributesQuery, { stage: "凡人", phase: null })).luck).toBe(10)
  })

  it("初始化输入与查询结果均不能修改 Owner 的先天属性", () => {
    const { bus, module } = setup()
    const innate = createTestInnateProfile()
    bus.dispatchCommand(issueCommand(characterInitialize, { innate, naturalLifespan: 80 }))
    innate.attributes.luck = 999
    const state = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
    expect(state?.innate.attributes.luck).toBe(10)
    expect(() => { state!.innate.attributes.luck = 888 }).toThrow(TypeError)
    expect(module.getState()?.innate.attributes.luck).toBe(10)
  })

  it("恢复存档隔离输入，派生结果修改不会污染后续查询", () => {
    const { bus, module } = setup()
    const state = { id: "player", age: 33, innate: createTestInnateProfile(), life: createLifeState(80) }
    module.restore(state)
    state.age = 44
    state.innate.attributes.luck = 999
    const query = runQuery(characterAttributesQuery, { stage: "凡人", phase: null })
    const result = bus.executeQuery(query)
    result.luck = 888
    expect(bus.executeQuery(query).luck).toBe(10)
    expect(module.getState()?.age).toBe(33)
  })
})
