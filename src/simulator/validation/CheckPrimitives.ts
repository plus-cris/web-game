import type { CountRate } from "../scenarios/character-genesis/CharacterGenesisTypes.ts"
import type { NumericSummary } from "../stats/NumericSummary.ts"
import { CHECK_THRESHOLDS } from "./SimulationCheckTypes.ts"
import type { SimulationCheckResult } from "./SimulationCheckTypes.ts"

/**
 * 检查器共享原语（切片 4）：full-life 与 character-genesis 两套检查器
 * 共用的结构校验 helper。规则：只做结构 / 守恒 / 口径判定，
 * 不携带任何游戏规则——游戏数值一律来自生产表。
 */

export function assertPositiveSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} 必须为正安全整数，收到 ${value}`)
  }
}

export function assertNonNegativeSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} 必须为非负安全整数，收到 ${value}`)
  }
}

export function isNonNegativeSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

export function passed(id: string, expected: string, actual: string | number | boolean | null, message: string): SimulationCheckResult {
  return { id, status: "passed", expected, actual, message }
}

export function failed(id: string, expected: string, actual: string | number | boolean | null, message: string): SimulationCheckResult {
  return { id, status: "failed", expected, actual, message }
}

/** passed 只能由全部检查结果派生（Contract：调用方不得手填） */
export function passedFromChecks(checks: readonly SimulationCheckResult[]): boolean {
  return checks.every((check) => check.status === "passed")
}

export function approxEquals(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= CHECK_THRESHOLDS.rateTolerance
}

/**
 * 单条 NumericSummary 的结构合法性（切片 3 返工加固；切片 4 增域开关）：
 * - count：非负安全整数且与请求局数守恒；
 * - sum / min / max：默认必须是安全整数（NaN / Infinity / 小数一律失败，
 *   堵死「sum 微调 0.5 再同步 average」式的静默漂移）；
 *   域本身产出小数的统计（亲和度 = 权重 × 关系系数，0.5 步进）由
 *   调用方显式声明 allowFractionalValues：只要求有限数值；
 * - 字段允许的正负范围：非负量默认要求 sum、min 非负；
 *   资源终值 / 先天属性可为负（声望下限 -100、五行修正 -5..+5），
 *   调用方显式放行；
 * - average：允许小数但必须有限，且 ≈ sum / count；
 * - min ≤ average ≤ max 不变式。
 */
export function checkNumericSummary(
  summary: NumericSummary,
  expectedCount: number,
  id: string,
  label: string,
  options: {
    readonly allowNegativeValues?: boolean
    readonly allowFractionalValues?: boolean
  } = {},
): SimulationCheckResult[] {
  const results: SimulationCheckResult[] = []
  const allowNegative = options.allowNegativeValues ?? false
  const allowFractional = options.allowFractionalValues ?? false
  const magnitudeOk = allowFractional
    ? Number.isFinite(summary.sum) && Number.isFinite(summary.min) && Number.isFinite(summary.max)
    : Number.isSafeInteger(summary.sum) && Number.isSafeInteger(summary.min) && Number.isSafeInteger(summary.max)
  const magnitudeDesc = allowFractional ? "有限数值（域允许小数）" : "安全整数"
  const signDesc = allowNegative ? "（允许负值）" : "且 sum / min 非负"
  const expectedDesc = `${label}.count === ${expectedCount}、sum/min/max 为${magnitudeDesc}${signDesc}、average 有限且 = sum/count、min ≤ average ≤ max`
  const shapeOk =
    isNonNegativeSafeInteger(summary.count) &&
    summary.count === expectedCount &&
    magnitudeOk &&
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
export function checkCountRateTable(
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

/** 键集合 ⊆ allowed（动态键表只允许合法领域值；非法键与计数无关） */
export function checkKeySubset(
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

/** 外层分组键必须恰好等于期望全集（缺组 / 多组都失败，与组内是否有样本无关） */
export function checkExactGroupKeys(
  table: Readonly<Record<string, unknown>>,
  expectedKeys: readonly string[],
  id: string,
  label: string,
): SimulationCheckResult {
  const allowed = new Set<string>(expectedKeys)
  const keys = Object.keys(table)
  const missing = expectedKeys.filter((key) => !(key in table))
  const extra = keys.filter((key) => !allowed.has(key))
  const expected = `${label} 外层键恰好为全集（${expectedKeys.join("/")}）`
  if (missing.length === 0 && extra.length === 0) {
    return passed(id, expected, `键数=${keys.length}`, `${label} 外层键精确匹配`)
  }
  return failed(
    id,
    expected,
    [...(missing.length > 0 ? [`缺失 ${missing.join("/")}`] : []), ...(extra.length > 0 ? [`多出 ${extra.join("/")}`] : [])].join("; "),
    `${label} 外层键与全集不符`,
  )
}
