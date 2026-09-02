import { ELEMENTS } from "../../../data/reincarnation.ts"
import type { Element } from "../../../engine/CharacterProfile.ts"
import type { SimulationAggregator } from "../../core/SimulationTypes.ts"
import type { ResourceId } from "../../../engine/resources/resource.types.ts"
import { addNumericValue, createNumericSummary } from "../../stats/NumericSummary.ts"
import type { NumericSummary } from "../../stats/NumericSummary.ts"
import type { CountRate } from "../character-genesis/CharacterGenesisTypes.ts"
import { FULL_LIFE_DEATH_CAUSES, FULL_LIFE_RESOURCE_IDS } from "./FullLifeTypes.ts"
import type {
  FullLifeSample,
  FullLifeSimulationResult,
  IntelligenceInsightEntry,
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

function createResult(): FullLifeSimulationResult {
  return {
    total: 0,
    naturalLifespan: createNumericSummary(),
    deathAge: createNumericSummary(),
    deathCause: {
      寿尽: createCountRate(),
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
  }
}

/** 终局后天资源分布（v0.9）：每种资源独立 NumericSummary */
function createResourceSummaries(): Record<ResourceId, NumericSummary> {
  const entries = FULL_LIFE_RESOURCE_IDS.map((id) => [id, createNumericSummary()] as const)
  // 收窄依据：FULL_LIFE_RESOURCE_IDS 是 ResourceId 的全量表，键集合完整
  return Object.fromEntries(entries) as Record<ResourceId, NumericSummary>
}

export const fullLifeAggregator = {
  create: createResult,
  add(state, sample: FullLifeSample, _context) {
    state.total++
    addNumericValue(state.naturalLifespan, sample.naturalLifespan)
    addNumericValue(state.deathAge, sample.deathAge)
    state.deathCause[sample.deathCause].count++
    bumpRealm(state.finalRealm, sample.finalRealm)
    addNumericValue(state.finalExp, sample.finalExp)
    addNumericValue(state.stageBreakthroughs, sample.stageBreakthroughs)
    addNumericValue(state.phaseBreakthroughs, sample.phaseBreakthroughs)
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
    return state
  },
} satisfies SimulationAggregator<FullLifeSample, FullLifeSimulationResult>
