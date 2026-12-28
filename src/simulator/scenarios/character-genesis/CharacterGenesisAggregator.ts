import { ATTRIBUTE_KEYS, BRANCH_ELEMENT, ELEMENTS } from "../../../data/module/rebirth/index.ts"
import type { Affinity, Element } from "../../../modules/character/index.ts"
import {
  QI_CONCENTRATION_IDS,
  WORLD_BACKGROUND_IDS,
} from "../../../modules/world/index.ts"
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
  LifespanByConstitutionEntry,
} from "./CharacterGenesisTypes.ts"
import { hasInvalidBaziStructure } from "./baziStructure.ts"

const AFFINITY_KEYS = ["wood", "fire", "earth", "metal", "water"] as const satisfies readonly
  (keyof Affinity)[]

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
    木: createCountRate(),
    火: createCountRate(),
    土: createCountRate(),
    金: createCountRate(),
    水: createCountRate(),
  }
}

function createAffinitySummaries(): Record<keyof Affinity, ReturnType<typeof createNumericSummary>> {
  const entries = AFFINITY_KEYS.map((key) => [key, createNumericSummary()] as const)
  // 收窄依据：AFFINITY_KEYS 是 keyof Affinity 的全量表，键集合完整覆盖
  return Object.fromEntries(entries) as Record<keyof Affinity, ReturnType<typeof createNumericSummary>>
}

function createQiConcentrationDistribution(): Record<
  (typeof QI_CONCENTRATION_IDS)[number],
  CountRate
> {
  const entries = QI_CONCENTRATION_IDS.map((id) => [id, createCountRate()] as const)
  // 收窄依据：QI_CONCENTRATION_IDS 是 QiConcentrationId 的全量表
  return Object.fromEntries(entries) as Record<
    (typeof QI_CONCENTRATION_IDS)[number],
    CountRate
  >
}

function createBackgroundDistribution(): Record<
  (typeof WORLD_BACKGROUND_IDS)[number],
  CountRate
> {
  const entries = WORLD_BACKGROUND_IDS.map((id) => [id, createCountRate()] as const)
  // 收窄依据：WORLD_BACKGROUND_IDS 是 WorldBackgroundId 的全量表
  return Object.fromEntries(entries) as Record<
    (typeof WORLD_BACKGROUND_IDS)[number],
    CountRate
  >
}

function createResult(): CharacterGenesisSimulationResult {
  return {
    total: 0,
    primaryElementDistribution: createElementDistribution(),
    gradeDistribution: createGradeDistribution(),
    gradeByElement: {
      木: createGradeDistribution(),
      火: createGradeDistribution(),
      土: createGradeDistribution(),
      金: createGradeDistribution(),
      水: createGradeDistribution(),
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
    affinity: createAffinitySummaries(),
    affinityTotal: createNumericSummary(),
    naturalLifespan: createNumericSummary(),
    lifespanByConstitution: {},
    qiConcentrationDistribution: createQiConcentrationDistribution(),
    backgroundDistribution: createBackgroundDistribution(),
    finalMultiplierBps: createNumericSummary(),
    branchElementDistribution: createElementDistribution(),
    invalidBaziRuns: 0,
  }
}

function setRate(entry: CountRate, denominator: number): void {
  entry.rate = denominator === 0 ? 0 : entry.count / denominator
}

export const characterGenesisAggregator = {
  create: createResult,
  add(state, sample: CharacterGenesisSample, _context) {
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
    let affinitySum = 0
    for (const key of AFFINITY_KEYS) {
      addNumericValue(state.affinity[key], sample.affinity[key])
      affinitySum += sample.affinity[key]
    }
    // 总和恒为 1650 的不变式由统计直接锁定（防公式回归破坏量纲）
    addNumericValue(state.affinityTotal, affinitySum)
    addNumericValue(state.naturalLifespan, sample.naturalLifespan)
    // key 为先天体质的十进制字符串（String(number) 即十进制）
    const constitutionKey = String(sample.attributes.constitution)
    const entry = state.lifespanByConstitution[constitutionKey]
      ?? { runs: 0, totalLifespan: 0, averageLifespan: 0 }
    entry.runs++
    entry.totalLifespan += sample.naturalLifespan
    state.lifespanByConstitution[constitutionKey] = entry
    // v0.13：世界两维度分布 + 主灵根假想功法倍率
    state.qiConcentrationDistribution[sample.world.qiConcentrationId].count++
    state.backgroundDistribution[sample.world.backgroundId].count++
    addNumericValue(state.finalMultiplierBps, sample.finalMultiplierBps)
    // 切片 4：四柱地支五行分布（分母 total × 4，finalize 设置 rate）
    state.branchElementDistribution[BRANCH_ELEMENT[sample.bazi.year.branch]].count++
    state.branchElementDistribution[BRANCH_ELEMENT[sample.bazi.month.branch]].count++
    state.branchElementDistribution[BRANCH_ELEMENT[sample.bazi.day.branch]].count++
    state.branchElementDistribution[BRANCH_ELEMENT[sample.bazi.hour.branch]].count++
    // 切片 4：结构非法局数（生产链正常恒为 0）
    if (hasInvalidBaziStructure(sample.bazi)) {
      state.invalidBaziRuns++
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
    for (const entry of Object.values(state.lifespanByConstitution)) {
      entry.averageLifespan = entry.runs === 0 ? 0 : entry.totalLifespan / entry.runs
    }
    // v0.13：世界两维度 rate 以 total 为分母
    for (const id of QI_CONCENTRATION_IDS) {
      setRate(state.qiConcentrationDistribution[id], state.total)
    }
    for (const id of WORLD_BACKGROUND_IDS) {
      setRate(state.backgroundDistribution[id], state.total)
    }
    // 切片 4：地支五行分布的分母是四柱总数（total × 4）
    const branchTotal = state.total * 4
    for (const element of ELEMENTS) {
      setRate(state.branchElementDistribution[element], branchTotal)
    }
    return state
  },
} satisfies SimulationAggregator<
  CharacterGenesisSample,
  CharacterGenesisSimulationResult
>
