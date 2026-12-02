import { describe, expect, it } from "vitest"
import { CoreBus, issueCommand, runQuery } from "../../core/index.ts"
import { TechniquesModule, techniqueLearned, techniquesInitialize, techniquesLearn, techniquesStateQuery } from "./index.ts"

describe("功法模块", () => {
  it("未知功法在落地前失败，不改状态也不发布学习事件", () => {
    const bus = new CoreBus()
    new TechniquesModule().register(bus)
    bus.dispatchCommand(issueCommand(techniquesInitialize, undefined))
    const events: unknown[] = []
    bus.subscribe(techniqueLearned, (event) => events.push(event))

    expect(() => bus.dispatchCommand(issueCommand(techniquesLearn, {
      characterId: "player",
      techniqueId: "不存在的功法",
    }))).toThrow("未知功法")
    expect(bus.executeQuery(runQuery(techniquesStateQuery, undefined))).toEqual({
      knownTechniqueIds: [],
      activeTechniqueId: null,
    })
    expect(events).toEqual([])
  })
})
