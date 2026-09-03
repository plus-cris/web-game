import {
  collectBalanceValidation,
  collectGoldenValidation,
  collectNoTechniqueAnomalies,
} from "./SimulationValidation.ts"

export type SimulationValidationMode = "golden" | "balance" | "anomalies"

export interface SimulationValidationCliOptions {
  readonly mode: SimulationValidationMode
  readonly runs?: number
  readonly seed?: string
  readonly lifeSeed?: number
  readonly limit?: number
}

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
  if (mode !== "golden" && mode !== "balance" && mode !== "anomalies") {
    throw new Error(`首个参数必须是 golden、balance 或 anomalies，收到 ${mode ?? "空"}`)
  }

  let runs: number | undefined
  let seed: string | undefined
  let lifeSeed: number | undefined
  let limit: number | undefined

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
      default:
        throw new Error(`未知参数：${argument ?? ""}`)
    }
  }

  return { mode, runs, seed, lifeSeed, limit }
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
  }
}
