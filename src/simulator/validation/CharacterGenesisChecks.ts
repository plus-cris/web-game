import { ATTRIBUTE_KEYS, ELEMENTS } from "../../data/module/rebirth/index.ts"
import type { Affinity, CharacterAttributes } from "../../modules/character/index.ts"
import { QI_CONCENTRATION_IDS, WORLD_BACKGROUND_IDS } from "../../modules/world/index.ts"
import { runCharacterGenesisSimulation } from "../cli.ts"
import type { CharacterGenesisSimulationResult } from "../scenarios/character-genesis/CharacterGenesisTypes.ts"
import {
  CHARACTER_GENESIS_GRADES,
  CHARACTER_GENESIS_TALENT_IDS,
} from "../scenarios/character-genesis/CharacterGenesisTypes.ts"
import {
  CHECK_PROFILE_DEFAULTS,
  CHECK_THRESHOLDS,
  type CharacterGenesisCheckReport,
  type SimulationCheckProfile,
  type SimulationCheckResult,
} from "./SimulationCheckTypes.ts"
import {
  approxEquals,
  assertPositiveSafeInteger,
  checkCountRateTable,
  checkExactGroupKeys,
  checkNumericSummary,
  failed,
  isNonNegativeSafeInteger,
  passed,
  passedFromChecks,
} from "./CheckPrimitives.ts"

/**
 * character-genesis 检查器（切片 4）：承载从单元测试迁移来的
 * 投胎大样本统计职责。
 *
 * 检查分两层：
 * - commit 档：结构 / 守恒 / 口径 / 逐局不变式（affinityTotal 恒 1650、
 *   invalidBaziRuns 恒 0）——小规模即可判定；
 * - balance 档追加分布统计（主灵根 / 四柱地支 20%、亲和度均值 330、
 *   属性均值 10）——阈值集中声明于 CHECK_THRESHOLDS，
 *   样本量须达到档位默认（十万局）方可承载。
 *
 * 检查失败 = 业务验证结果（结构化 failed），不抛异常；
 * 非法 runs 在入口断言，仍走异常路径。
 */

const AFFINITY_KEYS = ["wood", "fire", "earth", "metal", "water"] as const satisfies readonly
  (keyof Affinity)[]

