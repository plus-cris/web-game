import { describe, expect, it } from "vitest"
import { deriveSimulationSeed } from "../core/seed.ts"
import { characterGenesisScenario } from "../scenarios/character-genesis/CharacterGenesisScenario.ts"
import type { CharacterGenesisSample } from "../scenarios/character-genesis/CharacterGenesisTypes.ts"
import { fullLifeScenario } from "../scenarios/full-life/FullLifeScenario.ts"
import {
  executeScan,
  runSimulationScan,
  runSimulationTrace,
  SCAN_CRITERIA,
  type ScanCriterionId,
  type ScanOptions,
} from "./SimulationScan.ts"

/**
 * 注册式 Scan / Trace 测试（切片 4）。
 * 真实判据的生产链行为用小规模直接验证；命中 / 投影 / 提前停止等
 * 循环机制用 executeScan 注入判据覆盖（该入口不暴露给 CLI）。
 */

/** 注入式命中判据：强制全部命中，用于验证扫描循环与 trace 链路 */
const ALWAYS_MATCH_CRITERION = {
  matches: () => true,
  projectMatch: (sample: CharacterGenesisSample) => ({
    bazi: sample.bazi,
    problems: ["注入判据：强制命中（仅测试循环机制）"],
  }),
} as const

function injectedGenesisScan(
  options: ScanOptions,
  sampleSink?: Map<number, CharacterGenesisSample>,
) {
  return executeScan(
    options,
    "character-genesis",
    (runIndex) => {
      const sample = characterGenesisScenario.run(
        { runIndex, seed: deriveSimulationSeed(options.seed, runIndex) },
        {},
      )
      sampleSink?.set(runIndex, sample)
      return sample
    },
    ALWAYS_MATCH_CRITERION,
    (runIndex, derivedSeed, projection, trace) => ({
      criterionId: "character-genesis.invalid-bazi-structure" as const,
      runIndex,
      derivedSeed,
      projection,
      trace,
    }),
  )
}

describe("SCAN_CRITERIA（白名单注册表）", () => {
  it("criterionId 唯一且与注册键一致，scenarioId 与前缀对应", () => {
    const keys = Object.keys(SCAN_CRITERIA)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toContain("full-life.no-technique")
    expect(keys).toContain("character-genesis.invalid-bazi-structure")
    for (const key of keys) {
      const criterion = SCAN_CRITERIA[key as ScanCriterionId]
      if (criterion === undefined) {
        throw new Error(`注册键 ${key} 缺判据`)
      }
      expect(criterion.criterionId).toBe(key)
      expect(criterion.scenarioId).toBe(key.split(".")[0])
      expect(criterion.description.length).toBeGreaterThan(0)
    }
  })

  it("no-technique 判据：真实样本正常判 false，投影含五个精简字段", () => {
    const criterion = SCAN_CRITERIA["full-life.no-technique"]
    const sample = fullLifeScenario.run(
      { runIndex: 0, seed: deriveSimulationSeed("scan-registry-v1", 0) },
      {},
    )
    expect(criterion.matches(sample)).toBe(sample.finalActiveTechniqueId === null)
    const projection = criterion.projectMatch(sample)
    expect(Object.keys(projection).sort()).toEqual(
      ["deathAge", "eventCounts", "finalExp", "mainRootElement", "naturalLifespan"].sort(),
    )
  })

  it("invalid-bazi 判据：生产八字判 false，五虎遁被破坏判 true", () => {
    const criterion = SCAN_CRITERIA["character-genesis.invalid-bazi-structure"]
    const healthy = characterGenesisScenario.run(
      { runIndex: 0, seed: deriveSimulationSeed("scan-registry-v2", 0) },
      {},
    )
    expect(criterion.matches(healthy)).toBe(false)

    const tampered = {
      ...healthy,
      bazi: {
        ...healthy.bazi,
        // 五虎遁：甲年寅月起丙——改为丁即破坏推导
        month: { stem: "丁" as const, branch: "寅" as const },
      },
    }
    expect(criterion.matches(tampered)).toBe(true)
    const projection = criterion.projectMatch(tampered)
    expect(projection.problems.length).toBeGreaterThan(0)
  })
})

