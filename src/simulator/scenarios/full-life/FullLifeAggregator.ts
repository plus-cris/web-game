import { ELEMENTS } from "../../../data/module/rebirth/index.ts"
import { RESOURCE_CONFIG } from "../../../data/module/resources/index.ts"
import type { Element } from "../../../modules/character/index.ts"
import type { SimulationAggregator } from "../../core/SimulationTypes.ts"
import type { ResourceId } from "../../../modules/resources/index.ts"
import { addNumericValue, createNumericSummary } from "../../stats/NumericSummary.ts"
import type { NumericSummary } from "../../stats/NumericSummary.ts"
import type { CountRate } from "../character-genesis/CharacterGenesisTypes.ts"
import {
  FULL_LIFE_DEATH_CAUSES,
  FULL_LIFE_RESOURCE_IDS,
  MAX_RESOURCE_VIOLATIONS,
  NO_TECHNIQUE_KEY,
} from "./FullLifeTypes.ts"
import type {
  FullLifeSample,
  FullLifeSimulationResult,
  IntelligenceInsightEntry,
  ResourceConservationViolation,
  TechniqueExpEntry,
} from "./FullLifeTypes.ts"

function createCountRate(): CountRate {
  return { count: 0, rate: 0 }
}

function createElementRealmRecord(): Record<Element, Record<string, CountRate>> {
  return {
    木: {},
    火: {},
    土: {},
    金: {},
    水: {},
  }
}

/** v0.15：主灵根 → 功法键 → 局数（交叉计数表） */
function createElementTechniqueRecord(): Record<Element, Record<string, number>> {
  return {
    木: {},
    火: {},
    土: {},
    金: {},
    水: {},
  }
}

/** 动态境界键：首次出现时建行，之后只累加 */
function bumpRealm(record: Record<string, CountRate>, realm: string): void {
  const entry = record[realm]
  if (entry === undefined) {
    record[realm] = { count: 1, rate: 0 }
  } else {
    entry.count++
  }
}

function setRate(entry: CountRate, denominator: number): void {
  entry.rate = denominator === 0 ? 0 : entry.count / denominator
}

/** 智力分组行：add 只累加原始计数，比率推迟到 finalize */
function createInsightEntry(): IntelligenceInsightEntry {
  return { runs: 0, occurrences: 0, averagePerRun: 0 }
}

/** v0.15：功法修为行：add 只累加 runs / totalExp，均值推迟到 finalize */
function createTechniqueExpEntry(): TechniqueExpEntry {
  return { runs: 0, totalExp: 0, averageExp: 0 }
}

function createResult(): FullLifeSimulationResult {
  return {
    total: 0,
    naturalLifespan: createNumericSummary(),
    deathAge: createNumericSummary(),
    deathCause: {
      寿尽: createCountRate(),
      气血耗尽: createCountRate(),
      战败: createCountRate(),
      天劫: createCountRate(),
      走火入魔: createCountRate(),
    },
    finalRealm: {},
    finalExp: createNumericSummary(),
    stageBreakthroughs: createNumericSummary(),
    phaseBreakthroughs: createNumericSummary(),
    eventTotals: {},
    outcomeTotals: {},
    realmByElement: createElementRealmRecord(),
    intelligence: createNumericSummary(),
    cultivationInsightCount: createNumericSummary(),
    insightByIntelligence: {},
    resources: createResourceSummaries(),
    finalTechnique: {},
    finalExpByTechnique: {},
    techniqueByMainRoot: createElementTechniqueRecord(),
    resourceConservation: createConservationReport(),
  }
}

/** 终局后天资源分布（v0.9）：每种资源独立 NumericSummary */
function createResourceSummaries(): Record<ResourceId, NumericSummary> {
  const entries = FULL_LIFE_RESOURCE_IDS.map((id) => [id, createNumericSummary()] as const)
  // 收窄依据：FULL_LIFE_RESOURCE_IDS 是 ResourceId 的全量表，键集合完整
  return Object.fromEntries(entries) as Record<ResourceId, NumericSummary>
}

