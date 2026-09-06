import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import {
  DEFAULT_CHECK_PROFILE,
  parseSimulationValidationArgs,
  resolveSimulationExitCode,
  runSimulationValidation,
} from "./SimulationValidationCli.ts"
import { checkFullLifeResult, passedFromChecks } from "./SimulationChecks.ts"
import { runFullLifeSimulation } from "../cli.ts"
import type { SimulationCheckReport } from "./SimulationCheckTypes.ts"

describe("parseSimulationValidationArgs", () => {
  it("解析三种正式验收模式", () => {
    expect(parseSimulationValidationArgs(["golden"])).toEqual({
      mode: "golden",
      runs: undefined,
      seed: undefined,
      lifeSeed: undefined,
      limit: undefined,
      profile: undefined,
    })
    expect(parseSimulationValidationArgs(["balance", "--runs", "10000", "--seed", "v16"])).toMatchObject({
      mode: "balance",
      runs: 10000,
      seed: "v16",
    })
    expect(parseSimulationValidationArgs(["anomalies", "--limit", "4"])).toMatchObject({
      mode: "anomalies",
      limit: 4,
    })
  })

  it("解析 golden 单局 seed", () => {
    expect(parseSimulationValidationArgs(["golden", "--life-seed", "314159"]).lifeSeed).toBe(
      314159,
    )
  })

  it("拒绝缺失模式、未知参数和非法整数", () => {
    expect(() => parseSimulationValidationArgs([])).toThrow(/首个参数/)
    expect(() => parseSimulationValidationArgs(["unknown"])).toThrow(/首个参数/)
    expect(() => parseSimulationValidationArgs(["balance", "--wat"])).toThrow(/未知参数/)
    expect(() => parseSimulationValidationArgs(["balance", "--runs", "1.5"])).toThrow(
      /安全整数/,
    )
  })
})

describe("parseSimulationValidationArgs（check 模式）", () => {
  it("check 默认 profile 为 commit（集中声明在 DEFAULT_CHECK_PROFILE）", () => {
    expect(DEFAULT_CHECK_PROFILE).toBe("commit")
    expect(parseSimulationValidationArgs(["check"])).toMatchObject({
      mode: "check",
      profile: undefined,
    })
  })

  it("解析 --profile commit / balance", () => {
    expect(parseSimulationValidationArgs(["check", "--profile", "commit"]).profile).toBe("commit")
    expect(parseSimulationValidationArgs(["check", "--profile", "balance"]).profile).toBe("balance")
  })

  it("解析 --runs 与 --seed 覆盖档位默认值", () => {
    expect(
      parseSimulationValidationArgs(["check", "--profile", "balance", "--runs", "30", "--seed", "s1"]),
    ).toMatchObject({ mode: "check", profile: "balance", runs: 30, seed: "s1" })
  })

  it("非法 profile、缺失值与非 check 模式使用 --profile 都明确报错", () => {
    expect(() => parseSimulationValidationArgs(["check", "--profile", "strict"])).toThrow(
      /必须是 commit 或 balance/,
    )
    // --profile 是字符串旗标：缺值报「缺少取值」（数值旗标才报「缺少数值」）
    expect(() => parseSimulationValidationArgs(["check", "--profile"])).toThrow(/缺少取值/)
    expect(() => parseSimulationValidationArgs(["check", "--profile", "--runs"])).toThrow(
      /缺少取值/,
    )
    expect(() => parseSimulationValidationArgs(["golden", "--profile", "commit"])).toThrow(
      /仅在 check 模式/,
    )
  })

  it("check 模式拒绝非法整数 runs", () => {
    expect(() => parseSimulationValidationArgs(["check", "--runs", "2.5"])).toThrow(/安全整数/)
    expect(() => parseSimulationValidationArgs(["check", "--runs"])).toThrow(/缺少数值/)
  })
})