/** commit 档：聚合结构、计数守恒、逐局不变式 */
function collectCommitChecks(result: CharacterGenesisSimulationResult, expectedRuns: number): SimulationCheckResult[] {
  const checks: SimulationCheckResult[] = []

  if (isNonNegativeSafeInteger(result.total) && result.total === expectedRuns) {
    checks.push(passed("total", `result.total === ${expectedRuns}`, result.total, "总局数与请求一致"))
  } else {
    checks.push(failed("total", `result.total === ${expectedRuns}`, result.total, "总局数与请求不符"))
  }

  for (const [field, label] of [
    ["naturalLifespan", "初始寿元"],
    ["finalMultiplierBps", "主灵根功法倍率"],
  ] as const) {
    checks.push(...checkNumericSummary(result[field], expectedRuns, `summary.${field}`, label))
  }
  checks.push(checkExactGroupKeys(result.attributes, ATTRIBUTE_KEYS, "attributes.keys", "先天属性统计"))
  // 先天属性 = int(5,15) 基值 + 五行修正（-5..+5），可为负整数
  for (const key of ATTRIBUTE_KEYS) {
    const summary = result.attributes[key]
    if (summary === undefined) {
      checks.push(failed(`summary.attributes.${key}`, `先天属性 ${key} 存在且统计自洽`, null, `缺少先天属性 ${key} 统计`))
      continue
    }
    checks.push(
      ...checkNumericSummary(summary, expectedRuns, `summary.attributes.${key}`, `先天属性 ${key}`, {
        allowNegativeValues: true,
      }),
    )
  }
  checks.push(checkExactGroupKeys(result.affinity, AFFINITY_KEYS, "affinity.keys", "亲和度统计"))
  // 亲和度 = 权重 × 关系系数的累积，域本身是 0.5 步进小数
  for (const key of AFFINITY_KEYS) {
    const summary = result.affinity[key]
    if (summary === undefined) {
      checks.push(failed(`summary.affinity.${key}`, `亲和度 ${key} 存在且统计自洽`, null, `缺少亲和度 ${key} 统计`))
      continue
    }
    checks.push(
      ...checkNumericSummary(summary, expectedRuns, `summary.affinity.${key}`, `亲和度 ${key}`, {
        allowNegativeValues: true,
        allowFractionalValues: true,
      }),
    )
  }

  // 量纲不变式：五项亲和度之和每局恒为 1650（min = max = 常数）
  const constant = CHECK_THRESHOLDS.affinityTotalConstant
  const affinityTotal = result.affinityTotal
  checks.push(...checkNumericSummary(affinityTotal, expectedRuns, "summary.affinityTotal", "亲和度总和"))
  if (
    affinityTotal.min === constant &&
    affinityTotal.max === constant &&
    approxEquals(affinityTotal.average, constant)
  ) {
    checks.push(passed("affinityTotal.constant", `五项亲和度之和恒为 ${constant}（min = max = average）`, `min=${affinityTotal.min}, max=${affinityTotal.max}`, "亲和度量纲不变式成立"))
  } else {
    checks.push(failed("affinityTotal.constant", `五项亲和度之和恒为 ${constant}（min = max = average）`, `min=${affinityTotal.min}, max=${affinityTotal.max}, average=${affinityTotal.average}`, "亲和度量纲不变式被破坏"))
  }

  checks.push(checkExactGroupKeys(result.primaryElementDistribution, ELEMENTS, "primaryElement.keys", "主灵根分布"))
  checks.push(...checkCountRateTable(result.primaryElementDistribution, expectedRuns, "primaryElement", "主灵根分布"))
  checks.push(checkExactGroupKeys(result.gradeDistribution, CHARACTER_GENESIS_GRADES, "grade.keys", "品级分布"))
  checks.push(...checkCountRateTable(result.gradeDistribution, expectedRuns, "grade", "品级分布"))
  checks.push(checkExactGroupKeys(result.talents, CHARACTER_GENESIS_TALENT_IDS, "talents.keys", "先天天赋统计"))
  // 先天天赋：每局至多一项（SR/SSR 互斥），分母 = 总局数；
  // same_element_* 天赋与同品级人数逐键相等（生产不变式，aggregator 测试已锁定）
  {
    let talentsOk = true
    let talentSum = 0
    const talentOffenders: string[] = []
    for (const [talentId, entry] of Object.entries(result.talents)) {
      if (!isNonNegativeSafeInteger(entry.count)) {
        talentsOk = false
        talentOffenders.push(`${talentId}.count=${entry.count}`)
        continue
      }
      talentSum += entry.count
      if (!(entry.rate >= 0 && entry.rate <= 1) || !Number.isFinite(entry.rate) || !approxEquals(entry.rate, entry.count / expectedRuns)) {
        talentsOk = false
        talentOffenders.push(`${talentId}.rate=${entry.rate}`)
      }
    }
    if (talentSum > expectedRuns) {
      talentsOk = false
      talentOffenders.push(`天赋总次数 ${talentSum} > 局数 ${expectedRuns}`)
    }
    const srTalent = result.talents.same_element_sr
    const ssrTalent = result.talents.same_element_ssr
    const srGrade = result.gradeDistribution.SR
    const ssrGrade = result.gradeDistribution.SSR
    if (srTalent === undefined || srGrade === undefined) {
      talentsOk = false
      talentOffenders.push("same_element_sr 或 SR 行缺失")
    } else if (srTalent.count !== srGrade.count) {
      talentsOk = false
      talentOffenders.push(`same_element_sr=${srTalent.count} vs SR=${srGrade.count}`)
    }
    if (ssrTalent === undefined || ssrGrade === undefined) {
      talentsOk = false
      talentOffenders.push("same_element_ssr 或 SSR 行缺失")
    } else if (ssrTalent.count !== ssrGrade.count) {
      talentsOk = false
      talentOffenders.push(`same_element_ssr=${ssrTalent.count} vs SSR=${ssrGrade.count}`)
    }
    if (talentsOk) {
      checks.push(passed("talents.consistency", "每局至多一项天赋、rate = count/局数、same_element_* 与同品级人数一致", `天赋总次数=${talentSum}`, "先天天赋统计与品级分布一致"))
    } else {
      checks.push(failed("talents.consistency", "每局至多一项天赋、rate = count/局数、same_element_* 与同品级人数一致", talentOffenders.join("; "), "先天天赋统计与品级分布不一致"))
    }
  }
  checks.push(checkExactGroupKeys(result.qiConcentrationDistribution, QI_CONCENTRATION_IDS, "qiConcentration.keys", "灵气浓度分布"))
  checks.push(...checkCountRateTable(result.qiConcentrationDistribution, expectedRuns, "qiConcentration", "灵气浓度分布"))
  checks.push(checkExactGroupKeys(result.backgroundDistribution, WORLD_BACKGROUND_IDS, "background.keys", "世界背景分布"))
  checks.push(...checkCountRateTable(result.backgroundDistribution, expectedRuns, "background", "世界背景分布"))
  // 四柱地支五行分布：计数总和 = 局数 × 4（checkCountRateTable 传 expectedTotal）
  checks.push(checkExactGroupKeys(result.branchElementDistribution, ELEMENTS, "branchElement.keys", "四柱地支五行分布"))
  checks.push(...checkCountRateTable(result.branchElementDistribution, expectedRuns * 4, "branchElement", "四柱地支五行分布"))

  // gradeByElement：外层五行精确匹配 + 组内守恒（rate 分母 = 组人数）
  checks.push(checkExactGroupKeys(result.gradeByElement, ELEMENTS, "gradeByElement.groups", "主灵根 × 品级交叉表"))
  let gradeCrossOk = true
  let gradeKeysOk = true
  const gradeOffenders: string[] = []
  const gradeKeyOffenders: string[] = []
  const allowedGrades = new Set<string>(CHARACTER_GENESIS_GRADES)
  for (const element of ELEMENTS) {
    const group = result.gradeByElement[element]
    if (group === undefined) {
      gradeCrossOk = false
      gradeOffenders.push(`${element} 缺组`)
      continue
    }
    const groupKeys = Object.keys(group)
    const missingGrades = CHARACTER_GENESIS_GRADES.filter((grade) => !(grade in group))
    const extraGrades = groupKeys.filter((grade) => !allowedGrades.has(grade))
    if (missingGrades.length > 0 || extraGrades.length > 0) {
      gradeKeysOk = false
      gradeKeyOffenders.push(
        `${element}: ${[
          ...(missingGrades.length > 0 ? [`缺失 ${missingGrades.join("/")}`] : []),
          ...(extraGrades.length > 0 ? [`多出 ${extraGrades.join("/")}`] : []),
        ].join("; ")}`,
      )
    }
    let groupTotal = 0
    for (const grade of CHARACTER_GENESIS_GRADES) {
      const entry = group[grade]
      if (entry === undefined || !isNonNegativeSafeInteger(entry.count)) {
        gradeCrossOk = false
        gradeOffenders.push(`${element}/${grade} 计数非法`)
        continue
      }
      groupTotal += entry.count
    }
    const elementDistribution = result.primaryElementDistribution[element]
    if (elementDistribution === undefined) {
      gradeCrossOk = false
      gradeOffenders.push(`${element}: 主灵根分布行缺失`)
      continue
    }
    const elementCount = elementDistribution.count
    if (groupTotal !== elementCount) {
      gradeCrossOk = false
      gradeOffenders.push(`${element}: 组内 ${groupTotal} ≠ 主灵根 ${elementCount}`)
    }
    for (const grade of CHARACTER_GENESIS_GRADES) {
      const entry = group[grade]
      if (entry === undefined || !isNonNegativeSafeInteger(entry.count)) {
        continue
      }
      const expectedRate = groupTotal === 0 ? 0 : entry.count / groupTotal
      if (!(entry.rate >= 0 && entry.rate <= 1) || !Number.isFinite(entry.rate) || !approxEquals(entry.rate, expectedRate)) {
        gradeCrossOk = false
        gradeOffenders.push(`${element}/${grade}.rate=${entry.rate}`)
      }
    }
  }
  if (gradeKeysOk) {
    checks.push(passed("gradeByElement.keys", "每个主灵根组的内层键恰好为品级全集", "五组键完整", "主灵根 × 品级交叉表内层键精确匹配"))
  } else {
    checks.push(failed("gradeByElement.keys", "每个主灵根组的内层键恰好为品级全集", gradeKeyOffenders.join("; "), "主灵根 × 品级交叉表内层键不符"))
  }
  if (gradeCrossOk) {
    checks.push(passed("gradeByElement.consistency", "组内品级计数总和 = 该主灵根人数、rate = count/组人数", "五组一致", "主灵根 × 品级交叉表守恒"))
  } else {
    checks.push(failed("gradeByElement.consistency", "组内品级计数总和 = 该主灵根人数、rate = count/组人数", gradeOffenders.join("; "), "主灵根 × 品级交叉表不一致"))
  }

  // lifespanByConstitution：键为十进制安全整数（可为负——先天属性 = int(5,15)
  // 基值 + 五行修正，负值是生产域的合法取值）、runs 守恒、average 口径
  let constitutionRunsSum = 0
  let constitutionOk = true
  const constitutionOffenders: string[] = []
  for (const [key, entry] of Object.entries(result.lifespanByConstitution)) {
    const parsed = Number(key)
    if (!Number.isSafeInteger(parsed) || String(parsed) !== key) {
      constitutionOk = false
      constitutionOffenders.push(`非法键 ${key}`)
      continue
    }
    if (!isNonNegativeSafeInteger(entry.runs) || !isNonNegativeSafeInteger(entry.totalLifespan)) {
      constitutionOk = false
      constitutionOffenders.push(`${key}: runs=${entry.runs}, totalLifespan=${entry.totalLifespan}`)
      continue
    }
    constitutionRunsSum += entry.runs
    const expectedAverage = entry.runs === 0 ? 0 : entry.totalLifespan / entry.runs
    if (!Number.isFinite(entry.averageLifespan) || !approxEquals(entry.averageLifespan, expectedAverage)) {
      constitutionOk = false
      constitutionOffenders.push(`${key}: averageLifespan=${entry.averageLifespan}`)
    }
  }
  if (constitutionRunsSum !== expectedRuns) {
    constitutionOk = false
    constitutionOffenders.push(`runs 总和 ${constitutionRunsSum} ≠ ${expectedRuns}`)
  }
  if (constitutionOk) {
    checks.push(passed("lifespanByConstitution.consistency", "键为十进制安全整数（允许负值）、runs 总和 = 局数、averageLifespan = totalLifespan/runs", `分组数=${Object.keys(result.lifespanByConstitution).length}`, "体质分组寿元统计一致"))
  } else {
    checks.push(failed("lifespanByConstitution.consistency", "键为十进制安全整数（允许负值）、runs 总和 = 局数、averageLifespan = totalLifespan/runs", constitutionOffenders.join("; "), "体质分组寿元统计不一致"))
  }

  // 八字结构逐局不变式：生产链生成必须全部合法（原万次循环统计的迁移落点）
  if (result.invalidBaziRuns === 0) {
    checks.push(passed("baziStructure.valid", "全部样本八字结构合法（四柱 ∈ 六十甲子、五虎遁 / 五鼠遁推导成立）", result.invalidBaziRuns, "八字结构零违规"))
  } else {
    checks.push(failed("baziStructure.valid", "全部样本八字结构合法（四柱 ∈ 六十甲子、五虎遁 / 五鼠遁推导成立）", result.invalidBaziRuns, `存在 ${result.invalidBaziRuns} 局结构非法样本`))
  }

  return checks
}

