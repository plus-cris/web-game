import { ATTRIBUTE_KEYS, ELEMENTS } from "../data/reincarnation.ts"
import type { CharacterAttributes, Element } from "../engine/CharacterProfile.ts"
import type { DeathCause } from "../engine/GameState.ts"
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
import { fullLifeAggregator } from "./scenarios/full-life/FullLifeAggregator.ts"
import { fullLifeScenario } from "./scenarios/full-life/FullLifeScenario.ts"
import { FULL_LIFE_DEATH_CAUSES } from "./scenarios/full-life/FullLifeTypes.ts"
import type { FullLifeSimulationResult } from "./scenarios/full-life/FullLifeTypes.ts"

/** 各场景 CLI 默认值：full-life 单局跑满一生，默认批量小于 genesis */
const SCENARIO_DEFAULTS = {
  "character-genesis": { runs: 10_000, seed: "character-genesis-v1" },
  "full-life": { runs: 1_000, seed: "full-life-v1" },
} as const

export type SimulationScenarioId = keyof typeof SCENARIO_DEFAULTS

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
  scenario: SimulationScenarioId
  runs: number
  seed: string
  json: boolean
}

export interface CharacterGenesisRunOptions {
  runs: number
  seed: string
}

export interface FullLifeRunOptions {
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
  let json = false

  const first = args[0]
  if (first !== undefined && !first.startsWith("--")) {
    scenario = first
    index++
  }
  // 收窄依据：scenario 已限定为用户输入的首参；查表前先断言为已知场景 id，
  // undefined 检查兜住白名单之外的一切输入
  const defaults = SCENARIO_DEFAULTS[scenario as SimulationScenarioId]
  if (defaults === undefined) {
    throw new Error(`未知 Simulation Scenario：${scenario}`)
  }
  let runs: number = defaults.runs
  let seed: string = defaults.seed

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

  // 收窄依据：此处 scenario 必然通过了上方白名单检查（否则已 throw）
  return { scenario: scenario as SimulationScenarioId, runs, seed, json }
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

export function runFullLifeSimulation(
  options: FullLifeRunOptions,
): SimulationReport<FullLifeSimulationResult> {
  return runSimulation({
    scenario: fullLifeScenario,
    config: {},
    runs: options.runs,
    seed: options.seed,
    aggregator: fullLifeAggregator,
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

const FULL_LIFE_DEATH_CAUSE_LABELS = {
  old_age: "Old Age",
} as const satisfies Record<DeathCause, string>

function formatSummaryLine(label: string, key: string, summary: {
  average: number
  min: number
  max: number
}): string {
  return `${label}  avg ${summary.average.toFixed(2)}  min ${summary.min}  max ${summary.max} (${key})`
}

/** 动态键 CountRate 表：按 count 降序、同数按字典序，输出稳定可 diff */
function sortedCountRateEntries(record: Record<string, CountRate>): [string, CountRate][] {
  return Object.entries(record).sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
}

export function formatFullLifeReport(
  report: SimulationReport<FullLifeSimulationResult>,
  timing?: SimulationTiming,
): string {
  const result = report.result
  const lines = [
    `Simulation: ${report.scenarioId}`,
    `Runs: ${report.runs}`,
    `Seed: ${report.seed}`,
    "",
    "Death",
    `  age  avg ${result.deathAge.average.toFixed(2)}  min ${result.deathAge.min}  max ${result.deathAge.max}`,
  ]

  for (const cause of FULL_LIFE_DEATH_CAUSES) {
    lines.push(`  ${FULL_LIFE_DEATH_CAUSE_LABELS[cause]}  ${formatCountRate(result.deathCause[cause])}`)
  }

  lines.push("", "Final Realm")
  for (const [realm, entry] of sortedCountRateEntries(result.finalRealm)) {
    lines.push(`  ${realm}  ${formatCountRate(entry)}`)
  }

  lines.push("", "Breakthroughs & Cultivation")
  lines.push(`  ${formatSummaryLine("stage", "per run", result.stageBreakthroughs)}`)
  lines.push(`  ${formatSummaryLine("phase", "per run", result.phaseBreakthroughs)}`)
  lines.push(`  ${formatSummaryLine("exp", "final", result.finalExp)}`)

  lines.push("", "Events (total across runs)")
  const eventEntries = Object.entries(result.eventTotals).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )
  for (const [eventId, count] of eventEntries) {
    lines.push(`  ${eventId}  ${count}`)
  }

  lines.push("", "Outcomes (total across runs)")
  const outcomeEntries = Object.entries(result.outcomeTotals).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )
  for (const [outcomeKey, count] of outcomeEntries) {
    lines.push(`  ${outcomeKey}  ${count}`)
  }

  lines.push("", "Realm by Element")
  for (const element of ELEMENTS) {
    lines.push(ELEMENT_LABELS[element])
    for (const [realm, entry] of sortedCountRateEntries(result.realmByElement[element])) {
      lines.push(`  ${realm}  ${formatCountRate(entry)}`)
    }
  }

  // v0.6：按原始智力分组的顿悟观察。avg/run 是「每局平均次数」，
  // 不是「每次机会触发率」——分母是局数不是机会数
  lines.push("", "Intelligence -> Insight")
  lines.push(`  ${formatSummaryLine("intelligence", "innate", result.intelligence)}`)
  const insightEntries = Object.entries(result.insightByIntelligence).sort(
    (a, b) => Number(a[0]) - Number(b[0]),
  )
  for (const [key, entry] of insightEntries) {
    lines.push(
      `  ${key}  runs ${entry.runs}  insights ${entry.occurrences}  avg/run ${entry.averagePerRun.toFixed(2)}`,
    )
  }

  if (timing !== undefined) {
    lines.push("", `Duration: ${timing.durationMs.toFixed(2)} ms`)
    lines.push(`Runs/sec: ${Math.round(timing.runsPerSecond)}`)
  }
  return lines.join("\n")
}

/** 类型守卫：按 result 的形状区分两类报告（scenarioId 是宽 string，收窄不了） */
function isFullLifeReport(
  report:
    | SimulationReport<CharacterGenesisSimulationResult>
    | SimulationReport<FullLifeSimulationResult>,
): report is SimulationReport<FullLifeSimulationResult> {
  return "deathAge" in report.result
}

export function formatSimulationCliOutput(
  options: SimulationCliOptions,
  report:
    | SimulationReport<CharacterGenesisSimulationResult>
    | SimulationReport<FullLifeSimulationResult>,
  timing?: SimulationTiming,
): string {
  if (options.json) {
    return JSON.stringify(report, null, 2)
  }
  if (isFullLifeReport(report)) {
    return formatFullLifeReport(report, timing)
  }
  return formatCharacterGenesisReport(report, timing)
}