/**
 * 切片 4：单局资源 ledger 守恒校验（纯读取，不做任何修正）。
 * 初值与上下限全部读生产 RESOURCE_CONFIG，不硬编码：
 * - 无事件：终值必须等于配置初值；
 * - 有事件：首链 before = 配置初值；逐条 after = before + appliedDelta
 *   且落在上下限内；链衔接（后一 before = 前一 after）；
 *   末条 after = 终局资源值。
 * 返回该局全部违规；正常局返回空数组。
 */
function checkSampleResourceConservation(
  sample: FullLifeSample,
  runIndex: number,
): readonly ResourceConservationViolation[] {
  const violations: ResourceConservationViolation[] = []

  for (const resource of FULL_LIFE_RESOURCE_IDS) {
    const definition = RESOURCE_CONFIG[resource]
    const entries = sample.resourceEvents[resource] ?? []
    const terminal = sample.finalResources[resource]

    if (entries.length === 0) {
      if (terminal !== definition.initial) {
        violations.push({
          runIndex,
          resource,
          eventIndex: -1,
          reason: "no-event-terminal",
          detail: `无事件但终值 ${terminal} ≠ 配置初值 ${definition.initial}`,
        })
      }
      continue
    }

    const first = entries[0]
    if (first === undefined) {
      throw new Error(`资源 ${resource} ledger 非空但首条缺失（不可达）`)
    }
    if (first.before !== definition.initial) {
      violations.push({
        runIndex,
        resource,
        eventIndex: 0,
        reason: "chain-start",
        detail: `首链 before ${first.before} ≠ 配置初值 ${definition.initial}`,
      })
    }

    let previousAfter: number | null = null
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index]
      if (entry === undefined) {
        continue
      }
      if (previousAfter !== null && entry.before !== previousAfter) {
        violations.push({
          runIndex,
          resource,
          eventIndex: index,
          reason: "chain-continuity",
          detail: `before ${entry.before} ≠ 前一事件 after ${previousAfter}`,
        })
      }
      if (Math.abs(entry.after - entry.before - entry.appliedDelta) > Number.EPSILON * 8 * Math.max(1, Math.abs(entry.before), Math.abs(entry.after))) {
        violations.push({
          runIndex,
          resource,
          eventIndex: index,
          reason: "balance",
          detail: `after ${entry.after} ≠ before ${entry.before} + appliedDelta ${entry.appliedDelta}`,
        })
      }
      const maximum = entry.maximum === undefined ? definition.max : entry.maximum
      const upper = maximum === null ? Number.POSITIVE_INFINITY : maximum
      if (!(entry.after >= definition.min && entry.after <= upper)) {
        violations.push({
          runIndex,
          resource,
          eventIndex: index,
          reason: "bounds",
          detail: `after ${entry.after} 越界 [${definition.min}, ${definition.max === null ? "∞" : definition.max}]`,
        })
      }
      previousAfter = entry.after
    }

    if (previousAfter !== null && previousAfter !== terminal) {
      violations.push({
        runIndex,
        resource,
        eventIndex: entries.length - 1,
        reason: "terminal-mismatch",
        detail: `末条 after ${previousAfter} ≠ 终态资源 ${terminal}`,
      })
    }
  }

  return violations
}

function createConservationReport() {
  return { checkedRuns: 0, violationCount: 0, violations: [] as ResourceConservationViolation[] }
}

