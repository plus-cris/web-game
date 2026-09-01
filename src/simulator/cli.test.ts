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
    expect(output).toContain("Simulation: character-genesis")
    expect(output).toContain("Runs: 100")
    expect(output).toContain("Seed: cli-test")
    expect(output).toContain("Primary Element")
    expect(output).toContain("Wood")
    expect(output).toContain("Spiritual Root")
    expect(output).toContain("Normal")
    expect(output).toContain("By Element")
    expect(output).toContain("Attributes")
    expect(output).toContain("Talents")
    expect(output).toContain("Duration: 25.00 ms")
    expect(output).toContain("Runs/sec: 4000")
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
    expect(output).not.toContain("Duration")
    expect(output).not.toContain("Runs/sec")
  })
})

describe("Full Life CLI（投胎 → 人生 → 死亡闭环）", () => {
  it("运行真实 Runner：全部寿终、事件与境界统计齐全", () => {
    const report = runFullLifeSimulation({ runs: 30, seed: "cli-full-life-test" })
    const output = formatFullLifeReport(report, { durationMs: 25, runsPerSecond: 1_200 })

    expect(report.scenarioId).toBe("full-life")
    expect(report.result.total).toBe(30)
    // 固定寿命 80：所有样本死于 80 岁、死因 old_age
    expect(report.result.deathAge).toMatchObject({ count: 30, min: 80, max: 80 })
    expect(report.result.deathCause.old_age).toEqual({ count: 30, rate: 1 })
    expect(report.result.eventTotals["ordinary_day"]).toBeGreaterThan(0)
    expect(Object.values(report.result.finalRealm).reduce((sum, e) => sum + e.count, 0)).toBe(30)

    expect(output).toContain("Simulation: full-life")
    expect(output).toContain("Runs: 30")
    expect(output).toContain("Seed: cli-full-life-test")
    expect(output).toContain("Death")
    expect(output).toContain("Old Age  100.00% (30)")
    expect(output).toContain("Final Realm")
    expect(output).toContain("Breakthroughs & Cultivation")
    expect(output).toContain("Events (total across runs)")
    expect(output).toContain("Outcomes (total across runs)")
    expect(output).toContain("Realm by Element")
    expect(output).toContain("Intelligence -> Insight")
    expect(output).toContain("Duration: 25.00 ms")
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
      output.indexOf("Outcomes (total across runs)"),
      output.indexOf("Realm by Element"),
    )

    expect(section).toContain("Outcomes (total across runs)")
    expect(section.indexOf("middle:event  3")).toBeLessThan(section.indexOf("a_event:a_outcome  2"))
    expect(section.indexOf("a_event:a_outcome  2")).toBeLessThan(section.indexOf("z_event:z_outcome  2"))
    expect(section).not.toContain("%")
    expect(section.toLowerCase()).not.toContain("rate")
  })

  it("Intelligence -> Insight 区段：按智力数值升序、含 avg/run 列", () => {
    const report = runFullLifeSimulation({ runs: 30, seed: "cli-full-life-test" })
    const output = formatFullLifeReport(report)

    // 提取区段行：形如 "  <int>  runs N  insights M  avg/run X.XX"
    // （无 timing 参数时不存在 Duration 锚点，截到文末）
    const durationAt = output.indexOf("Duration")
    const section = output.slice(
      output.indexOf("Intelligence -> Insight"),
      durationAt === -1 ? undefined : durationAt,
    )
    const rowPattern = /^  (\d+)  runs \d+  insights \d+  avg\/run \d+\.\d{2}$/gm
    const rows = [...section.matchAll(rowPattern)].map((match) => Number(match[1]))

    expect(rows.length).toBeGreaterThan(0)
    // 升序排列且与报告分组键一致
    expect(rows).toEqual([...rows].sort((a, b) => a - b))
    expect(rows.map(String)).toEqual(
      Object.keys(report.result.insightByIntelligence).sort((a, b) => Number(a) - Number(b)),
    )
    // 每行 runs 之和 = 总局数
    const runsSum = [...section.matchAll(/runs (\d+)/g)].reduce(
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
    expect(output).not.toContain("Duration")
  })
})
