import { ATTRIBUTE_KEYS, ELEMENTS } from "../data/reincarnation.ts"
import type { CharacterAttributes, Element } from "../systems/reincarnation/model.ts"
import { runSimulation } from "./core/SimulationRunner.ts"
import type { SimulationReport } from "./core/SimulationTypes.ts"
import { characterGenesisAggregator } from "./scenarios/character-genesis/CharacterGenesisAggregator.ts"
import { characterGenesisScenario } from "./scenarios/character-genesis/CharacterGenesisScenario.ts"
import { CHARACTER_GENESIS_GRADES } from "./scenarios/character-genesis/CharacterGenesisTypes.ts"
import type {
  CharacterGenesisGrade,
  CharacterGenesisSimulationResult,
  CountRate,
} from "./scenarios/character-genesis/CharacterGenesisTypes.ts"

const DEFAULT_RUNS = 10_000
const DEFAULT_SEED = "character-genesis-v1"

const ELEMENT_LABELS = {
  WOOD: "Wood",
  FIRE: "Fire",
  EARTH: "Earth",
  METAL: "Metal",
  WATER: "Water",
} as const satisfies Record<Element, string>

const GRADE_LABELS = {
  NORMAL: "Normal",
  SR: "SR",
  SSR: "SSR",
} as const satisfies Record<CharacterGenesisGrade, string>

const ATTRIBUTE_LABELS = {
  constitution: "Constitution",
  intelligence: "Intelligence",
  willpower: "Willpower",
  charisma: "Charisma",
  luck: "Luck",
} as const satisfies Record<keyof CharacterAttributes, string>

export interface SimulationCliOptions {
  scenario: "character-genesis"
  runs: number
  seed: string
  json: boolean
}

export interface CharacterGenesisRunOptions {
  runs: number
  seed: string
}

export interface SimulationTiming {
  durationMs: number
  runsPerSecond: number
}

export function parseSimulationCliArgs(args: readonly string[]): SimulationCliOptions {
  let index = 0
  let scenario: string = "character-genesis"
  let runs = DEFAULT_RUNS
  let seed = DEFAULT_SEED
  let json = false

  const first = args[0]
  if (first !== undefined && !first.startsWith("--")) {
    scenario = first
    index++
  }
  if (scenario !== "character-genesis") {
    throw new Error(`未知 Simulation Scenario：${scenario}`)
  }

  while (index < args.length) {
    const argument = args[index]
    switch (argument) {
      case "--runs": {
        const value = args[index + 1]
        if (value === undefined || value.startsWith("--")) {
          throw new Error("--runs 缺少数值")
        }
        runs = Number(value)
        if (!Number.isSafeInteger(runs) || runs <= 0) {
          throw new Error(`runs 必须为正安全整数，收到 ${value}`)
        }
        index += 2
        break
      }
      case "--seed": {
        const value = args[index + 1]
        if (value === undefined || value.startsWith("--")) {
          throw new Error("--seed 缺少数值")
        }
        seed = value
        index += 2
        break
      }
      case "--json":
        json = true
        index++
        break
      default:
        throw new Error(`未知参数：${argument ?? ""}`)
    }
  }

  return { scenario: "character-genesis", runs, seed, json }
}

export function runCharacterGenesisSimulation(
  options: CharacterGenesisRunOptions,
): SimulationReport<CharacterGenesisSimulationResult> {
  return runSimulation({
    scenario: characterGenesisScenario,
    config: {},
    runs: options.runs,
    seed: options.seed,
    aggregator: characterGenesisAggregator,
  })
}

function formatCountRate(entry: CountRate): string {
  return `${(entry.rate * 100).toFixed(2)}% (${entry.count})`
}

export function formatCharacterGenesisReport(
  report: SimulationReport<CharacterGenesisSimulationResult>,
  timing?: SimulationTiming,
): string {
  const lines = [
    `Simulation: ${report.scenarioId}`,
    `Runs: ${report.runs}`,
    `Seed: ${report.seed}`,
    "",
    "Primary Element",
  ]

  for (const element of ELEMENTS) {
    lines.push(`${ELEMENT_LABELS[element]}  ${formatCountRate(report.result.primaryElementDistribution[element])}`)
  }

  lines.push("", "Spiritual Root")
  for (const grade of CHARACTER_GENESIS_GRADES) {
    lines.push(`${GRADE_LABELS[grade]}  ${formatCountRate(report.result.gradeDistribution[grade])}`)
  }

  lines.push("", "By Element")
  for (const element of ELEMENTS) {
    lines.push(ELEMENT_LABELS[element])
    for (const grade of CHARACTER_GENESIS_GRADES) {
      lines.push(`  ${GRADE_LABELS[grade]}  ${formatCountRate(report.result.gradeByElement[element][grade])}`)
    }
  }

  lines.push("", "Attributes")
  for (const key of ATTRIBUTE_KEYS) {
    const summary = report.result.attributes[key]
    lines.push(
      `${ATTRIBUTE_LABELS[key]}  avg ${summary.average.toFixed(2)}  min ${summary.min}  max ${summary.max}`,
    )
  }

  lines.push("", "Talents")
  lines.push(`same_element_sr  ${formatCountRate(report.result.talents.same_element_sr)}`)
  lines.push(`same_element_ssr  ${formatCountRate(report.result.talents.same_element_ssr)}`)

  if (timing !== undefined) {
    lines.push("", `Duration: ${timing.durationMs.toFixed(2)} ms`)
    lines.push(`Runs/sec: ${Math.round(timing.runsPerSecond)}`)
  }
  return lines.join("\n")
}

export function formatSimulationCliOutput(
  options: SimulationCliOptions,
  report: SimulationReport<CharacterGenesisSimulationResult>,
  timing?: SimulationTiming,
): string {
  return options.json
    ? JSON.stringify(report, null, 2)
    : formatCharacterGenesisReport(report, timing)
}