describe("runSimulationValidation（check 模式执行）", () => {
  it("check 模式返回结构化 Check Report（小 runs）", () => {
    const report = runSimulationValidation({ mode: "check", runs: 3, seed: "cli-check" })
    const checkReport = report as SimulationCheckReport
    expect(checkReport.kind).toBe("check")
    expect(checkReport.profile).toBe("commit")
    expect(checkReport.passed).toBe(true)
    expect(checkReport.checks.length).toBeGreaterThan(0)
    expect(checkReport.result.total).toBe(3)
  })

  it("profile=balance 走 balance 档位检查（超集）", () => {
    const report = runSimulationValidation({
      mode: "check",
      profile: "balance",
      runs: 3,
      seed: "cli-check-balance",
    }) as SimulationCheckReport
    expect(report.profile).toBe("balance")
    expect(report.passed).toBe(true)
    const ids = report.checks.map((check) => check.id)
    expect(ids).toContain("realmByElement.conservation")
    expect(ids).toContain("techniqueByMainRoot.consistency")
  })

  it("现有 golden/balance/anomalies 模式行为无回归", () => {
    const golden = runSimulationValidation({ mode: "golden", runs: 2, seed: "g", lifeSeed: 314159 })
    expect((golden as { kind: string }).kind).toBe("golden")
    const balance = runSimulationValidation({ mode: "balance", runs: 2, seed: "b" })
    expect((balance as { kind: string }).kind).toBe("balance")
    const anomalies = runSimulationValidation({ mode: "anomalies", runs: 2, seed: "a", limit: 1 })
    expect((anomalies as { kind: string }).kind).toBe("anomalies")
  })
})

describe("resolveSimulationExitCode（退出码判定）", () => {
  it("passed report ⇒ 0；failed report ⇒ 1（依赖注入构造，不动生产配置）", () => {
    const { result } = runFullLifeSimulation({ runs: 3, seed: "exit-fixture" })
    const goodReport: SimulationCheckReport = {
      kind: "check",
      target: "full-life",
      profile: "commit",
      runs: 3,
      seed: "exit-fixture",
      checks: checkFullLifeResult(result, 3, "commit"),
      result,
      get passed() {
        return passedFromChecks(this.checks)
      },
    }
    expect(goodReport.passed).toBe(true)
    expect(resolveSimulationExitCode(goodReport)).toBe(0)

    const failedReport: SimulationCheckReport = {
      ...goodReport,
      checks: [{ id: "total", status: "failed", expected: "0", actual: 1, message: "注入失败" }],
      passed: false,
    }
    expect(resolveSimulationExitCode(failedReport)).toBe(1)
  })

  it("非 check 模式结果 ⇒ 0；非法形状按非 check 处理", () => {
    expect(resolveSimulationExitCode({ kind: "balance" })).toBe(0)
    expect(resolveSimulationExitCode({ kind: "golden" })).toBe(0)
    expect(resolveSimulationExitCode({ kind: "anomalies" })).toBe(0)
    expect(resolveSimulationExitCode(null)).toBe(0)
    expect(resolveSimulationExitCode(undefined)).toBe(0)
    expect(resolveSimulationExitCode("not-a-report")).toBe(0)
  })
})

