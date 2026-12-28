import { describe, expect, it } from "vitest"
import {
  formatCharacterGenesisReport,
  formatFullLifeReport,
  formatSimulationCliOutput,
  parseSimulationCliArgs,
  runCharacterGenesisSimulation,
  runFullLifeSimulation,
} from "./cli.ts"

describe("parseSimulationCliArgs", () => {
  it("无参数时使用 character-genesis 的轻量默认值", () => {
    expect(parseSimulationCliArgs([])).toEqual({
      scenario: "character-genesis",
      runs: 10_000,
      seed: "character-genesis-v1",
      json: false,
    })
  })

  it("解析 character-genesis、runs、seed 与 json", () => {
    expect(parseSimulationCliArgs([
      "character-genesis",
      "--runs",
      "100000",
      "--seed",
      "balance-v1",
      "--json",
    ])).toEqual({
      scenario: "character-genesis",
      runs: 100_000,
      seed: "balance-v1",
      json: true,
    })
  })

  it.each([
    [["unknown"], "未知 Simulation Scenario"],
    [["character-genesis", "--runs"], "--runs 缺少数值"],
    [["character-genesis", "--runs", "0"], "runs 必须为正安全整数"],
    [["character-genesis", "--seed"], "--seed 缺少数值"],
    [["character-genesis", "--wat"], "未知参数"],
  ] as const)("拒绝非法参数 %j", (args, message) => {
    expect(() => parseSimulationCliArgs(args)).toThrow(message)
  })

  it("full-life 使用独立的轻量默认值（单局成本高）", () => {
    expect(parseSimulationCliArgs(["full-life"])).toEqual({
      scenario: "full-life",
      runs: 1_000,
      seed: "full-life-v1",
      json: false,
    })
  })
})

describe("Character Genesis CLI", () => {
  it("运行真实通用 Runner 并格式化完整分析分区与性能信息", () => {
    const report = runCharacterGenesisSimulation({ runs: 100, seed: "cli-test" })
    const output = formatCharacterGenesisReport(report, {
      durationMs: 25,
      runsPerSecond: 4_000,
    })

    expect(report.scenarioId).toBe("character-genesis")
    expect(report.result.total).toBe(100)
    expect(output).toContain("模拟场景: character-genesis")
    expect(output).toContain("局数: 100")
    expect(output).toContain("种子: cli-test")
    expect(output).toContain("主灵根")
    expect(output).toContain("木")
    expect(output).toContain("灵根品级")
    expect(output).toContain("Normal")
    expect(output).toContain("各灵根品级")
    expect(output).toContain("先天属性")
    expect(output).toContain("先天天赋")
    expect(output).toContain("耗时: 25.00 ms")
    expect(output).toContain("每秒局数: 4000")
  })

  it("json 模式只输出可还原的 deterministic report", () => {
    const options = parseSimulationCliArgs([
      "character-genesis",
      "--runs",
      "10",
      "--seed",
      "json-test",
      "--json",
    ])
    const report = runCharacterGenesisSimulation(options)
    const output = formatSimulationCliOutput(options, report, {
      durationMs: 25,
      runsPerSecond: 400,
    })

    expect(JSON.parse(output)).toEqual(report)
    expect(output).not.toContain("耗时")
    expect(output).not.toContain("每秒局数")
  })
})