/** balance 档追加：分布统计（阈值取自 CHECK_THRESHOLDS，样本量须达档位默认） */
function collectBalanceChecks(result: CharacterGenesisSimulationResult): SimulationCheckResult[] {
  const checks: SimulationCheckResult[] = []

  // 主灵根分布：迁移自 reincarnation.sanity.test.ts（100k 样本 ≈20% 检查）
  const mainRootOffenders: string[] = []
  for (const element of ELEMENTS) {
    const entry = result.primaryElementDistribution[element]
    if (entry === undefined) {
      mainRootOffenders.push(`${element}=缺失`)
      continue
    }
    const rate = entry.rate
    if (!Number.isFinite(rate) || Math.abs(rate - CHECK_THRESHOLDS.expectedMainRootRate) > CHECK_THRESHOLDS.mainRootRateDeviation) {
      mainRootOffenders.push(`${element}=${rate.toFixed(5)}`)
    }
  }
  if (mainRootOffenders.length === 0) {
    checks.push(passed("mainRoot.distribution", `主灵根比例各 ≈ ${CHECK_THRESHOLDS.expectedMainRootRate}（± ${CHECK_THRESHOLDS.mainRootRateDeviation}）`, "五行全部达标", "主灵根分布符合设计"))
  } else {
    checks.push(failed("mainRoot.distribution", `主灵根比例各 ≈ ${CHECK_THRESHOLDS.expectedMainRootRate}（± ${CHECK_THRESHOLDS.mainRootRateDeviation}）`, mainRootOffenders.join("; "), "主灵根分布偏离设计"))
  }

  // 四柱地支五行分布：迁移自 reincarnation.sanity.test.ts（100k × 4 地支 ≈20% 检查）
  const branchOffenders: string[] = []
  for (const element of ELEMENTS) {
    const entry = result.branchElementDistribution[element]
    if (entry === undefined) {
      branchOffenders.push(`${element}=缺失`)
      continue
    }
    const rate = entry.rate
    if (!Number.isFinite(rate) || Math.abs(rate - CHECK_THRESHOLDS.expectedBranchElementRate) > CHECK_THRESHOLDS.branchElementRateDeviation) {
      branchOffenders.push(`${element}=${rate.toFixed(5)}`)
    }
  }
  if (branchOffenders.length === 0) {
    checks.push(passed("branchElement.distribution", `四柱地支五行比例各 ≈ ${CHECK_THRESHOLDS.expectedBranchElementRate}（± ${CHECK_THRESHOLDS.branchElementRateDeviation}，分母 = 局数 × 4）`, "五行全部达标", "地支五行分布符合设计"))
  } else {
    checks.push(failed("branchElement.distribution", `四柱地支五行比例各 ≈ ${CHECK_THRESHOLDS.expectedBranchElementRate}（± ${CHECK_THRESHOLDS.branchElementRateDeviation}，分母 = 局数 × 4）`, branchOffenders.join("; "), "地支五行分布偏离设计"))
  }

  // 亲和度均值：迁移自 affinity.test.ts（100k 样本各 ≈330 检查）
  const affinityOffenders: string[] = []
  for (const key of AFFINITY_KEYS) {
    const summary = result.affinity[key]
    if (summary === undefined) {
      affinityOffenders.push(`${key}=缺失`)
      continue
    }
    const average = summary.average
    if (!Number.isFinite(average) || Math.abs(average - CHECK_THRESHOLDS.expectedAffinityAverage) > CHECK_THRESHOLDS.affinityAverageDeviation) {
      affinityOffenders.push(`${key}=${average.toFixed(2)}`)
    }
  }
  if (affinityOffenders.length === 0) {
    checks.push(passed("affinity.average", `五项亲和度均值各 ≈ ${CHECK_THRESHOLDS.expectedAffinityAverage}（± ${CHECK_THRESHOLDS.affinityAverageDeviation}）`, "五项全部达标", "亲和度均值符合设计"))
  } else {
    checks.push(failed("affinity.average", `五项亲和度均值各 ≈ ${CHECK_THRESHOLDS.expectedAffinityAverage}（± ${CHECK_THRESHOLDS.affinityAverageDeviation}）`, affinityOffenders.join("; "), "亲和度均值偏离设计"))
  }

  // 属性均值：SeededRandom.int(5,15) 均值 10 的生产链等价验证——
  // 属性 = int(5,15) 随机基 + 五行矩阵修正，五行均衡下修正期望为 0，
  // 故五项属性均值 ≈ 10 ⇔ int(5,15) 抽取均值健康（原 sanity.test.ts 检查的替代）
  const attributeOffenders: string[] = []
  for (const key of ATTRIBUTE_KEYS) {
    const summary = result.attributes[key]
    if (summary === undefined) {
      attributeOffenders.push(`${key}=缺失`)
      continue
    }
    const average = summary.average
    if (!Number.isFinite(average) || Math.abs(average - CHECK_THRESHOLDS.expectedAttributeAverage) > CHECK_THRESHOLDS.attributeAverageDeviation) {
      attributeOffenders.push(`${key}=${average.toFixed(3)}`)
    }
  }
  if (attributeOffenders.length === 0) {
    checks.push(passed("attributes.average", `五项先天属性均值各 ≈ ${CHECK_THRESHOLDS.expectedAttributeAverage}（± ${CHECK_THRESHOLDS.attributeAverageDeviation}；int(5,15) 均值的生产链等价验证）`, "五项全部达标", "属性随机基与五行修正均衡"))
  } else {
    checks.push(failed("attributes.average", `五项先天属性均值各 ≈ ${CHECK_THRESHOLDS.expectedAttributeAverage}（± ${CHECK_THRESHOLDS.attributeAverageDeviation}；int(5,15) 均值的生产链等价验证）`, attributeOffenders.join("; "), "属性均值偏离设计"))
  }

  return checks
}