describe("parseSimulationValidationArgs（scan / trace 模式，切片 4）", () => {
  it("scan 解析 --criterion / --runs / --seed / --limit", () => {
    const options = parseSimulationValidationArgs([
      "scan",
      "--criterion",
      "character-genesis.invalid-bazi-structure",
      "--runs",
      "20",
      "--seed",
      "scan-cli",
      "--limit",
      "4",
    ])
    expect(options.mode).toBe("scan")
    expect(options.criterion).toBe("character-genesis.invalid-bazi-structure")
    expect(options.runs).toBe(20)
    expect(options.seed).toBe("scan-cli")
    expect(options.limit).toBe(4)
  })

  it("scan 缺 criterion、白名单外判据、其他模式使用 --criterion 均报错", () => {
    expect(() => parseSimulationValidationArgs(["scan", "--runs", "5"])).toThrow(/--criterion/)
    expect(() =>
      parseSimulationValidationArgs(["scan", "--criterion", "user.expression"]),
    ).toThrow(/--criterion 必须是注册判据/)
    expect(() =>
      parseSimulationValidationArgs(["check", "--criterion", "full-life.no-technique"]),
    ).toThrow(/--criterion 仅在 scan 模式/)
  })

  it("trace 解析 --scenario / --run-index / --seed", () => {
    const options = parseSimulationValidationArgs([
      "trace",
      "--scenario",
      "character-genesis",
      "--run-index",
      "3",
      "--seed",
      "trace-cli",
    ])
    expect(options.mode).toBe("trace")
    expect(options.scenario).toBe("character-genesis")
    expect(options.runIndex).toBe(3)
    expect(options.seed).toBe("trace-cli")
  })

  it("trace 缺 scenario / run-index、负 run-index、白名单外场景均报错", () => {
    expect(() => parseSimulationValidationArgs(["trace", "--run-index", "0"])).toThrow(/--scenario/)
    expect(() =>
      parseSimulationValidationArgs(["trace", "--scenario", "full-life"]),
    ).toThrow(/--run-index/)
    expect(() =>
      parseSimulationValidationArgs(["trace", "--scenario", "full-life", "--run-index", "-1"]),
    ).toThrow(/--run-index 必须为非负整数/)
    expect(() =>
      parseSimulationValidationArgs(["trace", "--scenario", "life", "--run-index", "0"]),
    ).toThrow(/--scenario 必须是/)
  })
})

describe("runSimulationValidation（scan / trace / 双 target check 执行，切片 4）", () => {
  it("scan 返回注册判据报告（生产链零命中）", () => {
    const report = runSimulationValidation({
      mode: "scan",
      criterion: "character-genesis.invalid-bazi-structure",
      runs: 20,
      seed: "scan-run-cli",
      limit: 4,
    }) as { kind: string; scannedRuns: number; matches: unknown[]; criterionId: string }
    expect(report.kind).toBe("scan")
    expect(report.criterionId).toBe("character-genesis.invalid-bazi-structure")
    expect(report.scannedRuns).toBe(20)
    expect(report.matches).toEqual([])
  })

  it("trace 返回单局样本（derivedSeed 与 runIndex 回显）", () => {
    const report = runSimulationValidation({
      mode: "trace",
      scenario: "character-genesis",
      runIndex: 3,
      seed: "trace-run-cli",
    }) as {
      kind: string
      scenarioId: string
      masterSeed: string
      runIndex: number
      derivedSeed: number
      sample: { mainRootElement: string }
    }
    expect(report.kind).toBe("trace")
    expect(report.scenarioId).toBe("character-genesis")
    expect(report.masterSeed).toBe("trace-run-cli")
    expect(report.runIndex).toBe(3)
    expect(Number.isSafeInteger(report.derivedSeed)).toBe(true)
    expect(typeof report.sample.mainRootElement).toBe("string")
  })

  it("check 模式 --target character-genesis 返回对应报告且通过", () => {
    const report = runSimulationValidation({
      mode: "check",
      target: "character-genesis",
      profile: "commit",
      runs: 30,
      seed: "cli-genesis-check",
    }) as SimulationCheckReport
    expect(report.target).toBe("character-genesis")
    expect(report.passed).toBe(true)
  })

  it("check 默认 target 仍为 full-life（切片 3 行为兼容）", () => {
    const report = runSimulationValidation({ mode: "check", runs: 3, seed: "cli-default-target" }) as SimulationCheckReport
    expect(report.target).toBe("full-life")
  })
})

