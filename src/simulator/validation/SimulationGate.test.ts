import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { fileURLToPath } from "node:url"
import { readFileSync } from "node:fs"
import { beforeAll, describe, expect, it } from "vitest"
import {
  resolveVerifySimulationExitCode,
  runSimulationGate,
  runVerifySimulationCli,
  VERIFY_SIMULATION_PROFILE,
  VERIFY_SIMULATION_TARGETS,
  type SimulationGateSummary,
} from "./SimulationGate.ts"
import { runSimulationCheck } from "./SimulationChecks.ts"
import {
  CHECK_PROFILE_DEFAULTS,
  type SimulationCheckOptions,
  type SimulationCheckReport,
  type SimulationCheckTarget,
} from "./SimulationCheckTypes.ts"

/**
 * verify:simulation 门禁测试：
 * - 双目标实跑通过、任一失败整体失败、程序错误退出码 2；
 * - runs / seed 必须来自 CHECK_PROFILE_DEFAULTS（禁止复制默认值）；
 * - 摘要稳定可 JSON 序列化；npm scripts 管线锁定（diff 检查最后）。
 * 失败与异常路径全部经依赖注入构造，不破坏生产配置。
 */

/** 用真实检查器构造小规模报告；可选把首个检查篡改为 failed（模拟检查失败） */
function makeReport(target: SimulationCheckTarget, failFirstCheck: boolean): SimulationCheckReport {
  const report = runSimulationCheck({ target, profile: "commit", runs: 5, seed: "gate-fixture" })
  if (!failFirstCheck) {
    return report
  }
  const first = report.checks[0]
  if (first === undefined) {
    throw new Error("测试夹具不成立：检查报告为空")
  }
  return {
    ...report,
    checks: report.checks.map((check) => (check.id === first.id ? { ...check, status: "failed" as const } : check)),
    passed: false,
  }
}

// 同步模拟在独立进程运行，Vitest 工作线程可随时回传状态。
async function runProductionGate(): Promise<SimulationGateSummary> {
  const entry = fileURLToPath(new URL("../../verify-simulation.ts", import.meta.url))
  const { stdout } = await promisify(execFile)(process.execPath, ["--import", "tsx", entry], { timeout: 120000 })
  return JSON.parse(stdout) as SimulationGateSummary
}

describe("runSimulationGate（verify:simulation 门禁）", () => {
  it("双目标全部通过（生产 runner 实跑 commit 档默认局数）", async () => {
    const summary = await runProductionGate()
    expect(summary.kind).toBe("verify-simulation")
    expect(summary.passed).toBe(true)
    expect(summary.targets.map((target) => target.target)).toEqual(["full-life", "character-genesis"])
    for (const outcome of summary.targets) {
      expect(outcome.profile).toBe("commit")
      expect(outcome.passed).toBe(true)
      expect(outcome.failedCheckIds).toEqual([])
    }
  })

  it("runs 与 seed 来自 CHECK_PROFILE_DEFAULTS（集中默认值，不复制数值）", () => {
    expect(VERIFY_SIMULATION_PROFILE).toBe("commit")
    expect(VERIFY_SIMULATION_TARGETS).toEqual(["full-life", "character-genesis"])

    const seen: SimulationCheckOptions[] = []
    runSimulationGate((options) => {
      seen.push(options)
      return makeReport(options.target, false)
    })
    expect(seen).toEqual([
      {
        target: "full-life",
        profile: "commit",
        runs: CHECK_PROFILE_DEFAULTS["full-life"].commit.runs,
        seed: CHECK_PROFILE_DEFAULTS["full-life"].commit.seed,
      },
      {
        target: "character-genesis",
        profile: "commit",
        runs: CHECK_PROFILE_DEFAULTS["character-genesis"].commit.runs,
        seed: CHECK_PROFILE_DEFAULTS["character-genesis"].commit.seed,
      },
    ])
  })

  it("任一目标失败 ⇒ 整体 failed、failedCheckIds 精确回显、退出码 1", () => {
    const summary = runSimulationGate((options) => makeReport(options.target, options.target === "full-life"))
    expect(summary.passed).toBe(false)
    expect(summary.targets[0]?.passed).toBe(false)
    expect(summary.targets[0]?.failedCheckIds).toEqual([
      runSimulationCheck({ target: "full-life", profile: "commit", runs: 5, seed: "gate-fixture" }).checks[0]?.id,
    ])
    expect(summary.targets[1]?.passed).toBe(true)
    expect(resolveVerifySimulationExitCode(summary)).toBe(1)
  })

  describe("两批完整月度人生的确定性", () => {
    let first: SimulationGateSummary
    // 每局现在包含数十场逐行动战斗；两批仍各自运行 200 人生 / 2000 生成。
    // 使用统一的长模拟时限，不减少样本或省略第二批确定性比较。
    beforeAll(async () => { first = await runProductionGate() })

    it("第二批与第一批摘要逐字节一致且可 JSON round-trip", async () => {
      const second = await runProductionGate()
      expect(JSON.stringify(first)).toBe(JSON.stringify(second))
      const roundTripped = JSON.parse(JSON.stringify(first)) as SimulationGateSummary
      expect(roundTripped).toEqual(first)
    })
  })
})

