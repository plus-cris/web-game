import { ATTRIBUTE_KEYS, ELEMENTS } from "../../../data/reincarnation.ts"
import type { Element } from "../../../systems/reincarnation/model.ts"
import type { SimulationAggregator } from "../../core/SimulationTypes.ts"
import { addNumericValue, createNumericSummary } from "../../stats/NumericSummary.ts"
import {
  CHARACTER_GENESIS_GRADES,
  CHARACTER_GENESIS_TALENT_IDS,
} from "./CharacterGenesisTypes.ts"
import type {
  CharacterGenesisGrade,
  CharacterGenesisSample,
  CharacterGenesisSimulationResult,
  CountRate,
} from "./CharacterGenesisTypes.ts"

function createCountRate(): CountRate {
  return { count: 0, rate: 0 }
}

function createGradeDistribution(): Record<CharacterGenesisGrade, CountRate> {
  return {
    NORMAL: createCountRate(),
    SR: createCountRate(),
    SSR: createCountRate(),
  }
}

function createElementDistribution(): Record<Element, CountRate> {
  return {
    WOOD: createCountRate(),
    FIRE: createCountRate(),
    EARTH: createCountRate(),
    METAL: createCountRate(),
    WATER: createCountRate(),
  }
}

function createResult(): CharacterGenesisSimulationResult {
  return {
    total: 0,
    primaryElementDistribution: createElementDistribution(),
    gradeDistribution: createGradeDistribution(),
    gradeByElement: {
      WOOD: createGradeDistribution(),
      FIRE: createGradeDistribution(),
      EARTH: createGradeDistribution(),
      METAL: createGradeDistribution(),
      WATER: createGradeDistribution(),
    },
    attributes: {
      constitution: createNumericSummary(),
      intelligence: createNumericSummary(),
      willpower: createNumericSummary(),
      charisma: createNumericSummary(),
      luck: createNumericSummary(),
    },
    talents: {
      same_element_sr: createCountRate(),
      same_element_ssr: createCountRate(),
    },
  }
}

function setRate(entry: CountRate, denominator: number): void {
  entry.rate = denominator === 0 ? 0 : entry.count / denominator
}

export const characterGenesisAggregator = {
  create: createResult,
  add(state, sample, _context) {
    state.total++
    state.primaryElementDistribution[sample.mainRootElement].count++
    state.gradeDistribution[sample.grade].count++
    state.gradeByElement[sample.mainRootElement][sample.grade].count++

    for (const key of ATTRIBUTE_KEYS) {
      addNumericValue(state.attributes[key], sample.attributes[key])
    }
    for (const talentId of sample.talents) {
      state.talents[talentId].count++
    }
  },
  finalize(state) {
    for (const element of ELEMENTS) {
      const elementDistribution = state.primaryElementDistribution[element]
      setRate(elementDistribution, state.total)
      for (const grade of CHARACTER_GENESIS_GRADES) {
        setRate(state.gradeByElement[element][grade], elementDistribution.count)
      }
    }
    for (const grade of CHARACTER_GENESIS_GRADES) {
      setRate(state.gradeDistribution[grade], state.total)
    }
    for (const talentId of CHARACTER_GENESIS_TALENT_IDS) {
      setRate(state.talents[talentId], state.total)
    }
    return state
  },
} satisfies SimulationAggregator<
  CharacterGenesisSample,
  CharacterGenesisSimulationResult
>
