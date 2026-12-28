import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/index.ts"
import { issueCommand } from "../../core/index.ts"
import { runQuery } from "../../core/index.ts"
import { RESOURCE_CONFIG } from "../../data/module/resources/index.ts"
import { settleResourceChange } from "./settleResourceChange.ts"
import type { ResourcesConfig } from "./resource.types.ts"
import {
  ResourcesModule, worldProtectionQuery,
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

  it("命令只结算一次，声望下限保持历史数值", () => {
    const { bus, module } = 建装配()
    bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
    bus.dispatchCommand(
      issueCommand(resourcesApplyChange, {
        characterId: "player",
        resource: "声望",
        requestedDelta: -150,
      }),
    )
    expect(module.getState()?.声望).toBe(-100)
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

it("Resources 恢复、配置和查询隔离输入；坏恢复不替换状态", () => {
  const config = structuredClone(RESOURCE_CONFIG)
  const { bus, module } = 建装配(config)
  const initial = { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }
  module.restore(initial)
  initial.气血 = 1
  config.气血.max = 1
  expect(bus.executeQuery(runQuery(resourcesStateQuery, undefined)).气血).toBe(100)
  expect(Reflect.set(module.getState()!, "气血", 0)).toBe(false)
  const before = module.getState()
  expect(() => module.restore({ ...initial, 气血: -1 })).toThrow("资源存档非法")
  expect(module.getState()).toBe(before)
  bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: "player", resource: "气血", requestedDelta: 5 }))
  expect(module.getState()?.气血).toBe(100)
})

it("命令产生的有限小数可恢复；无上限资源溢出时拒绝且保持原状态", () => {
  const { bus, module } = 建装配()
  bus.dispatchCommand(issueCommand(resourcesInitialize, undefined))
  bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: "player", resource: "灵石", requestedDelta: 0.5 }))
  const restored = new ResourcesModule()
  restored.restore(module.getState()!)
  expect(restored.getState()?.灵石).toBe(0.5)
  module.restore({ 气血: 100, 灵石: Number.MAX_VALUE, 声望: 0, 真气: 0 })
  const before = module.getState()
  expect(() => bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: "player", resource: "灵石", requestedDelta: Number.MAX_VALUE }))).toThrow("超出有限数范围")
  expect(module.getState()).toBe(before)
})


it("战外护盾查询不能通过嵌套引用修改 Owner，恢复输入也隔离", () => {
  const { bus, module } = 建装配()
  const input = { base: 12, sources: { 盾: { waiting: true, readyAt: 0, cooldown: 3 } } }
  module.restoreProtection(input)
  input.base = 999; input.sources.盾.cooldown = 6
  const view = bus.executeQuery(runQuery(worldProtectionQuery, undefined))
  expect(view.base).toBe(12); expect(view.sources.盾?.cooldown).toBe(3)
  expect(Reflect.set(view, "base", 999)).toBe(false)
  expect(Reflect.set(view.sources.盾!, "cooldown", 6)).toBe(false)
  expect(bus.executeQuery(runQuery(worldProtectionQuery, undefined))).toEqual(view)
})