describe("runVerifySimulationCli（CLI 行为，依赖注入）", () => {
  function makeIo(runGate: () => SimulationGateSummary) {
    const stdout: string[] = []
    const stderr: string[] = []
    const exitCodes: number[] = []
    runVerifySimulationCli({
      runGate,
      writeOut: (text) => {
        stdout.push(text)
      },
      writeErr: (text) => {
        stderr.push(text)
      },
      setExitCode: (code) => {
        exitCodes.push(code)
      },
    })
    return { stdout, stderr, exitCodes }
  }

  it("双目标通过 ⇒ stdout 精简 JSON 摘要 + 退出码 0", () => {
    const summary = runSimulationGate((options) => makeReport(options.target, false))
    const { stdout, stderr, exitCodes } = makeIo(() => summary)
    expect(exitCodes).toEqual([0])
    expect(stderr).toEqual([])
    const parsed = JSON.parse(stdout.join("")) as SimulationGateSummary
    expect(parsed.kind).toBe("verify-simulation")
    expect(parsed.passed).toBe(true)
    expect(parsed.targets).toHaveLength(2)
    // 精简摘要：不携带完整聚合 result，只保留判定与定位字段
    for (const target of parsed.targets) {
      expect(Object.keys(target).sort()).toEqual(["failedCheckIds", "passed", "profile", "runs", "seed", "target"])
    }
  })

  it("任一目标失败 ⇒ stdout 完整摘要先落盘 + 退出码 1", () => {
    const summary = runSimulationGate((options) => makeReport(options.target, options.target === "character-genesis"))
    const { stdout, exitCodes } = makeIo(() => summary)
    expect(exitCodes).toEqual([1])
    const parsed = JSON.parse(stdout.join("")) as SimulationGateSummary
    expect(parsed.passed).toBe(false)
    expect(parsed.targets[1]?.failedCheckIds.length).toBe(1)
  })

  it("程序错误 ⇒ stderr 报错 + 退出码 2，stdout 不输出", () => {
    const { stdout, stderr, exitCodes } = makeIo(() => {
      throw new Error("注入程序错误")
    })
    expect(exitCodes).toEqual([2])
    expect(stdout).toEqual([])
    expect(stderr.join("")).toContain("注入程序错误")
  })
})

describe("npm scripts（管线与入口锁定）", () => {
  function readScripts(): Record<string, string> {
    const raw = readFileSync(new URL("../../../package.json", import.meta.url), "utf8")
    const parsed = JSON.parse(raw) as { scripts: Record<string, string> }
    return parsed.scripts
  }

  it("scan / trace 别名经过统一 validate-simulation.ts 入口", () => {
    const scripts = readScripts()
    expect(scripts["simulate:scan"]).toBe("tsx src/validate-simulation.ts scan")
    expect(scripts["simulate:trace"]).toBe("tsx src/validate-simulation.ts trace")
    expect(scripts["simulate:check"]).toBe("tsx src/validate-simulation.ts check")
  })

  it("verify 管线包含双目标 commit Check，且 diff 检查最后执行", () => {
    const verify = readScripts()["verify"] ?? ""
    expect(verify).toContain("npm run typecheck")
    expect(verify).toContain("npm test")
    expect(verify).toContain("npm run verify:architecture")
    expect(verify).toContain("npm run verify:simulation")
    expect(verify).toContain("npm run verify:diff")
    expect(verify.endsWith("npm run verify:diff")).toBe(true)
    // balance 档不进日常门禁：verify 不包含 simulate:balance
    expect(verify).not.toContain("simulate:balance")
  })

  it("golden / balance / anomalies 兼容入口保留", () => {
    const scripts = readScripts()
    expect(scripts["simulate:golden"]).toBe("tsx src/validate-simulation.ts golden")
    expect(scripts["simulate:balance"]).toBe("tsx src/validate-simulation.ts balance")
    expect(scripts["simulate:anomalies"]).toBe("tsx src/validate-simulation.ts anomalies")
    expect(scripts["simulate"]).toBe("tsx src/simulate.ts")
  })
})
