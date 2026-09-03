import { describe, expect, it } from "vitest"
import { CULTIVATION_CONFIG } from "./cultivation.ts"
import { validateCultivationConfig } from "../systems/cultivation/validateCultivationConfig.ts"

describe("CULTIVATION_CONFIG（生产配置）", () => {
  it("通过配置校验（无错误）", () => {
    expect(validateCultivationConfig(CULTIVATION_CONFIG)).toEqual([])
  })

  it("入口节点为 凡人:根基（凡人 无 phase，展示名同为 凡人）", () => {
    expect(CULTIVATION_CONFIG.entryNodeId).toBe("凡人:根基")
    const mortalStage = CULTIVATION_CONFIG.stages.find((stage) => stage.id === "凡人")
    expect(mortalStage).toEqual({ id: "凡人", name: "凡人", phases: [] })
  })

  it("炼气 自 初期 起按 next 链推进到 大圆满 顶点", () => {
    const nodes = new Map(CULTIVATION_CONFIG.nodes.map((node) => [node.id, node]))

    let current = nodes.get(CULTIVATION_CONFIG.entryNodeId)
    expect(current).toBeDefined()
    const visited: string[] = []
    while (current !== undefined && current.next !== null) {
      visited.push(current.id)
      current = nodes.get(current.next)
    }
    expect(current?.id).toBe("炼气:大圆满")
    expect(current?.next).toBeNull()
    expect(visited).toEqual([
      "凡人:根基",
      "炼气:初期",
      "炼气:中期",
      "炼气:后期",
    ])
  })

  it("炼气 的 phase 集合为 初期/中期/后期/大圆满（炼气起启用 phase，展示名同为 炼气）", () => {
    const qiRefiningStage = CULTIVATION_CONFIG.stages.find((stage) => stage.id === "炼气")
    expect(qiRefiningStage).toEqual({
      id: "炼气",
      name: "炼气",
      phases: ["初期", "中期", "后期", "大圆满"],
    })
  })
})
