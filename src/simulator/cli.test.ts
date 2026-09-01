import { describe, expect, it } from "vitest"
import {
  formatCharacterGenesisReport,
  formatSimulationCliOutput,
  parseSimulationCliArgs,
  runCharacterGenesisSimulation,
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
