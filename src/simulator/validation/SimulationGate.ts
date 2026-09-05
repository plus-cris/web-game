import { runSimulationCheck } from "./SimulationChecks.ts"
import {
  CHECK_PROFILE_DEFAULTS,
  type SimulationCheckProfile,
  type SimulationCheckOptions,
  type SimulationCheckReport,
  type SimulationCheckTarget,
} from "./SimulationCheckTypes.ts"

/**
 * verify:simulation 门禁（切片 5）：对双目标跑 commit 档 Check 的轻薄入口。
 *
 * 约束：
 * - runs / seed 只来自 CHECK_PROFILE_DEFAULTS（唯一来源，禁止在本模块复制数值）；
 * - 不实现第三套检查规则——完全委托 runSimulationCheck；
 * - 输出精简摘要（不打印完整万行聚合结果），结构稳定、可 JSON 序列化；
 * - 两个目标全部通过才算通过；
 * - 检查失败退出码 1；参数 / 程序错误由 CLI 层 catch 统一置 2；
 * - 使用 process.exitCode（经 CLI 依赖注入），禁止 process.exit() 截断输出。
 */

/** verify 门禁固定 commit 档（balance 属显式平衡验收，不进日常门禁） */
export const VERIFY_SIMULATION_PROFILE: SimulationCheckProfile = "commit"

/** verify 门禁目标全集与执行顺序（固定，不开放 CLI 定制） */
export const VERIFY_SIMULATION_TARGETS: readonly SimulationCheckTarget[] = [
  "full-life",
  "character-genesis",
]

/** 单目标精简摘要：只保留判定与定位所需字段 */
export interface SimulationGateTargetOutcome {
  readonly target: SimulationCheckTarget
  readonly profile: SimulationCheckProfile
  readonly runs: number
  readonly seed: string
  readonly passed: boolean
  readonly failedCheckIds: readonly string[]
}

/** verify:simulation 总摘要：passed 由全部目标派生 */
export interface SimulationGateSummary {
  readonly kind: "verify-simulation"
  readonly passed: boolean
  readonly targets: readonly SimulationGateTargetOutcome[]
}

/** 检查执行器（依赖注入点：测试注入失败 / 异常路径，不动生产配置） */
export type SimulationGateRunner = (options: SimulationCheckOptions) => SimulationCheckReport

function summarizeTarget(report: SimulationCheckReport): SimulationGateTargetOutcome {
  return {
    target: report.target,
    profile: report.profile,
    runs: report.runs,
    seed: report.seed,
    passed: report.passed,
    failedCheckIds: report.checks
      .filter((check) => check.status === "failed")
      .map((check) => check.id),
  }
}

/**
 * 跑双目标 commit Check 并汇总：默认委托生产 runSimulationCheck；
 * runs / seed 显式取自 CHECK_PROFILE_DEFAULTS，摘要数值取自报告回显。
 */
export function runSimulationGate(
  runner: SimulationGateRunner = runSimulationCheck,
): SimulationGateSummary {
  const targets = VERIFY_SIMULATION_TARGETS.map((target) => {
    const defaults = CHECK_PROFILE_DEFAULTS[target][VERIFY_SIMULATION_PROFILE]
    const report = runner({
      target,
      profile: VERIFY_SIMULATION_PROFILE,
      runs: defaults.runs,
      seed: defaults.seed,
    })
    return summarizeTarget(report)
  })
  return {
    kind: "verify-simulation",
    passed: targets.every((outcome) => outcome.passed),
    targets,
  }
}

/** 摘要 → 退出码：全部通过 0；任一目标失败 1（参数 / 程序错误由 CLI 层置 2） */
export function resolveVerifySimulationExitCode(summary: SimulationGateSummary): number {
  return summary.passed ? 0 : 1
}

/** CLI 依赖注入接口：测试注入内存流与退出码收集器，不触碰 process */
export interface VerifySimulationCliIo {
  readonly runGate: () => SimulationGateSummary
  readonly writeOut: (text: string) => void
  readonly writeErr: (text: string) => void
  readonly setExitCode: (code: number) => void
}

/**
 * CLI 主流程（可测试）：执行 → stdout 完整 JSON → 派生退出码；
 * 程序错误信息进 stderr 且退出码 2。stdout 先完整落盘再标记退出码。
 */
export function runVerifySimulationCli(io: VerifySimulationCliIo): void {
  try {
    const summary = io.runGate()
    io.writeOut(`${JSON.stringify(summary, null, 2)}\n`)
    io.setExitCode(resolveVerifySimulationExitCode(summary))
  } catch (error) {
    io.writeErr(`${error instanceof Error ? error.message : String(error)}\n`)
    io.setExitCode(2)
  }
}