describe("CLI 参数矩阵收口（切片 5）", () => {
  const MODES = ["golden", "balance", "anomalies", "check", "scan", "trace"] as const
  const MODE_SPECIFIC_FLAGS: ReadonlyArray<{
    readonly flag: readonly string[]
    readonly host: (typeof MODES)[number]
  }> = [
    { flag: ["--life-seed", "1"], host: "golden" },
    { flag: ["--target", "full-life"], host: "check" },
    { flag: ["--profile", "commit"], host: "check" },
    { flag: ["--criterion", "full-life.no-technique"], host: "scan" },
    { flag: ["--scenario", "full-life"], host: "trace" },
    { flag: ["--run-index", "0"], host: "trace" },
  ]

  it("模式专属参数在全部非宿主模式下明确报错", () => {
    for (const { flag, host } of MODE_SPECIFIC_FLAGS) {
      for (const mode of MODES) {
        if (mode === host) {
          continue
        }
        expect(() => parseSimulationValidationArgs([mode, ...flag])).toThrow(
          new RegExp(`${flag[0]} 仅在 ${host} 模式`),
        )
      }
    }
  })

  it("check 模式 --target 白名单外取值明确报错", () => {
    expect(() => parseSimulationValidationArgs(["check", "--target", "life"])).toThrow(
      /--target 必须是 full-life 或 character-genesis/,
    )
  })

  it("各模式 runs=0 / 负数在执行层以 RangeError 明确报错", () => {
    expect(() => runSimulationValidation({ mode: "golden", runs: 0 })).toThrow(/正安全整数/)
    expect(() => runSimulationValidation({ mode: "balance", runs: -5 })).toThrow(/正安全整数/)
    expect(() => runSimulationValidation({ mode: "check", runs: 0, seed: "s" })).toThrow(/正安全整数/)
    expect(() => runSimulationValidation({ mode: "scan", criterion: "full-life.no-technique", runs: 0 })).toThrow(/正安全整数/)
    expect(() => runSimulationValidation({ mode: "anomalies", runs: 0 })).toThrow(/正安全整数/)
  })

  it("limit 负数在执行层以 RangeError 明确报错", () => {
    expect(() =>
      runSimulationValidation({ mode: "anomalies", runs: 1, limit: -1 }),
    ).toThrow(/非负安全整数/)
    expect(() =>
      runSimulationValidation({ mode: "scan", criterion: "full-life.no-technique", runs: 1, limit: -1 }),
    ).toThrow(/非负安全整数/)
  })

  it("trace runIndex 超出 32 位合法域在执行层明确报错", () => {
    expect(() =>
      runSimulationValidation({ mode: "trace", scenario: "full-life", runIndex: 0x1_0000_0000, seed: "s" }),
    ).toThrow(/runIndex 必须为非负安全整数/)
  })
})

describe("validate-simulation.ts 进程级退出码（切片 5）", () => {
  const repoRoot = fileURLToPath(new URL("../../..", import.meta.url))

  function runCli(args: readonly string[]) {
    // 直接启动当前 Node，避免 Windows 无法将 npx.cmd 当作可执行文件的问题。
    return spawnSync(process.execPath, ["--import", "tsx", "src/validate-simulation.ts", ...args], {
      cwd: repoRoot,
      encoding: "utf8",
    })
  }

  it("参数错误 ⇒ stderr 报错 + 退出码 2", () => {
    const result = runCli(["check", "--runs", "0"])
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/正安全整数/)
  })

  it("check 通过 ⇒ stdout JSON + 退出码 0", () => {
    const result = runCli(["check", "--target", "full-life", "--profile", "commit", "--runs", "20", "--seed", "cli-spawn-check"])
    expect(result.status).toBe(0)
    expect((JSON.parse(result.stdout) as unknown as { kind: string }).kind).toBe("check")
  })

  it("scan 正常输出 ⇒ 退出码 0", () => {
    const result = runCli(["scan", "--criterion", "full-life.no-technique", "--runs", "30", "--seed", "cli-spawn-scan", "--limit", "1"])
    expect(result.status).toBe(0)
    expect((JSON.parse(result.stdout) as unknown as { kind: string }).kind).toBe("scan")
  })

  it("trace 正常输出 ⇒ 退出码 0", () => {
    const result = runCli(["trace", "--scenario", "character-genesis", "--run-index", "0", "--seed", "cli-spawn-trace"])
    expect(result.status).toBe(0)
    expect((JSON.parse(result.stdout) as unknown as { kind: string }).kind).toBe("trace")
  })
})