/**
 * 对既有聚合结果执行检查（纯函数）：人工构造的不合法聚合会得到
 * 结构化 failed checks，而不是异常。测试用它覆盖失败路径。
 */
export function checkCharacterGenesisResult(
  result: CharacterGenesisSimulationResult,
  expectedRuns: number,
  profile: SimulationCheckProfile,
): readonly SimulationCheckResult[] {
  const checks = collectCommitChecks(result, expectedRuns)
  if (profile === "balance") {
    checks.push(...collectBalanceChecks(result))
  }
  return checks
}

/** 跑一次 character-genesis 模拟并生成检查报告：passed 由全部 checks 派生 */
export function runCharacterGenesisCheck(options: {
  readonly profile: SimulationCheckProfile
  readonly runs?: number
  readonly seed?: string
}): CharacterGenesisCheckReport {
  const defaults = CHECK_PROFILE_DEFAULTS["character-genesis"][options.profile]
  const runs = options.runs ?? defaults.runs
  const seed = options.seed ?? defaults.seed
  assertPositiveSafeInteger(runs, "runs")

  const { result } = runCharacterGenesisSimulation({ runs, seed })
  const checks = checkCharacterGenesisResult(result, runs, options.profile)
  return {
    kind: "check",
    target: "character-genesis",
    profile: options.profile,
    passed: passedFromChecks(checks),
    runs,
    seed,
    checks,
    result,
  }
}