describe("Full Life CLI（投胎 → 人生 → 死亡闭环）", () => {
  it("运行真实 Runner：全部寿终、事件与境界统计齐全", () => {
    const report = runFullLifeSimulation({ runs: 30, seed: "cli-full-life-test" })
    const output = formatFullLifeReport(report, { durationMs: 25, runsPerSecond: 1_200 })

    expect(report.scenarioId).toBe("full-life")
    expect(report.result.total).toBe(30)
    // 动态寿元：先天寿元 62~98，跨大境界突破可延寿（筑基+60 / 金丹+120 / 元婴+240），死因覆盖 5 种终局
    expect(report.result.deathAge).toMatchObject({ count: 30 })
    expect(report.result.deathAge.min).toBeGreaterThanOrEqual(10)
    expect(report.result.deathAge.max).toBeLessThanOrEqual(98 + 60 + 120 + 240)
    expect(report.result.naturalLifespan).toMatchObject({ count: 30 })
    expect(report.result.naturalLifespan.min).toBeGreaterThanOrEqual(62)
    expect(report.result.naturalLifespan.max).toBeLessThanOrEqual(98)
    expect(Object.values(report.result.deathCause).reduce((sum, e) => sum + e.count, 0)).toBe(30)
    expect(report.result.eventTotals["平淡的一天"]).toBeGreaterThan(0)
    expect(Object.values(report.result.finalRealm).reduce((sum, e) => sum + e.count, 0)).toBe(30)

    expect(output).toContain("模拟场景: full-life")
    expect(output).toContain("局数: 30")
    expect(output).toContain("种子: cli-full-life-test")
    expect(output).toContain("死亡")
    expect(output).toContain("寿尽")
    expect(output).toContain("最终境界")
    expect(output).toContain("突破与修为")
    // v0.11：后天资源区四行（含真气）
    expect(output).toContain("后天资源")
    expect(output).toContain("真气  avg")
    expect(output).toContain("人生事件（跨局累计）")
    expect(output).toContain("事件结果（跨局累计）")
    expect(output).toContain("各灵根最终境界")
    expect(output).toContain("智力与顿悟")
    expect(output).toContain("耗时: 25.00 ms")
  })

  it("Outcomes 区段按 count 降序、同数按复合键字典序，且不表述成概率", () => {
    const base = runFullLifeSimulation({ runs: 1, seed: "outcome-sort" })
    const report = {
      ...base,
      result: {
        ...base.result,
        outcomeTotals: {
          "z_event:z_outcome": 2,
          "a_event:a_outcome": 2,
          "middle:event": 3,
        },
      },
    }
    const output = formatFullLifeReport(report)
    const section = output.slice(
      output.indexOf("事件结果（跨局累计）"),
      output.indexOf("各灵根最终境界"),
    )

    expect(section).toContain("事件结果（跨局累计）")
    expect(section.indexOf("middle:event  3")).toBeLessThan(section.indexOf("a_event:a_outcome  2"))
    expect(section.indexOf("a_event:a_outcome  2")).toBeLessThan(section.indexOf("z_event:z_outcome  2"))
    expect(section).not.toContain("%")
    expect(section.toLowerCase()).not.toContain("rate")
  })

  it("智力与顿悟区段：按智力数值升序、含每局平均列", () => {
    const report = runFullLifeSimulation({ runs: 30, seed: "cli-full-life-test" })
    const output = formatFullLifeReport(report)

    // 提取区段行：形如 "  <int>  局数 N  顿悟 M  每局平均 X.XX"
    // （无 timing 参数时不存在 耗时 锚点，截到文末）
    const durationAt = output.indexOf("耗时")
    const section = output.slice(
      output.indexOf("智力与顿悟"),
      durationAt === -1 ? undefined : durationAt,
    )
    const rowPattern = /^  (\d+)  局数 \d+  顿悟 \d+  每局平均 \d+\.\d{2}$/gm
    const rows = [...section.matchAll(rowPattern)].map((match) => Number(match[1]))

    expect(rows.length).toBeGreaterThan(0)
    // 升序排列且与报告分组键一致
    expect(rows).toEqual([...rows].sort((a, b) => a - b))
    expect(rows.map(String)).toEqual(
      Object.keys(report.result.insightByIntelligence).sort((a, b) => Number(a) - Number(b)),
    )
    // 每行 局数 之和 = 总局数
    const runsSum = [...section.matchAll(/局数 (\d+)/g)].reduce(
      (sum, match) => sum + Number(match[1]),
      0,
    )
    expect(runsSum).toBe(report.result.total)
    // 不出现「触发率」语义（每局平均次数 ≠ 每次机会触发率）
    expect(section).not.toContain("%")
  })

  it("同 seed + runs ⇒ 完全相同的 report（确定性闭环）", () => {
    const runA = runFullLifeSimulation({ runs: 20, seed: "determinism" })
    const runB = runFullLifeSimulation({ runs: 20, seed: "determinism" })

    expect(runA).toEqual(runB)
  })

  it("json 模式输出可还原 report", () => {
    const options = parseSimulationCliArgs(["full-life", "--runs", "10", "--seed", "fl-json", "--json"])
    const report = runFullLifeSimulation(options)
    const output = formatSimulationCliOutput(options, report, {
      durationMs: 25,
      runsPerSecond: 400,
    })

    expect(JSON.parse(output)).toEqual(report)
    expect(JSON.parse(output).result.outcomeTotals).toEqual(report.result.outcomeTotals)
    expect(output).not.toContain("耗时")
  })
})
