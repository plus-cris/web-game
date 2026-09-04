import {
  collectBalanceValidation,
  collectGoldenValidation,
  collectNoTechniqueAnomalies,
} from "./SimulationValidation.ts"
import { runSimulationCheck } from "./SimulationChecks.ts"
import {
  isSimulationCheckProfile,
  isSimulationCheckReport,
  type SimulationCheckProfile,
} from "./SimulationCheckTypes.ts"

export type SimulationValidationMode = "golden" | "balance" | "anomalies" | "check"

export interface SimulationValidationCliOptions {
  readonly mode: SimulationValidationMode
  readonly runs?: number
  readonly seed?: string
  readonly lifeSeed?: number
  readonly limit?: number
  /** 仅 check 模式：默认 commit */
  readonly profile?: SimulationCheckProfile
}

/** check 模式未显式传 profile 时的默认档位 */
export const DEFAULT_CHECK_PROFILE: SimulationCheckProfile = "commit"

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

export function parseSimulationValidationArgs(
  args: readonly string[],
): SimulationValidationCliOptions {
  const mode = args[0]
  if (mode !== "golden" && mode !== "balance" && mode !== "anomalies" && mode !== "check") {
    throw new Error(`首个参数必须是 golden、balance、anomalies 或 check，收到 ${mode ?? "空"}`)
  }

  let runs: number | undefined
  let seed: string | undefined
  let lifeSeed: number | undefined
  let limit: number | undefined
  let profile: SimulationCheckProfile | undefined

  for (let index = 1; index < args.length; index++) {
    const argument = args[index]
    switch (argument) {
      case "--runs":
        runs = parseSafeInteger(args[index + 1], "--runs")
        index++
        break
      case "--seed": {
        const value = args[index + 1]
        if (value === undefined || value.startsWith("--")) {
          throw new Error("--seed 缺少数值")
        }
        seed = value
        index++
        break
      }
      case "--life-seed":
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
        const value = args[index + 1]
        if (value === undefined || value.startsWith("--")) {
          throw new Error("--profile 缺少数值")
        }
        if (!isSimulationCheckProfile(value)) {
          throw new Error(`--profile 必须是 commit 或 balance，收到 ${value}`)
        }
        profile = value
        index++
        break
      }
      default:
        throw new Error(`未知参数：${argument ?? ""}`)
    }
  }

  return { mode, runs, seed, lifeSeed, limit, profile }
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
        profile: options.profile ?? DEFAULT_CHECK_PROFILE,
        runs: options.runs,
        seed: options.seed,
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
