import { ATTRIBUTE_KEYS, ELEMENTS } from "../data/module/rebirth/index.ts"
import type { Affinity, CharacterAttributes } from "../modules/character/index.ts"
import {
  QI_CONCENTRATION_IDS,
  WORLD_BACKGROUND_IDS,
} from "../modules/world/index.ts"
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
import {
  FULL_LIFE_DEATH_CAUSES,
  FULL_LIFE_RESOURCE_IDS,
  NO_TECHNIQUE_KEY,
} from "./scenarios/full-life/FullLifeTypes.ts"
import type { BreakthroughPolicy, FullLifeSimulationResult } from "./scenarios/full-life/FullLifeTypes.ts"

/** 各场景 CLI 默认值：full-life 单局跑满一生，默认批量小于 genesis */
const SCENARIO_DEFAULTS = {
  "character-genesis": { runs: 10_000, seed: "character-genesis-v1" },
  "full-life": { runs: 1_000, seed: "full-life-v1" },
} as const

export type SimulationScenarioId = keyof typeof SCENARIO_DEFAULTS

/** 等级缩写是既有体系（NORMAL/SR/SSR），仅做展示大小写转换 */
const GRADE_LABELS = {
  NORMAL: "Normal",
  SR: "SR",
  SSR: "SSR",
} as const satisfies Record<CharacterGenesisGrade, string>

/** 属性字段名保持英文 API，文本展示用中文标签 */
const ATTRIBUTE_LABELS = {
  constitution: "体质",
  intelligence: "智力",
  willpower: "意志",
  charisma: "魅力",
  luck: "幸运",
} as const satisfies Record<keyof CharacterAttributes, string>

/** 亲和度字段名保持英文 API（Affinity 键），文本展示用中文标签 */
const AFFINITY_LABELS = {
  wood: "木",
  fire: "火",
  earth: "土",
  metal: "金",
  water: "水",
} as const satisfies Record<keyof Affinity, string>

const AFFINITY_KEYS = ["wood", "fire", "earth", "metal", "water"] as const satisfies readonly
  (keyof Affinity)[]

export interface SimulationCliOptions {
  breakthroughPolicy?: BreakthroughPolicy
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
  breakthroughPolicy?: BreakthroughPolicy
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
  let breakthroughPolicy: BreakthroughPolicy | undefined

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
      case "--breakthrough": {
        const value = args[index + 1]
        if (scenario !== "full-life" || (value !== "annual" && value !== "retry")) {
          throw new Error("完整人生的 --breakthrough 策略须为 annual 或 retry")
        }
        breakthroughPolicy = value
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
  return { scenario: scenario as SimulationScenarioId, runs, seed, json, ...(breakthroughPolicy && { breakthroughPolicy }) }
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
    config: { breakthroughPolicy: options.breakthroughPolicy },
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
    `模拟场景: ${report.scenarioId}`,
    `局数: ${report.runs}`,
    `种子: ${report.seed}`,
    "",
    "主灵根",
  ]

  for (const element of ELEMENTS) {
    lines.push(`${element}  ${formatCountRate(report.result.primaryElementDistribution[element])}`)
  }

  lines.push("", "灵根品级")
  for (const grade of CHARACTER_GENESIS_GRADES) {
    lines.push(`${GRADE_LABELS[grade]}  ${formatCountRate(report.result.gradeDistribution[grade])}`)
  }

  lines.push("", "各灵根品级")
  for (const element of ELEMENTS) {
    lines.push(element)
    for (const grade of CHARACTER_GENESIS_GRADES) {
      lines.push(`  ${GRADE_LABELS[grade]}  ${formatCountRate(report.result.gradeByElement[element][grade])}`)
    }
  }

  lines.push("", "先天属性")
  for (const key of ATTRIBUTE_KEYS) {
    const summary = report.result.attributes[key]
    lines.push(
      `${ATTRIBUTE_LABELS[key]}  avg ${summary.average.toFixed(2)}  min ${summary.min}  max ${summary.max}`,
    )
  }

  lines.push("", "先天天赋")
  lines.push(`same_element_sr  ${formatCountRate(report.result.talents.same_element_sr)}`)
  lines.push(`same_element_ssr  ${formatCountRate(report.result.talents.same_element_ssr)}`)

  // v0.12：统一四柱公式的原始亲和度量纲（消费规则待功法内容迭代接入）
  lines.push("", "五行亲和度")
  for (const key of AFFINITY_KEYS) {
    const summary = report.result.affinity[key]
    lines.push(
      `  ${AFFINITY_LABELS[key]}  avg ${summary.average.toFixed(2)}  min ${summary.min}  max ${summary.max}`,
    )
  }
  lines.push(
    `  总和  avg ${report.result.affinityTotal.average.toFixed(2)}  min ${report.result.affinityTotal.min}  max ${report.result.affinityTotal.max}（不变式 1650）`,
  )

