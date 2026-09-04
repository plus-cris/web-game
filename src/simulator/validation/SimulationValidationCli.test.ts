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
    expect(() => parseSimulationValidationArgs(["check", "--profile"])).toThrow(/缺少数值/)
    expect(() => parseSimulationValidationArgs(["check", "--profile", "--runs"])).toThrow(
      /缺少数值/,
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