export const fullLifeAggregator = {
  create: createResult,
  add(state, sample: FullLifeSample, context) {
    state.total++
    addNumericValue(state.naturalLifespan, sample.naturalLifespan)
    addNumericValue(state.deathAge, sample.deathAge)
    state.deathCause[sample.deathCause].count++
    const caps = state.resourceCapMaxima ?? Object.fromEntries(FULL_LIFE_RESOURCE_IDS.map(id => [id, RESOURCE_CONFIG[id].max])) as Record<ResourceId, number | null>
    for (const id of FULL_LIFE_RESOURCE_IDS) {
      const maximum = sample.resourceCaps?.[id] === undefined ? RESOURCE_CONFIG[id].max : sample.resourceCaps[id]
      caps[id] = caps[id] === null || maximum === null ? null : Math.max(caps[id], maximum)
    }
    state.resourceCapMaxima = caps
    bumpRealm(state.finalRealm, sample.finalRealm)
    addNumericValue(state.finalExp, sample.finalExp)
    addNumericValue(state.stageBreakthroughs, sample.stageBreakthroughs)
    addNumericValue(state.phaseBreakthroughs, sample.phaseBreakthroughs)
    // 切片 4：统计循环内逐局校验资源 ledger（只读，不修正）
    state.resourceConservation.checkedRuns++
    for (const violation of checkSampleResourceConservation(sample, context.runIndex)) {
      state.resourceConservation.violationCount++
      if (state.resourceConservation.violations.length < MAX_RESOURCE_VIOLATIONS) {
        state.resourceConservation.violations.push(violation)
      }
    }
    for (const [eventId, count] of Object.entries(sample.eventCounts)) {
      state.eventTotals[eventId] = (state.eventTotals[eventId] ?? 0) + count
    }
    for (const [outcomeKey, count] of Object.entries(sample.outcomeCounts)) {
      state.outcomeTotals[outcomeKey] = (state.outcomeTotals[outcomeKey] ?? 0) + count
    }
    bumpRealm(state.realmByElement[sample.mainRootElement], sample.finalRealm)
    addNumericValue(state.intelligence, sample.intelligence)
    addNumericValue(state.cultivationInsightCount, sample.cultivationInsightCount)
    // key 为原始智力的十进制字符串（String(number) 即十进制）
    const insightKey = String(sample.intelligence)
    const entry = state.insightByIntelligence[insightKey] ?? createInsightEntry()
    entry.runs++
    entry.occurrences += sample.cultivationInsightCount
    state.insightByIntelligence[insightKey] = entry
    for (const id of FULL_LIFE_RESOURCE_IDS) {
      addNumericValue(state.resources[id], sample.finalResources[id])
    }
    // v0.15：功法三视角——总分布 / 按功法修为 / 主灵根 × 功法交叉。
    // null 主修以 NO_TECHNIQUE_KEY 行承载（JSON 键必须是 string）
    const techniqueKey = sample.finalActiveTechniqueId ?? NO_TECHNIQUE_KEY
    bumpRealm(state.finalTechnique, techniqueKey)
    const expEntry = state.finalExpByTechnique[techniqueKey] ?? createTechniqueExpEntry()
    expEntry.runs++
    expEntry.totalExp += sample.finalExp
    state.finalExpByTechnique[techniqueKey] = expEntry
    const elementTechniques = state.techniqueByMainRoot[sample.mainRootElement]
    elementTechniques[techniqueKey] = (elementTechniques[techniqueKey] ?? 0) + 1
  },
  finalize(state) {
    for (const cause of FULL_LIFE_DEATH_CAUSES) {
      setRate(state.deathCause[cause], state.total)
    }
    for (const entry of Object.values(state.finalRealm)) {
      setRate(entry, state.total)
    }
    for (const element of ELEMENTS) {
      const elementRealms = state.realmByElement[element]
      const elementTotal = Object.values(elementRealms).reduce(
        (sum, entry) => sum + entry.count,
        0,
      )
      for (const entry of Object.values(elementRealms)) {
        setRate(entry, elementTotal)
      }
    }
    for (const entry of Object.values(state.insightByIntelligence)) {
      entry.averagePerRun = entry.runs === 0 ? 0 : entry.occurrences / entry.runs
    }
    for (const entry of Object.values(state.finalTechnique)) {
      setRate(entry, state.total)
    }
    for (const entry of Object.values(state.finalExpByTechnique)) {
      entry.averageExp = entry.runs === 0 ? 0 : entry.totalExp / entry.runs
    }
    return state
  },
} satisfies SimulationAggregator<FullLifeSample, FullLifeSimulationResult>
