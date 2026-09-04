import { CULTIVATION_CONFIG } from "../../data/cultivation.ts"
import { ELEMENTS } from "../../data/reincarnation.ts"
import { RESOURCE_CONFIG } from "../../data/resources.ts"
import { TECHNIQUE_TABLE } from "../../data/techniques.ts"
import { RESOURCE_IDS } from "../../engine/resources/resource.types.ts"
import { runFullLifeSimulation } from "../cli.ts"
import {
  FULL_LIFE_DEATH_CAUSES,
  FULL_LIFE_RESOURCE_IDS,
  NO_TECHNIQUE_KEY,
} from "../scenarios/full-life/FullLifeTypes.ts"
import type { FullLifeSimulationResult } from "../scenarios/full-life/FullLifeTypes.ts"
import type { CountRate } from "../scenarios/character-genesis/CharacterGenesisTypes.ts"
import type { NumericSummary } from "../stats/NumericSummary.ts"
import {
  CHECK_PROFILE_DEFAULTS,
  type SimulationCheckProfile,
  type SimulationCheckReport,
  type SimulationCheckResult,
} from "./SimulationCheckTypes.ts"

/**
 * 结构化检查器（切片 3）：对 full-life 聚合结果执行不变式检查。
 *
 * 规则来源全部为生产表 / 公共 Contract（CULTIVATION_CONFIG、RESOURCE_CONFIG、
 * TECHNIQUE_TABLE、FULL_LIFE_* 全集），不复制任何游戏规则。
 * 检查失败 = 业务验证结果（结构化 failed），不抛异常；
 * 非法输入参数（runs/seed）在入口断言，仍走异常路径。
 */

/** 浮点比率 / 均值与精确商比较的容差（聚合器除法可能引入 1ulp 漂移） */
const RATE_TOLERANCE = 1e-9

export interface SimulationCheckOptions {
  readonly profile: SimulationCheckProfile
  readonly runs?: number
  readonly seed?: string
}

function assertPositiveSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} 必须为正安全整数，收到 ${value}`)
  }
}

function isNonNegativeSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

function passed(id: string, expected: string, actual: string | number | boolean | null, message: string): SimulationCheckResult {
  return { id, status: "passed", expected, actual, message }
}

function failed(id: string, expected: string, actual: string | number | boolean | null, message: string): SimulationCheckResult {
  return { id, status: "failed", expected, actual, message }
}

/** passed 只能从这里派生（Contract：调用方不得手填） */
export function passedFromChecks(checks: readonly SimulationCheckResult[]): boolean {
  return checks.every((check) => check.status === "passed")
}

function approxEquals(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= RATE_TOLERANCE
}

/** CULTIVATION_CONFIG 可达节点：从 entry 沿 next 走到顶点（读生产表，不复制链规则） */
function reachableRealmKeys(): ReadonlySet<string> {
  const nodesById = new Map(CULTIVATION_CONFIG.nodes.map((node) => [node.id, node]))
  const keys = new Set<string>()
  let current = nodesById.get(CULTIVATION_CONFIG.entryNodeId)
  while (current !== undefined) {
    keys.add(current.phase === null ? current.stage : `${current.stage}:${current.phase}`)
    current = current.next === null ? undefined : nodesById.get(current.next)
  }
  return keys
}

/**
 * 单条 NumericSummary 的结构合法性（切片 3 返工加固）：
 * - count：非负安全整数且与请求局数守恒；
 * - sum / min / max：必须是安全整数（NaN / Infinity / 小数一律失败，
 *   堵死「sum 微调 0.5 再同步 average」式的静默漂移）；
 * - 字段允许的正负范围：寿元 / 修为 / 突破次数等非负量默认要求
 *   sum、min 非负；资源终值可为负（声望下限 -100），调用方显式放行；
 * - average：允许小数但必须有限，且 ≈ sum / count；
 * - min ≤ average ≤ max 不变式。
 */
function checkNumericSummary(
  summary: NumericSummary,
  expectedCount: number,
  id: string,
  label: string,
  options: { readonly allowNegativeValues?: boolean } = {},
): SimulationCheckResult[] {
  const results: SimulationCheckResult[] = []
  const allowNegative = options.allowNegativeValues ?? false
  const signDesc = allowNegative ? "（允许负值）" : "且 sum / min 非负"
  const expectedDesc = `${label}.count === ${expectedCount}、sum/min/max 为安全整数${signDesc}、average 有限且 = sum/count、min ≤ average ≤ max`
  const shapeOk =
    isNonNegativeSafeInteger(summary.count) &&
    summary.count === expectedCount &&
    Number.isSafeInteger(summary.sum) &&
    Number.isSafeInteger(summary.min) &&
    Number.isSafeInteger(summary.max) &&
    summary.min <= summary.max &&
    (allowNegative || (summary.sum >= 0 && summary.min >= 0))
  const averageOk =
    Number.isFinite(summary.average) &&
    (summary.count === 0
      ? summary.average === 0
      : approxEquals(summary.average, summary.sum / summary.count) &&
        summary.min <= summary.average &&
        summary.average <= summary.max)
  if (shapeOk && averageOk) {
    results.push(passed(id, expectedDesc, `count=${summary.count}, min=${summary.min}, average=${summary.average}, max=${summary.max}`, `${label} 统计自洽`))
  } else {
    results.push(failed(id, expectedDesc, `count=${summary.count}, sum=${summary.sum}, min=${summary.min}, average=${summary.average}, max=${summary.max}`, `${label} 统计不自洽（结构或均值口径）`))
  }
  return results
}

/** CountRate 表的守恒与 rate 口径：countSum === expectedTotal、rate ≈ count/total 且 ∈ [0,1] */
function checkCountRateTable(
  table: Readonly<Record<string, CountRate>>,
  expectedTotal: number,
  id: string,
  label: string,
): SimulationCheckResult[] {
  const results: SimulationCheckResult[] = []
  let countSum = 0
  let ratesOk = true
  let countsOk = true
  const offenders: string[] = []
  for (const [key, entry] of Object.entries(table)) {
    if (!isNonNegativeSafeInteger(entry.count)) {
      countsOk = false
      offenders.push(`${key}.count=${entry.count}`)
      continue
    }
    countSum += entry.count
    const expectedRate = expectedTotal === 0 ? 0 : entry.count / expectedTotal
    if (!(entry.rate >= 0 && entry.rate <= 1) || !Number.isFinite(entry.rate) || !approxEquals(entry.rate, expectedRate)) {
      ratesOk = false
      offenders.push(`${key}.rate=${entry.rate}`)
    }
  }
  const conservationOk = countSum === expectedTotal
  if (countsOk && conservationOk && ratesOk) {
    results.push(passed(`${id}.conservation`, `${label} 计数总和 === ${expectedTotal} 且逐键 rate = count/total ∈ [0,1]`, countSum, `${label} 计数守恒，rate 口径一致`))
  } else {
    const reason = !countsOk
      ? `计数非安全整数：${offenders.join("; ")}`
      : !conservationOk
        ? `计数总和 ${countSum} ≠ ${expectedTotal}`
        : `rate 口径异常：${offenders.join("; ")}`
    results.push(failed(`${id}.conservation`, `${label} 计数总和 === ${expectedTotal} 且逐键 rate = count/total ∈ [0,1]`, countsOk ? countSum : offenders.join("; "), reason))
  }
  return results
}

/** 键集合 ⊆ allowed（动态键表只允许合法领域值） */
function checkKeySubset(
  keys: readonly string[],
  allowed: ReadonlySet<string>,
  id: string,
  label: string,
): SimulationCheckResult {
  const illegal = keys.filter((key) => !allowed.has(key))
  const expected = `${label} 键全部来自 ${[...allowed].join(" / ")}`
  if (illegal.length === 0) {
    return passed(id, expected, `键数=${keys.length}`, `${label} 键合法`)
  }
  return failed(id, expected, illegal.join("; "), `${label} 存在非法键`)
}

/** commit 档检查：聚合结构、计数守恒、资源边界、境界键合法性 */
function collectCommitChecks(result: FullLifeSimulationResult, expectedRuns: number): SimulationCheckResult[] {
  const checks: SimulationCheckResult[] = []

  if (isNonNegativeSafeInteger(result.total) && result.total === expectedRuns) {
    checks.push(passed("total", `result.total === ${expectedRuns}`, result.total, "总局数与请求一致"))
  } else {
    checks.push(failed("total", `result.total === ${expectedRuns}`, result.total, "总局数与请求不符"))
  }

  for (const [field, label] of [
    ["naturalLifespan", "寿元"],
    ["deathAge", "死亡年龄"],
    ["finalExp", "最终修为"],
    ["stageBreakthroughs", "大境界突破次数"],
    ["phaseBreakthroughs", "小阶段突破次数"],
  ] as const) {
    checks.push(...checkNumericSummary(result[field], expectedRuns, `summary.${field}`, label))
  }

  checks.push(...checkCountRateTable(result.deathCause, expectedRuns, "deathCause", "死因"))
  checks.push(
    checkKeySubset(Object.keys(result.deathCause), new Set<string>(FULL_LIFE_DEATH_CAUSES), "deathCause.keys", "死因键"),
  )

  checks.push(...checkCountRateTable(result.finalRealm, expectedRuns, "finalRealm", "最终境界"))
  checks.push(checkKeySubset(Object.keys(result.finalRealm), reachableRealmKeys(), "finalRealm.keys", "境界键"))

  checks.push(...checkCountRateTable(result.finalTechnique, expectedRuns, "finalTechnique", "最终功法"))
  const techniqueKeys = new Set<string>(TECHNIQUE_TABLE.techniques.map((technique) => technique.id))
  techniqueKeys.add(NO_TECHNIQUE_KEY)
  checks.push(checkKeySubset(Object.keys(result.finalTechnique), techniqueKeys, "finalTechnique.keys", "功法键"))

  const resourceKeys = Object.keys(result.resources)
  const resourceKeysOk =
    resourceKeys.length === RESOURCE_IDS.length && RESOURCE_IDS.every((id) => id in result.resources)
  if (resourceKeysOk) {
    checks.push(passed("resources.keys", `资源键与 Resource Contract 一致（${RESOURCE_IDS.join("/")}）`, `键数=${resourceKeys.length}`, "资源键完备"))
  } else {
    checks.push(failed("resources.keys", `资源键与 Resource Contract 一致（${RESOURCE_IDS.join("/")}）`, resourceKeys.join("; "), "资源键集合不符"))
  }
  for (const id of FULL_LIFE_RESOURCE_IDS) {
    const summary = result.resources[id]
    if (summary === undefined) {
      checks.push(failed(`resources.${id}`, "每项资源有统计且落在配置上下限内", null, `资源 ${id} 缺统计`))
      continue
    }
    const definition = RESOURCE_CONFIG[id]
    const upper = definition.max === null ? Number.POSITIVE_INFINITY : definition.max
    const withinBounds = summary.min >= definition.min && summary.max <= upper
    const structure = checkNumericSummary(summary, expectedRuns, `resources.${id}`, `资源 ${id}`, {
      allowNegativeValues: true,
    })
    if (structure.length === 1 && structure[0] !== undefined) {
      const base = structure[0]
      if (base.status === "passed" && withinBounds) {
        checks.push(base)
      } else {
        checks.push(
          failed(
            `resources.${id}`,
            `count === ${expectedRuns}、min ≥ ${definition.min}、max ≤ ${definition.max === null ? "∞" : definition.max}、统计自洽`,
            `count=${summary.count}, min=${summary.min}, max=${summary.max}`,
            base.status === "failed" ? base.message : `资源 ${id} 越界`,
          ),
        )
      }
    }
  }

  for (const [field, label] of [
    ["eventTotals", "事件计数"],
    ["outcomeTotals", "Outcome 计数"],
  ] as const) {
    const entries = Object.entries(result[field])
    const bad = entries.filter(([, count]) => !isNonNegativeSafeInteger(count))
    if (bad.length === 0) {
      checks.push(passed(`${field}.counts`, `${label}全部为非负安全整数`, `键数=${entries.length}`, `${label}合法`))
    } else {
      checks.push(failed(`${field}.counts`, `${label}全部为非负安全整数`, bad.map(([key, count]) => `${key}=${count}`).join("; "), `${label}存在非法值`))
    }
  }

  return checks
}

/** 外层分组键必须恰好等于 ELEMENTS（缺组 / 多组都失败，与组内是否有样本无关） */
function checkExactElementGroups(
  table: Readonly<Record<string, unknown>>,
  id: string,
  label: string,
): SimulationCheckResult {
  const elementSet: ReadonlySet<string> = new Set<string>(ELEMENTS)
  const keys = Object.keys(table)
  const missing = ELEMENTS.filter((element) => !(element in table))
  const extra = keys.filter((key) => !elementSet.has(key))
  const expected = `${label} 外层键恰好为五行全集（${ELEMENTS.join("/")}）`
  if (missing.length === 0 && extra.length === 0) {
    return passed(id, expected, `键数=${keys.length}`, `${label} 外层键精确匹配五行`)
  }
  return failed(
    id,
    expected,
    [...(missing.length > 0 ? [`缺失 ${missing.join("/")}`] : []), ...(extra.length > 0 ? [`多出 ${extra.join("/")}`] : [])].join("; "),
    `${label} 外层键与五行全集不符`,
  )
}

/** balance 档追加：跨维度聚合一致性（commit 的超集） */
function collectBalanceChecks(result: FullLifeSimulationResult, expectedRuns: number): SimulationCheckResult[] {
  const checks: SimulationCheckResult[] = []
  const realmKeys = reachableRealmKeys()

  // realmByElement：外层键精确 = 五行；内层境界键 ⊆ 可达节点（count=0 也失败）；组内守恒
  checks.push(checkExactElementGroups(result.realmByElement, "realmByElement.groups", "主灵根 × 境界交叉表"))

  const illegalRealmOffenders: string[] = []
  for (const element of ELEMENTS) {
    const group = result.realmByElement[element]
    if (group === undefined) {
      continue // 缺组已由 realmByElement.groups 报告
    }
    for (const realm of Object.keys(group)) {
      if (!realmKeys.has(realm)) {
        illegalRealmOffenders.push(`${element}/${realm}`)
      }
    }
  }
  if (illegalRealmOffenders.length === 0) {
    checks.push(passed("realmByElement.keys", "组内境界键全部来自可达节点（与 count 无关）", "全部合法", "主灵根 × 境界交叉表境界键合法"))
  } else {
    checks.push(failed("realmByElement.keys", "组内境界键全部来自可达节点（与 count 无关）", illegalRealmOffenders.join("; "), "组内存在非法境界键"))
  }

  let realmByElementTotal = 0
  let groupRatesOk = true
  const offenders: string[] = []
  for (const element of ELEMENTS) {
    const group = result.realmByElement[element]
    if (group === undefined) {
      continue
    }
    let groupTotal = 0
    for (const [realm, entry] of Object.entries(group)) {
      if (!isNonNegativeSafeInteger(entry.count)) {
        groupRatesOk = false
        offenders.push(`${element}/${realm}.count=${entry.count}`)
        continue
      }
      groupTotal += entry.count
    }
    realmByElementTotal += groupTotal
    for (const [realm, entry] of Object.entries(group)) {
      const expectedRate = groupTotal === 0 ? 0 : entry.count / groupTotal
      if (!(entry.rate >= 0 && entry.rate <= 1) || !Number.isFinite(entry.rate) || !approxEquals(entry.rate, expectedRate)) {
        groupRatesOk = false
        offenders.push(`${element}/${realm}.rate=${entry.rate}`)
      }
    }
  }
  if (realmByElementTotal === expectedRuns && groupRatesOk) {
    checks.push(passed("realmByElement.conservation", `五组计数总和 === ${expectedRuns}、组内 rate = count/组人数`, realmByElementTotal, "主灵根 × 境界交叉表守恒"))
  } else {
    checks.push(failed("realmByElement.conservation", `五组计数总和 === ${expectedRuns}、组内 rate = count/组人数`, realmByElementTotal, realmByElementTotal !== expectedRuns ? `计数总和 ${realmByElementTotal} ≠ ${expectedRuns}` : offenders.join("; ")))
  }

  // techniqueByMainRoot：外层键精确 = 五行；内层功法键只能是本灵根映射功法或 NO_TECHNIQUE_KEY
  // （count=0 也失败）；计数非负安全整数；与 finalTechnique 逐键交叉
  checks.push(checkExactElementGroups(result.techniqueByMainRoot, "techniqueByMainRoot.groups", "主灵根 → 功法交叉表"))

  const techniqueTotals = new Map<string, number>()
  const mappingOffenders: string[] = []
  for (const element of ELEMENTS) {
    const group = result.techniqueByMainRoot[element]
    if (group === undefined) {
      continue // 缺组已由 techniqueByMainRoot.groups 报告
    }
    for (const [techniqueId, count] of Object.entries(group)) {
      if (techniqueId !== NO_TECHNIQUE_KEY && techniqueId !== TECHNIQUE_TABLE.mainRootTechniqueByElement[element]) {
        mappingOffenders.push(`${element} → ${techniqueId}`)
        continue
      }
      if (!isNonNegativeSafeInteger(count)) {
        mappingOffenders.push(`${element}/${techniqueId}=${count}`)
        continue
      }
      techniqueTotals.set(techniqueId, (techniqueTotals.get(techniqueId) ?? 0) + count)
    }
  }
  if (mappingOffenders.length === 0) {
    checks.push(passed("techniqueByMainRoot.keys", "内层功法键仅为本灵根映射功法或无功法（与 count 无关），计数非负安全整数", `键数=${techniqueTotals.size}`, "功法交叉键与计数合法"))
  } else {
    checks.push(failed("techniqueByMainRoot.keys", "内层功法键仅为本灵根映射功法或无功法（与 count 无关），计数非负安全整数", mappingOffenders.join("; "), "功法交叉键或计数非法"))
  }

  let crossOk = true
  const crossOffenders: string[] = []
  for (const [techniqueId, total] of techniqueTotals) {
    const finalCount = result.finalTechnique[techniqueId]?.count
    if (finalCount !== total) {
      crossOk = false
      crossOffenders.push(`${techniqueId}: 交叉 ${total} vs finalTechnique ${String(finalCount)}`)
    }
  }
  for (const [techniqueId, entry] of Object.entries(result.finalTechnique)) {
    if (!techniqueTotals.has(techniqueId) && entry.count > 0) {
      crossOk = false
      crossOffenders.push(`${techniqueId}: finalTechnique ${entry.count} 无交叉来源`)
    }
  }
  if (crossOk) {
    checks.push(passed("techniqueByMainRoot.consistency", "techniqueByMainRoot 与 finalTechnique 逐功法一致", `键数=${techniqueTotals.size}`, "功法交叉维度一致"))
  } else {
    checks.push(failed("techniqueByMainRoot.consistency", "techniqueByMainRoot 与 finalTechnique 逐功法一致", crossOffenders.join("; "), "功法交叉维度不一致"))
  }

  // finalExpByTechnique：键 ⊆ 功法表 ∪ 无功法（runs=0 也失败）；runs/totalExp 非负安全整数；
  // averageExp = totalExp/runs；总和守恒；与 finalTechnique 逐键局数一致
  const legalTechniqueKeys = new Set<string>(TECHNIQUE_TABLE.techniques.map((technique) => technique.id))
  legalTechniqueKeys.add(NO_TECHNIQUE_KEY)
  const illegalExpKeys = Object.keys(result.finalExpByTechnique).filter((key) => !legalTechniqueKeys.has(key))
  if (illegalExpKeys.length === 0) {
    checks.push(passed("finalExpByTechnique.keys", "功法修为分组键全部来自功法表或无功法（与 runs 无关）", `键数=${Object.keys(result.finalExpByTechnique).length}`, "功法修为分组键合法"))
  } else {
    checks.push(failed("finalExpByTechnique.keys", "功法修为分组键全部来自功法表或无功法（与 runs 无关）", illegalExpKeys.join("; "), "功法修为分组存在非法键"))
  }

  let runsSum = 0
  let expSum = 0
  let expShapeOk = true
  let expCrossOk = true
  const expOffenders: string[] = []
  for (const [techniqueId, entry] of Object.entries(result.finalExpByTechnique)) {
    const runsOk = isNonNegativeSafeInteger(entry.runs)
    const totalExpOk = isNonNegativeSafeInteger(entry.totalExp)
    const averageOk =
      Number.isFinite(entry.averageExp) &&
      approxEquals(entry.averageExp, entry.runs === 0 ? 0 : entry.totalExp / entry.runs)
    if (!(runsOk && totalExpOk && averageOk)) {
      expShapeOk = false
      expOffenders.push(`${techniqueId}: runs=${entry.runs}, totalExp=${entry.totalExp}, averageExp=${entry.averageExp}`)
    }
    const finalCount = result.finalTechnique[techniqueId]?.count
    if (finalCount === undefined || !runsOk || finalCount !== entry.runs) {
      expCrossOk = false
      expOffenders.push(`${techniqueId}: runs=${entry.runs} vs finalTechnique.count=${String(finalCount)}`)
    }
    if (runsOk) {
      runsSum += entry.runs
    }
    if (totalExpOk) {
      expSum += entry.totalExp
    }
  }
  // 反向：finalTechnique 中的键必须有对应的修为分组行（且局数一致，正向已校验数值）
  for (const [techniqueId, entry] of Object.entries(result.finalTechnique)) {
    if (!(techniqueId in result.finalExpByTechnique)) {
      expCrossOk = false
      expOffenders.push(`${techniqueId}: finalTechnique.count=${entry.count} 无修为分组行`)
    }
  }
  const expTotalOk = expSum === result.finalExp.sum
  if (runsSum === expectedRuns && expTotalOk && expShapeOk && expCrossOk) {
    checks.push(passed("finalExpByTechnique.consistency", `runs 总和 === ${expectedRuns}、totalExp 总和 === finalExp.sum、averageExp = totalExp/runs、与 finalTechnique 逐键局数一致`, `runsSum=${runsSum}, expSum=${expSum}`, "功法分组修为统计一致"))
  } else {
    checks.push(failed("finalExpByTechnique.consistency", `runs 总和 === ${expectedRuns}、totalExp 总和 === finalExp.sum、averageExp = totalExp/runs、与 finalTechnique 逐键局数一致`, `runsSum=${runsSum}, expSum=${expSum}, finalExp.sum=${result.finalExp.sum}${expOffenders.length > 0 ? `; ${expOffenders.join("; ")}` : ""}`, "功法分组修为统计不一致"))
  }

  // Outcome 次数不超过对应事件触发次数（键形如 "eventId:outcomeId"，ASCII 冒号）
  let outcomeBoundOk = true
  const outcomeOffenders: string[] = []
  for (const [compositeKey, count] of Object.entries(result.outcomeTotals)) {
    const separatorIndex = compositeKey.indexOf(":")
    if (separatorIndex <= 0) {
      outcomeBoundOk = false
      outcomeOffenders.push(`非法复合键 ${compositeKey}`)
      continue
    }
    const eventId = compositeKey.slice(0, separatorIndex)
    const eventCount = result.eventTotals[eventId] ?? 0
    if (count > eventCount) {
      outcomeBoundOk = false
      outcomeOffenders.push(`${compositeKey}=${count} > ${eventId}=${eventCount}`)
    }
  }
  if (outcomeBoundOk) {
    checks.push(passed("outcomeTotals.bounded", "每条 Outcome 计数 ≤ 对应事件触发次数", `键数=${Object.keys(result.outcomeTotals).length}`, "Outcome 计数被事件计数上界约束"))
  } else {
    checks.push(failed("outcomeTotals.bounded", "每条 Outcome 计数 ≤ 对应事件触发次数", outcomeOffenders.join("; "), "Outcome 计数超过事件触发次数"))
  }

  return checks
}

/**
 * 对既有聚合结果执行检查（纯函数）：人工构造的不合法聚合会得到
 * 结构化 failed checks，而不是异常。测试用它覆盖失败路径。
 */
export function checkFullLifeResult(
  result: FullLifeSimulationResult,
  expectedRuns: number,
  profile: SimulationCheckProfile,
): readonly SimulationCheckResult[] {
  const checks = collectCommitChecks(result, expectedRuns)
  if (profile === "balance") {
    checks.push(...collectBalanceChecks(result, expectedRuns))
  }
  return checks
}

/** 跑一次 full-life 模拟并生成检查报告：passed 由全部 checks 派生 */
export function runSimulationCheck(options: SimulationCheckOptions): SimulationCheckReport {
  const defaults = CHECK_PROFILE_DEFAULTS[options.profile]
  const runs = options.runs ?? defaults.runs
  const seed = options.seed ?? defaults.seed
  assertPositiveSafeInteger(runs, "runs")

  const { result } = runFullLifeSimulation({ runs, seed })
  const checks = checkFullLifeResult(result, runs, options.profile)
  return {
    kind: "check",
    profile: options.profile,
    passed: passedFromChecks(checks),
    runs,
    seed,
    checks,
    result,
  }
}