  lines.push("", "初始寿元")
  const lifespan = report.result.naturalLifespan
  lines.push(
    `  寿元  avg ${lifespan.average.toFixed(2)}  min ${lifespan.min}  max ${lifespan.max}（70 ± 5 + 体质）`,
  )
  const constitutionEntries = Object.entries(report.result.lifespanByConstitution).sort(
    (a, b) => Number(a[0]) - Number(b[0]),
  )
  for (const [constitution, entry] of constitutionEntries) {
    lines.push(
      `  体质 ${constitution}  局数 ${entry.runs}  平均寿元 ${entry.averageLifespan.toFixed(2)}`,
    )
  }

  // v0.13：世界参数两维度分布（投胎链抽取，权重 10/20/40/20/10）
  lines.push("", "世界参数")
  lines.push("  灵气浓度")
  for (const id of QI_CONCENTRATION_IDS) {
    lines.push(`    ${id}  ${formatCountRate(report.result.qiConcentrationDistribution[id])}`)
  }
  lines.push("  世界背景")
  for (const id of WORLD_BACKGROUND_IDS) {
    lines.push(`    ${id}  ${formatCountRate(report.result.backgroundDistribution[id])}`)
  }

  // v0.13：主灵根假想功法的修炼速度倍率（默认基础上限口径）
  const multiplier = report.result.finalMultiplierBps
  lines.push("", "修炼速度倍率（主灵根假想功法，默认基础上限）")
  lines.push(
    `  finalMultiplierBps  avg ${(multiplier.average / 10000).toFixed(4)}×  min ${(multiplier.min / 10000).toFixed(4)}×  max ${(multiplier.max / 10000).toFixed(4)}×`,
  )

  if (timing !== undefined) {
    lines.push("", `耗时: ${timing.durationMs.toFixed(2)} ms`)
    lines.push(`每秒局数: ${Math.round(timing.runsPerSecond)}`)
  }
  return lines.join("\n")
}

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

/** 功法动态键展示名：null 行译作「无功法」，其余即功法 ID */
function techniqueLabel(techniqueKey: string): string {
  return techniqueKey === NO_TECHNIQUE_KEY ? "无功法" : techniqueKey
}

export function formatFullLifeReport(
  report: SimulationReport<FullLifeSimulationResult>,
  timing?: SimulationTiming,
): string {
  const result = report.result
  const lines = [
    `模拟场景: ${report.scenarioId}`,
    `局数: ${report.runs}`,
    `种子: ${report.seed}`,
    "",
    "死亡",
    `  天生寿元  avg ${result.naturalLifespan.average.toFixed(2)}  min ${result.naturalLifespan.min}  max ${result.naturalLifespan.max}`,
    `  年龄  avg ${result.deathAge.average.toFixed(2)}  min ${result.deathAge.min}  max ${result.deathAge.max}`,
  ]

  for (const cause of FULL_LIFE_DEATH_CAUSES) {
    lines.push(`  ${cause}  ${formatCountRate(result.deathCause[cause])}`)
  }

  lines.push("", "最终境界")
  for (const [realm, entry] of sortedCountRateEntries(result.finalRealm)) {
    lines.push(`  ${realm}  ${formatCountRate(entry)}`)
  }

  lines.push("", "突破与修为")
  lines.push(`  ${formatSummaryLine("境界突破", "每局", result.stageBreakthroughs)}`)
  lines.push(`  ${formatSummaryLine("阶段突破", "每局", result.phaseBreakthroughs)}`)
  lines.push(`  ${formatSummaryLine("修为", "终值", result.finalExp)}`)

  // v0.9：终局后天资源分布（avg/min/max），文本口径与修为终值一致
  lines.push("", "后天资源")
  for (const id of FULL_LIFE_RESOURCE_IDS) {
    lines.push(`  ${formatSummaryLine(id, "终值", result.resources[id])}`)
  }

  lines.push("", "人生事件（跨局累计）")
  const eventEntries = Object.entries(result.eventTotals).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )
  for (const [eventId, count] of eventEntries) {
    lines.push(`  ${eventId}  ${count}`)
  }

  lines.push("", "事件结果（跨局累计）")
  const outcomeEntries = Object.entries(result.outcomeTotals).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )
  for (const [outcomeKey, count] of outcomeEntries) {
    lines.push(`  ${outcomeKey}  ${count}`)
  }

  lines.push("", "各灵根最终境界")
  for (const element of ELEMENTS) {
    lines.push(element)
    for (const [realm, entry] of sortedCountRateEntries(result.realmByElement[element])) {
      lines.push(`  ${realm}  ${formatCountRate(entry)}`)
    }
  }

  // v0.6：按原始智力分组的顿悟观察。avg/run 是「每局平均次数」，
  // 不是「每次机会触发率」——分母是局数不是机会数
  lines.push("", "智力与顿悟")
  lines.push(`  ${formatSummaryLine("智力", "先天", result.intelligence)}`)
  const insightEntries = Object.entries(result.insightByIntelligence).sort(
    (a, b) => Number(a[0]) - Number(b[0]),
  )
  for (const [key, entry] of insightEntries) {
    lines.push(
      `  ${key}  局数 ${entry.runs}  顿悟 ${entry.occurrences}  每局平均 ${entry.averagePerRun.toFixed(2)}`,
    )
  }

  if (timing !== undefined) {
    lines.push("", `耗时: ${timing.durationMs.toFixed(2)} ms`)
    lines.push(`每秒局数: ${Math.round(timing.runsPerSecond)}`)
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
