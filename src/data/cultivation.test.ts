import { describe, expect, it } from "vitest"
import { CULTIVATION_CONFIG } from "./module/cultivation/index.ts"
import { validateCultivationConfig } from "../modules/cultivation/index.ts"

describe("CULTIVATION_CONFIG（生产配置）", () => {
  it("通过配置校验（无错误）", () => {
    expect(validateCultivationConfig(CULTIVATION_CONFIG)).toEqual([])
  })

  it("入口节点为 凡人:根基（凡人 无 phase，展示名同为 凡人）", () => {
    expect(CULTIVATION_CONFIG.entryNodeId).toBe("凡人:根基")
    const mortalStage = CULTIVATION_CONFIG.stages.find((stage) => stage.id === "凡人")
    expect(mortalStage).toEqual({ id: "凡人", name: "凡人", phases: [] })
  })

  it("凡人 → 炼气 → 筑基 → 金丹 → 元婴 按 next 链推进到 元婴:大圆满 顶点", () => {
    const nodes = new Map(CULTIVATION_CONFIG.nodes.map((node) => [node.id, node]))

    let current = nodes.get(CULTIVATION_CONFIG.entryNodeId)
    expect(current).toBeDefined()
    const visited: string[] = []
    while (current !== undefined && current.next !== null) {
      visited.push(current.id)
      current = nodes.get(current.next)
    }
    expect(current?.id).toBe("元婴:大圆满")
    expect(current?.next).toBeNull()
    expect(visited).toEqual([
      "凡人:根基",
      "炼气:初期",
      "炼气:中期",
      "炼气:后期",
      "炼气:大圆满",
      "筑基:初期",
      "筑基:中期",
      "筑基:后期",
      "筑基:大圆满",
      "金丹:初期",
      "金丹:中期",
      "金丹:后期",
      "金丹:大圆满",
      "元婴:初期",
      "元婴:中期",
      "元婴:后期",
    ])
  })

  it("炼气/筑基/金丹/元婴 的 phase 集合均为 初期/中期/后期/大圆满", () => {
    for (const stageId of ["炼气", "筑基", "金丹", "元婴"] as const) {
      const stage = CULTIVATION_CONFIG.stages.find((item) => item.id === stageId)
      expect(stage).toEqual({
        id: stageId,
        name: stageId,
        phases: ["初期", "中期", "后期", "大圆满"],
      })
    }
  })
})
