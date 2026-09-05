import {
  collectBalanceValidation,
  collectGoldenValidation,
  collectNoTechniqueAnomalies,
} from "./SimulationValidation.ts"
import { runSimulationCheck } from "./SimulationChecks.ts"
import {
  runSimulationScan,
  runSimulationTrace,
  SCAN_CRITERIA,
  type ScanCriterionId,
} from "./SimulationScan.ts"
import {
  isSimulationCheckProfile,
  isSimulationCheckReport,
  isSimulationCheckTarget,
  type SimulationCheckProfile,
  type SimulationCheckTarget,
} from "./SimulationCheckTypes.ts"

/** 解析期判据收窄（CLI 参数 → 注册表白名单） */
function isScanCriterionId(value: string): value is ScanCriterionId {
  return Object.prototype.hasOwnProperty.call(SCAN_CRITERIA, value)
}

/** 解析期场景收窄（trace 白名单） */
function isTraceScenarioId(value: string): value is "full-life" | "character-genesis" {
  return value === "full-life" || value === "character-genesis"
}

export type SimulationValidationMode =
  | "golden"
  | "balance"
  | "anomalies"
  | "check"
  | "scan"
  | "trace"

export interface SimulationValidationCliOptions {
  readonly mode: SimulationValidationMode
  readonly runs?: number
  readonly seed?: string
  readonly lifeSeed?: number
  readonly limit?: number
  /** 仅 check 模式：默认 commit */
  readonly profile?: SimulationCheckProfile
  /** 仅 check 模式：默认 full-life（切片 3 行为兼容） */
  readonly target?: SimulationCheckTarget
  /** 仅 scan 模式：白名单判据 ID */
  readonly criterion?: ScanCriterionId
  /** 仅 trace 模式：复现场景 ID */
  readonly scenario?: "full-life" | "character-genesis"
  /** 仅 trace 模式：单局序号 */
  readonly runIndex?: number
}

/** check 模式未显式传 profile 时的默认档位 */
export const DEFAULT_CHECK_PROFILE: SimulationCheckProfile = "commit"

/** check 模式未显式传 target 时的默认目标（切片 3 行为兼容） */
export const DEFAULT_CHECK_TARGET: SimulationCheckTarget = "full-life"

function parseSafeInteger(value: string | undefined, flag: string): number {
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${flag} 缺少数值`)
  }
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${flag} 必须为安全整数，收到 ${value}`)
  }
  return parsed
}

