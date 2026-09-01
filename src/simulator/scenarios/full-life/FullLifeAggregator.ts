import { ELEMENTS } from "../../../data/reincarnation.ts"
import type { Element } from "../../../systems/reincarnation/model.ts"
import type { SimulationAggregator } from "../../core/SimulationTypes.ts"
import { addNumericValue, createNumericSummary } from "../../stats/NumericSummary.ts"
import type { CountRate } from "../character-genesis/CharacterGenesisTypes.ts"
import { FULL_LIFE_DEATH_CAUSES } from "./FullLifeTypes.ts"
import type {
  FullLifeSample,
  FullLifeSimulationResult,
} from "./FullLifeTypes.ts"

function createCountRate(): CountRate {
  return { count: 0, rate: 0 }
}

function createElementRealmRecord(): Record<Element, Record<string, CountRate>> {
  return {
    WOOD: {},
    FIRE: {},
    EARTH: {},
    METAL: {},
    WATER: {},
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

function createResult(): FullLifeSimulationResult {
  return {
    total: 0,
    deathAge: createNumericSummary(),
    deathCause: {
      old_age: createCountRate(),
    },
    finalRealm: {},
    finalExp: createNumericSummary(),
    stageBreakthroughs: createNumericSummary(),
    phaseBreakthroughs: createNumericSummary(),
    eventTotals: {},
    realmByElement: createElementRealmRecord(),
  }
}

export const fullLifeAggregator = {
  create: createResult,
  add(state, sample: FullLifeSample, _context) {
    state.total++
    addNumericValue(state.deathAge, sample.deathAge)
    state.deathCause[sample.deathCause].count++
    bumpRealm(state.finalRealm, sample.finalRealm)
    addNumericValue(state.finalExp, sample.finalExp)
    addNumericValue(state.stageBreakthroughs, sample.stageBreakthroughs)
    addNumericValue(state.phaseBreakthroughs, sample.phaseBreakthroughs)
    for (const [eventId, count] of Object.entries(sample.eventCounts)) {
      state.eventTotals[eventId] = (state.eventTotals[eventId] ?? 0) + count
    }
    bumpRealm(state.realmByElement[sample.mainRootElement], sample.finalRealm)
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
    return state
  },
} satisfies SimulationAggregator<FullLifeSample, FullLifeSimulationResult>