describe("runSimulationScan（白名单入口）", () => {
  it("生产链正常时 invalid-bazi 扫描零命中且报告字段齐全", () => {
    const report = runSimulationScan({
      criterionId: "character-genesis.invalid-bazi-structure",
      runs: 200,
      seed: "scan-genesis-v1",
      limit: 4,
    })
    expect(report.kind).toBe("scan")
    expect(report.criterionId).toBe("character-genesis.invalid-bazi-structure")
    expect(report.scenarioId).toBe("character-genesis")
    expect(report.seed).toBe("scan-genesis-v1")
    expect(report.requestedRuns).toBe(200)
    expect(report.scannedRuns).toBe(200)
    expect(report.limit).toBe(4)
    expect(report.matches).toEqual([])
  })

  it("同参数两次扫描 ⇒ 逐字节一致（确定性 Contract）", () => {
    const options = {
      criterionId: "character-genesis.invalid-bazi-structure",
      runs: 100,
      seed: "scan-determinism",
      limit: 3,
    } as const satisfies ScanOptions
    expect(JSON.stringify(runSimulationScan(options))).toBe(
      JSON.stringify(runSimulationScan(options)),
    )
  })

  it("limit=0 不扫描任何一局", () => {
    const report = runSimulationScan({
      criterionId: "character-genesis.invalid-bazi-structure",
      runs: 50,
      seed: "scan-zero-limit",
      limit: 0,
    })
    expect(report.scannedRuns).toBe(0)
    expect(report.matches).toEqual([])
    expect(report.requestedRuns).toBe(50)
  })

  it("达到 limit 提前停止（runs=10 / limit=3 ⇒ 只扫前 3 局）", () => {
    const report = injectedGenesisScan({
      criterionId: "character-genesis.invalid-bazi-structure",
      runs: 10,
      seed: "scan-early-stop",
      limit: 3,
    })
    expect(report.scannedRuns).toBe(3)
    expect(report.matches.map((match) => match.runIndex)).toEqual([0, 1, 2])
  })

  it("match 携带 runIndex / derivedSeed / trace 复现参数", () => {
    const report = injectedGenesisScan({
      criterionId: "character-genesis.invalid-bazi-structure",
      runs: 4,
      seed: "scan-match-fields",
      limit: 2,
    })
    for (const match of report.matches) {
      expect(match.derivedSeed).toBe(deriveSimulationSeed("scan-match-fields", match.runIndex))
      expect(match.trace).toEqual({
        scenarioId: "character-genesis",
        masterSeed: "scan-match-fields",
        runIndex: match.runIndex,
      })
    }
  })

  it("scan 命中样本可被 trace 精确复现（sample 逐字段相等）", () => {
    const samples = new Map<number, CharacterGenesisSample>()
    const report = injectedGenesisScan(
      {
        criterionId: "character-genesis.invalid-bazi-structure",
        runs: 5,
        seed: "scan-trace-chain",
        limit: 2,
      },
      samples,
    )
    expect(report.matches.length).toBe(2)
    for (const match of report.matches) {
      const traced = runSimulationTrace(match.trace)
      expect(traced.kind).toBe("trace")
      expect(traced.derivedSeed).toBe(match.derivedSeed)
      expect(traced.sample).toEqual(samples.get(match.runIndex))
    }
  })

  it("未知判据明确报错（白名单外一律拒绝）", () => {
    expect(() =>
      runSimulationScan({
        // 故意传入白名单外的运行时值，验证注册表查找拒绝路径
        criterionId: "full-life.custom-expression" as ScanCriterionId,
        runs: 5,
        seed: "scan-unknown",
        limit: 1,
      }),
    ).toThrow(/未知扫描判据/)
  })

  it("runs / limit 非法值走 RangeError（参数错误不是扫描结果）", () => {
    const base = { criterionId: "character-genesis.invalid-bazi-structure", seed: "scan-invalid", limit: 1 } as const
    expect(() => runSimulationScan({ ...base, runs: 0 })).toThrow(RangeError)
    expect(() => runSimulationScan({ ...base, runs: 1.5 })).toThrow(RangeError)
    expect(() => runSimulationScan({ ...base, runs: 2 ** 32 + 1 })).toThrow(RangeError)
    expect(() =>
      runSimulationScan({ ...base, runs: 5, limit: -1 }),
    ).toThrow(RangeError)
    expect(() =>
      runSimulationScan({ ...base, runs: 5, limit: 0.5 }),
    ).toThrow(RangeError)
  })
})

describe("runSimulationTrace（单局复现）", () => {
  it("character-genesis：与直接调用生产 Scenario 完全相等", () => {
    const masterSeed = "trace-genesis-v1"
    const trace = runSimulationTrace({ scenarioId: "character-genesis", masterSeed, runIndex: 7 })
    expect(trace.kind).toBe("trace")
    expect(trace.scenarioId).toBe("character-genesis")
    expect(trace.masterSeed).toBe(masterSeed)
    expect(trace.runIndex).toBe(7)
    expect(trace.derivedSeed).toBe(deriveSimulationSeed(masterSeed, 7))
    expect(trace.sample).toEqual(
      characterGenesisScenario.run(
        { runIndex: 7, seed: deriveSimulationSeed(masterSeed, 7) },
        {},
      ),
    )
  })

  it("full-life：与直接调用生产 Scenario 完全相等", () => {
    const masterSeed = "trace-full-life-v1"
    const trace = runSimulationTrace({ scenarioId: "full-life", masterSeed, runIndex: 1 })
    expect(trace.derivedSeed).toBe(deriveSimulationSeed(masterSeed, 1))
    expect(trace.sample).toEqual(
      fullLifeScenario.run(
        { runIndex: 1, seed: deriveSimulationSeed(masterSeed, 1) },
        {},
      ),
    )
    expect(() => JSON.stringify(trace)).not.toThrow()
  })

  it("非法 runIndex 走 RangeError（deriveSimulationSeed 前置断言）", () => {
    expect(() =>
      runSimulationTrace({ scenarioId: "character-genesis", masterSeed: "t", runIndex: -1 }),
    ).toThrow(RangeError)
    expect(() =>
      runSimulationTrace({ scenarioId: "character-genesis", masterSeed: "t", runIndex: 1.5 }),
    ).toThrow(RangeError)
    expect(() =>
      runSimulationTrace({ scenarioId: "character-genesis", masterSeed: "t", runIndex: 2 ** 32 }),
    ).toThrow(RangeError)
  })

  it("未知 scenario 明确报错", () => {
    expect(() =>
      runSimulationTrace({
        // 白名单外的运行时值，验证 default 分支拒绝
        scenarioId: "life" as "full-life",
        masterSeed: "t",
        runIndex: 0,
      }),
    ).toThrow(/未知复现场景/)
  })
})
