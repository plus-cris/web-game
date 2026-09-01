import { describe, expect, it } from "vitest"
import { CULTIVATION_CONFIG } from "./cultivation.ts"
import { validateCultivationConfig } from "../systems/cultivation/validateCultivationConfig.ts"

describe("CULTIVATION_CONFIG（生产配置）", () => {
  it("通过配置校验（无错误）", () => {
    expect(validateCultivationConfig(CULTIVATION_CONFIG)).toEqual([])
  })

  it("入口节点为 fanren:root（fanren 无 phase）", () => {
    expect(CULTIVATION_CONFIG.entryNodeId).toBe("fanren:root")
    const fanren = CULTIVATION_CONFIG.stages.find((stage) => stage.id === "fanren")
    expect(fanren?.phases).toEqual([])
  })

  it("lianqi 自 chuqi 起按 next 链推进到 dayuanman 顶点", () => {
    const nodes = new Map(CULTIVATION_CONFIG.nodes.map((node) => [node.id, node]))

    let current = nodes.get(CULTIVATION_CONFIG.entryNodeId)
    expect(current).toBeDefined()
    const visited: string[] = []
    while (current !== undefined && current.next !== null) {
      visited.push(current.id)
      current = nodes.get(current.next)
    }
    expect(current?.id).toBe("lianqi:dayuanman")
    expect(current?.next).toBeNull()
    expect(visited).toEqual([
      "fanren:root",
      "lianqi:chuqi",
      "lianqi:zhongqi",
      "lianqi:houqi",
    ])
  })

  it("lianqi 的 phase 集合为 chuqi/zhongqi/houqi/dayuanman（炼气起启用 phase）", () => {
    const lianqi = CULTIVATION_CONFIG.stages.find((stage) => stage.id === "lianqi")
    expect(lianqi?.phases).toEqual(["chuqi", "zhongqi", "houqi", "dayuanman"])
  })
})
