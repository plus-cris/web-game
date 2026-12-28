import { describe, expect, it } from "vitest"
import { CoreBus, issueCommand, runQuery } from "../../core/index.ts"
import { TechniquesModule, techniquesActivate, techniquesInitialize, techniquesLearn, techniquesStateQuery } from "./index.ts"

describe("Techniques Owner", () => {
  it("学习同步落地、首功法自动主修、重复学习幂等，查询不能修改状态", () => {
    const bus = new CoreBus()
    new TechniquesModule().register(bus)
    bus.dispatchCommand(issueCommand(techniquesInitialize, undefined))
    const learn = (techniqueId: string) => bus.dispatchCommand(issueCommand(techniquesLearn, { characterId: "player", techniqueId }))
    expect(learn("青木引气诀")).toEqual({ becameActive: true, alreadyKnown: false })
    expect(learn("青木引气诀")).toEqual({ becameActive: false, alreadyKnown: true })
    learn("赤炎吐纳法")
    const state = bus.executeQuery(runQuery(techniquesStateQuery, undefined))
    expect(state).toEqual({ knownTechniqueIds: ["青木引气诀", "赤炎吐纳法"], activeTechniqueId: "青木引气诀" })
    expect(Object.isFrozen(state.knownTechniqueIds)).toBe(true)
    expect(Reflect.set(state, "activeTechniqueId", null)).toBe(false)
  })
  it("恢复复制输入，坏主修引用拒绝且保留原状态", () => {
    const module = new TechniquesModule()
    const source = { knownTechniqueIds: ["青木引气诀"], activeTechniqueId: "青木引气诀" }
    module.restore(source)
    source.knownTechniqueIds.length = 0
    expect(module.getState()?.knownTechniqueIds).toEqual(["青木引气诀"])
    const before = module.getState()
    expect(() => module.restore({ knownTechniqueIds: [], activeTechniqueId: "青木引气诀" })).toThrow("功法持有存档非法")
    expect(module.getState()).toBe(before)
  })
})


it("配置只允许已学功法；重复配置无事件、未知功法不修改状态", () => {
  const bus = new CoreBus()
  const module = new TechniquesModule()
  module.register(bus)
  module.restore({ knownTechniqueIds: ["青木引气诀", "赤炎吐纳法"], activeTechniqueId: "青木引气诀" })
  const trace = bus.withEventTrace(() => bus.dispatchCommand(issueCommand(techniquesActivate, { techniqueId: "赤炎吐纳法" })))
  expect(trace.result).toEqual({ changed: true })
  expect(trace.events).toEqual([{ type: "technique.activated", payload: { previousTechniqueId: "青木引气诀", techniqueId: "赤炎吐纳法" } }])
  const before = module.getState()
  expect(bus.withEventTrace(() => bus.dispatchCommand(issueCommand(techniquesActivate, { techniqueId: "赤炎吐纳法" }))).events).toEqual([])
  expect(() => bus.dispatchCommand(issueCommand(techniquesActivate, { techniqueId: "未学功法" }))).toThrow("只能配置已经习得的功法")
  expect(module.getState()).toBe(before)
})