function parseRequiredString(value: string | undefined, flag: string): string {
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${flag} 缺少取值`)
  }
  return value
}

export function parseSimulationValidationArgs(
  args: readonly string[],
): SimulationValidationCliOptions {
  const mode = args[0]
  if (
    mode !== "golden" &&
    mode !== "balance" &&
    mode !== "anomalies" &&
    mode !== "check" &&
    mode !== "scan" &&
    mode !== "trace"
  ) {
    throw new Error(
      `首个参数必须是 golden、balance、anomalies、check、scan 或 trace，收到 ${mode ?? "空"}`,
    )
  }

  let runs: number | undefined
  let seed: string | undefined
  let lifeSeed: number | undefined
  let limit: number | undefined
  let profile: SimulationCheckProfile | undefined
  let target: SimulationCheckTarget | undefined
  let criterion: ScanCriterionId | undefined
  let scenario: "full-life" | "character-genesis" | undefined
  let runIndex: number | undefined

  for (let index = 1; index < args.length; index++) {
    const argument = args[index]
    switch (argument) {
      case "--runs":
        runs = parseSafeInteger(args[index + 1], "--runs")
        index++
        break
      case "--seed": {
        seed = parseRequiredString(args[index + 1], "--seed")
        index++
        break
      }
      case "--life-seed":
        if (mode !== "golden") {
          throw new Error(`--life-seed 仅在 golden 模式下可用，当前模式 ${mode}`)
        }
        lifeSeed = parseSafeInteger(args[index + 1], "--life-seed")
        index++
        break
      case "--limit":
        limit = parseSafeInteger(args[index + 1], "--limit")
        index++
        break
      case "--profile": {
        if (mode !== "check") {
          throw new Error(`--profile 仅在 check 模式下可用，当前模式 ${mode}`)
        }
        const value = parseRequiredString(args[index + 1], "--profile")
        if (!isSimulationCheckProfile(value)) {
          throw new Error(`--profile 必须是 commit 或 balance，收到 ${value}`)
        }
        profile = value
        index++
        break
      }
      case "--target": {
        if (mode !== "check") {
          throw new Error(`--target 仅在 check 模式下可用，当前模式 ${mode}`)
        }
        const value = parseRequiredString(args[index + 1], "--target")
        if (!isSimulationCheckTarget(value)) {
          throw new Error(`--target 必须是 full-life 或 character-genesis，收到 ${value}`)
        }
        target = value
        index++
        break
      }
      case "--criterion": {
        if (mode !== "scan") {
          throw new Error(`--criterion 仅在 scan 模式下可用，当前模式 ${mode}`)
        }
        const value = parseRequiredString(args[index + 1], "--criterion")
        if (!isScanCriterionId(value)) {
          throw new Error(
            `--criterion 必须是注册判据：${Object.keys(SCAN_CRITERIA).join(" / ")}，收到 ${value}`,
          )
        }
        criterion = value
        index++
        break
      }
      case "--scenario": {
        if (mode !== "trace") {
          throw new Error(`--scenario 仅在 trace 模式下可用，当前模式 ${mode}`)
        }
        const value = parseRequiredString(args[index + 1], "--scenario")
        if (!isTraceScenarioId(value)) {
          throw new Error(`--scenario 必须是 full-life 或 character-genesis，收到 ${value}`)
        }
        scenario = value
        index++
        break
      }
      case "--run-index": {
        if (mode !== "trace") {
          throw new Error(`--run-index 仅在 trace 模式下可用，当前模式 ${mode}`)
        }
        runIndex = parseSafeInteger(args[index + 1], "--run-index")
        index++
        break
      }
      default:
        throw new Error(`未知参数：${argument ?? ""}`)
    }
  }

  if (mode === "scan" && criterion === undefined) {
    throw new Error(`scan 模式必须提供 --criterion（注册判据：${Object.keys(SCAN_CRITERIA).join(" / ")}）`)
  }
  if (mode === "trace") {
    if (scenario === undefined) {
      throw new Error("trace 模式必须提供 --scenario（full-life 或 character-genesis）")
    }
    if (runIndex === undefined) {
      throw new Error("trace 模式必须提供 --run-index（非负整数）")
    }
    if (runIndex < 0) {
      throw new Error(`--run-index 必须为非负整数，收到 ${runIndex}`)
    }
  }

  // 收窄依据：scan 的 criterion 与 trace 的 scenario / runIndex 已在解析层校验
  return { mode, runs, seed, lifeSeed, limit, profile, target, criterion, scenario, runIndex }
}

export function runSimulationValidation(options: SimulationValidationCliOptions): unknown {
  switch (options.mode) {
    case "golden":
      return collectGoldenValidation({
        runs: options.runs,
        seed: options.seed,
        lifeSeed: options.lifeSeed,
      })
    case "balance":
      return collectBalanceValidation({ runs: options.runs, seed: options.seed })
    case "anomalies":
      return collectNoTechniqueAnomalies({
        runs: options.runs,
        seed: options.seed,
        limit: options.limit,
      })
    case "check":
      return runSimulationCheck({
        target: options.target ?? DEFAULT_CHECK_TARGET,
        profile: options.profile ?? DEFAULT_CHECK_PROFILE,
        runs: options.runs,
        seed: options.seed,
      })
    case "scan":
      return runSimulationScan({
        criterionId: options.criterion as keyof typeof SCAN_CRITERIA,
        runs: options.runs ?? 10_000,
        seed: options.seed ?? "technique-v015",
        limit: options.limit ?? 8,
      })
    case "trace":
      return runSimulationTrace({
        scenarioId: options.scenario as "full-life" | "character-genesis",
        masterSeed: options.seed ?? "technique-v015",
        runIndex: options.runIndex ?? 0,
      })
  }
}

/**
 * 从执行结果派生退出码（可独立测试）：
 * - check 模式：检查通过 0、检查失败 1（业务验证失败）；
 * - 其他模式：正常输出即 0。
 * 参数 / 程序错误不在此列——它们走异常路径（validate-simulation.ts 统一处理）。
 */
export function resolveSimulationExitCode(result: unknown): number {
  if (isSimulationCheckReport(result)) {
    return result.passed ? 0 : 1
  }
  return 0
}
