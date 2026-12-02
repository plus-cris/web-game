import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/bus/CoreBus.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { runQuery } from "../../core/contracts/query.ts"
import { applyEvent } from "../../testing/legacy/applyEvent.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import { settleResourceChange } from "../../engine/resources/settleResourceChange.ts"
import type { ResourcesConfig } from "../../engine/resources/resource.types.ts"
import {
  ResourcesModule,
  resourceChanged,
  resourcesApplyChange,
  resourcesInitialize,
  resourcesStateQuery,
  resourcesValueQuery,
  type ResourceChangedPayload,
} from "./index.ts"

function 建装配(config?: ResourcesConfig): { bus: CoreBus; module: ResourcesModule } {
  const bus = new CoreBus()
  const module = new ResourcesModule(config ? { config } : {})
  module.register(bus)
  return { bus, module }
}

describe("ResourcesModule", () => {
  it("initialize 按默认配置写初值；重复初始化抛错", () => {
    const { bus, module } = 建装配()
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    expect(module.getState()).toEqual({ 气血: 100, 灵石: 0, 声望: 0, 真气: 0 })
    expect(() => bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))).toThrow(
      RangeError,
    )
  })

  it("构造期校验配置：非法配置显式抛错", () => {
    const bad = { ...RESOURCE_CONFIG, 气血: { initial: 999, min: 0, max: 100 } }
    expect(() => new ResourcesModule({ config: bad as ResourcesConfig })).toThrow(RangeError)
  })

  it("apply_change 结算与旧 settleResourceChange 逐字段一致，且落地 after", () => {
    const { bus, module } = 建装配()
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    const settlement = bus.dispatchCommand(
      issueCommand(resourcesApplyChange, {
        characterId: "player",
        resource: "灵石",
        requestedDelta: 25,
      }),
    )
    const legacy = settleResourceChange({
      current: 0,
      config: RESOURCE_CONFIG,
      resource: "灵石",
      requestedDelta: 25,
    })
    expect(settlement).toEqual(legacy)
    expect(module.getState()?.灵石).toBe(25)
  })

  it("上下限截断：上限夹断 / 下限夹断 / 恰好落界 appliedDelta 为 0", () => {
    const { bus } = 建装配()
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    // 气血 100/100 上限：再 +30 被夹断
    const capped = bus.dispatchCommand(
      issueCommand(resourcesApplyChange, {
        characterId: "player",
        resource: "气血",
        requestedDelta: 30,
      }),
    )
    expect(capped).toEqual({ before: 100, requestedDelta: 30, appliedDelta: 0, after: 100 })
    // 声望 -100 下限：-150 被夹断
    const floored = bus.dispatchCommand(
      issueCommand(resourcesApplyChange, {
        characterId: "player",
        resource: "声望",
        requestedDelta: -150,
      }),
    )
    expect(floored).toEqual({ before: 0, requestedDelta: -150, appliedDelta: -100, after: -100 })
  })

  it("resource.changed 事件携带完整结算事实（键序与旧事件一致）", () => {
    const { bus } = 建装配()
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    const seen: ResourceChangedPayload[] = []
    bus.subscribe(resourceChanged, (payload) => seen.push(payload))
    bus.dispatchCommand(
      issueCommand(resourcesApplyChange, {
        characterId: "player",
        resource: "灵石",
        requestedDelta: 5,
      }),
    )
    expect(seen).toEqual([
      {
        characterId: "player",
        resource: "灵石",
        before: 0,
        requestedDelta: 5,
        appliedDelta: 5,
        after: 5,
      },
    ])
    expect(Object.keys(seen[0] as unknown as Record<string, unknown>)).toEqual([
      "characterId",
      "resource",
      "before",
      "requestedDelta",
      "appliedDelta",
      "after",
    ])
  })

  it("落地语义与旧 applyEvent(resource.changed) 一致（只写 after，不重算）", () => {
    const { bus, module } = 建装配()
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    bus.dispatchCommand(
      issueCommand(resourcesApplyChange, {
        characterId: "player",
        resource: "声望",
        requestedDelta: -150,
      }),
    )
    const legacy = applyEvent(createTestGameState(), {
      type: "resource.changed",
      characterId: "player",
      resource: "声望",
      before: 0,
      requestedDelta: -150,
      appliedDelta: -100,
      after: -100,
    })
    expect(module.getState()?.声望).toBe(legacy.player.acquired.resources.声望)
  })

  it("查询只读：state / value 不变更状态；未初始化时显式失败", () => {
    const { bus } = 建装配()
    expect(() => bus.executeQuery(runQuery(resourcesStateQuery, undefined))).toThrow(RangeError)
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    const first = bus.executeQuery(runQuery(resourcesStateQuery, undefined))
    const second = bus.executeQuery(runQuery(resourcesStateQuery, undefined))
    expect(first).toEqual(second)
    expect(bus.executeQuery(runQuery(resourcesValueQuery, { resource: "气血" }))).toBe(100)
  })

  it("注入小表：截断按注入配置执行；restore 回填存档值", () => {
    const small: ResourcesConfig = {
      气血: { initial: 10, min: 0, max: 10 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 0, min: 0, max: null },
    }
    const { bus } = 建装配(small)
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    const settlement = bus.dispatchCommand(
      issueCommand(resourcesApplyChange, {
        characterId: "player",
        resource: "气血",
        requestedDelta: 99,
      }),
    )
    expect(settlement.after).toBe(10)

    const module = new ResourcesModule()
    module.restore({ 气血: 33, 灵石: 7, 声望: -2, 真气: 0 })
    expect(module.getState()).toEqual({ 气血: 33, 灵石: 7, 声望: -2, 真气: 0 })
  })
})
