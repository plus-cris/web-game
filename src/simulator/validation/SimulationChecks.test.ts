import { describe, expect, it } from "vitest"
import type { Element } from "../../modules/character/index.ts"
import { runFullLifeSimulation } from "../cli.ts"
import type { FullLifeSimulationResult } from "../scenarios/full-life/FullLifeTypes.ts"
import { NO_TECHNIQUE_KEY } from "../scenarios/full-life/FullLifeTypes.ts"
import {
  CHECK_PROFILE_DEFAULTS,
  type SimulationCheckReport,
} from "./SimulationCheckTypes.ts"
import {
  checkFullLifeResult,
  passedFromChecks,
  runSimulationCheck,
} from "./SimulationChecks.ts"

/** 深拷贝底样：小规模真实聚合（3 局），失败注入在副本上进行 */
function baselineResult(): FullLifeSimulationResult {
  return runFullLifeSimulation({ runs: 3, seed: "check-fixture" }).result
}

function failedIds(checks: readonly { id: string; status: string }[]): string[] {
  return checks.filter((check) => check.status === "failed").map((check) => check.id)
}

describe("checkFullLifeResult（纯检查器）", () => {
  it("真实小规模聚合在 commit 与 balance 档全部通过", () => {
    const result = baselineResult()
    for (const profile of ["commit", "balance"] as const) {
      const checks = checkFullLifeResult(result, 3, profile)
      expect(failedIds(checks)).toEqual([])
      expect(passedFromChecks(checks)).toBe(true)
    }
  })

  it("balance 档检查是 commit 档的超集", () => {
    const result = baselineResult()
    const commitIds = new Set(checkFullLifeResult(result, 3, "commit").map((check) => check.id))
    const balanceIds = checkFullLifeResult(result, 3, "balance").map((check) => check.id)
    expect(balanceIds.length).toBeGreaterThan(commitIds.size)
    for (const id of commitIds) {
      expect(balanceIds).toContain(id)
    }
  })

  it("total 不守恒 ⇒ total failed，不抛异常", () => {
    const result = baselineResult()
    const checks = checkFullLifeResult({ ...result, total: result.total + 1 }, 3, "commit")
    expect(failedIds(checks)).toContain("total")
    expect(passedFromChecks(checks)).toBe(false)
  })

  it("sum 出现小数（同步修正 average）⇒ summary.finalExp failed（安全整数防线）", () => {
    const result = baselineResult()
    const sum = result.finalExp.sum + 0.5
    const tampered: FullLifeSimulationResult = {
      ...result,
      finalExp: { ...result.finalExp, sum, average: sum / result.finalExp.count },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("summary.finalExp")
  })

  it("sum / min 出现 NaN 或 Infinity ⇒ 对应 summary 继续失败", () => {
    const result = baselineResult()
    const cases: ReadonlyArray<readonly [sum: number, min: number]> = [
      [Number.NaN, result.finalExp.min],
      [Number.POSITIVE_INFINITY, result.finalExp.min],
      [result.finalExp.sum, Number.NEGATIVE_INFINITY],
    ]
    for (const [sum, min] of cases) {
      const tampered: FullLifeSimulationResult = {
        ...result,
        finalExp: { ...result.finalExp, sum, min },
      }
      expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("summary.finalExp")
    }
  })

  it("非负字段的 min / sum 为负 ⇒ summary failed（字段正负范围）", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      stageBreakthroughs: { ...result.stageBreakthroughs, min: -1 },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("summary.stageBreakthroughs")
  })

  it("NumericSummary count 不守恒 / 均值越界 ⇒ 对应 summary failed", () => {
    const result = baselineResult()
    const tamperedCount: FullLifeSimulationResult = {
      ...result,
      finalExp: { ...result.finalExp, count: result.finalExp.count - 1 },
    }
    expect(failedIds(checkFullLifeResult(tamperedCount, 3, "commit"))).toContain("summary.finalExp")

    const tamperedAverage: FullLifeSimulationResult = {
      ...result,
      deathAge: { ...result.deathAge, average: result.deathAge.max + 1 },
    }
    expect(failedIds(checkFullLifeResult(tamperedAverage, 3, "commit"))).toContain("summary.deathAge")
  })

  it("deathCause 计数总和不等 / 非法死因键 ⇒ 对应检查 failed", () => {
    const result = baselineResult()
    const 寿尽 = result.deathCause["寿尽"]
    if (寿尽 === undefined) {
      throw new Error("测试前提：3 局聚合必含死因 寿尽")
    }
    const tampered: FullLifeSimulationResult = {
      ...result,
      deathCause: { ...result.deathCause, 寿尽: { count: 寿尽.count - 1, rate: 寿尽.rate } },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("deathCause.conservation")

    // 人工注入一个未来死因键：结构化跨运行时边界（Object.assign 语义）建模，
    // 不经 as 断言——与"存档数据出现未知键"的真实场景同形
    const illegalKey: FullLifeSimulationResult = {
      ...result,
      deathCause: Object.assign({}, result.deathCause, { 未知死因: { count: 0, rate: 0 } }),
    }
    expect(failedIds(checkFullLifeResult(illegalKey, 3, "commit"))).toContain("deathCause.keys")
  })

  it("rate 口径错误 ⇒ CountRate 表 failed（不因 count 守恒而漏报）", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      finalTechnique: { ...result.finalTechnique, [NO_TECHNIQUE_KEY]: { count: 0, rate: 0.5 } },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("finalTechnique.conservation")
  })

  it("finalRealm 非可达境界键 ⇒ finalRealm.keys failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      finalRealm: { ...result.finalRealm, "化神:初期": { count: 0, rate: 0 } },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("finalRealm.keys")
  })

  it("finalTechnique 含功法表外的 ID ⇒ finalTechnique.keys failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      finalTechnique: { ...result.finalTechnique, 太上忘情录: { count: 0, rate: 0 } },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("finalTechnique.keys")
  })

  it("资源统计越界（越过 RESOURCE_CONFIG 上下限）⇒ resources.<id> failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      resources: { ...result.resources, 气血: { ...result.resources["气血"], min: -1 } },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("resources.气血")

    const tamperedMax: FullLifeSimulationResult = {
      ...result,
      resources: { ...result.resources, 声望: { ...result.resources["声望"], max: 101 } },
    }
    expect(failedIds(checkFullLifeResult(tamperedMax, 3, "commit"))).toContain("resources.声望")
  })

  it("资源键缺失 Resource Contract 键 ⇒ resources.keys failed", () => {
    const result = baselineResult()
    const { 真气, ...withoutQi } = result.resources
    expect(真气).toBeDefined()
    const tampered = { ...result, resources: withoutQi } as FullLifeSimulationResult
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("resources.keys")
  })

  it("eventTotals 出现负数 / 非整数 ⇒ eventTotals.counts failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      eventTotals: { ...result.eventTotals, 平淡的一天: -1 },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("eventTotals.counts")
  })

  it("balance：techniqueByMainRoot 功法映射错位 ⇒ keys failed（结构键检查，与 count 无关）", () => {
    const result = baselineResult()
    // 木行组出现火行功法（映射错位）
    const tampered: FullLifeSimulationResult = {
      ...result,
      techniqueByMainRoot: {
        ...result.techniqueByMainRoot,
        木: { ...result.techniqueByMainRoot["木"], 赤炎吐纳法: 1 },
      },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("techniqueByMainRoot.keys")
    // 同一破坏在 commit 档不报（该检查属于 balance 超集）
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).not.toContain("techniqueByMainRoot.keys")
  })

  it("balance：finalExpByTechnique totalExp 出现小数（同步修正 averageExp）⇒ consistency failed", () => {
    const result = baselineResult()
    // 动态取一行既有分组（3 局小样本不保证含无功法行）
    const techniqueId = Object.keys(result.finalExpByTechnique)[0]
    if (techniqueId === undefined) {
      throw new Error("测试前提：3 局聚合至少含一个功法修为分组")
    }
    const entry = result.finalExpByTechnique[techniqueId]
    if (entry === undefined) {
      throw new Error("测试前提：分组行存在")
    }
    const totalExp = entry.totalExp + 0.5
    const tampered: FullLifeSimulationResult = {
      ...result,
      finalExpByTechnique: {
        ...result.finalExpByTechnique,
        [techniqueId]: { ...entry, totalExp, averageExp: totalExp / entry.runs },
      },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("finalExpByTechnique.consistency")
  })

  it("balance：finalExpByTechnique runs 总和不守恒 ⇒ consistency failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      finalExpByTechnique: {
        ...result.finalExpByTechnique,
        [NO_TECHNIQUE_KEY]: { runs: 99, totalExp: 0, averageExp: 0 },
      },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("finalExpByTechnique.consistency")
  })

  it("balance：Outcome 计数超过事件触发次数 ⇒ outcomeTotals.bounded failed", () => {
    const result = baselineResult()
    const eventCount = result.eventTotals["杂役磨砺"] ?? 0
    const tampered: FullLifeSimulationResult = {
      ...result,
      outcomeTotals: { ...result.outcomeTotals, "杂役磨砺:坚持磨炼": eventCount + 1 },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("outcomeTotals.bounded")
  })

  it("balance：techniqueByMainRoot 删除一个当前为空的五行分组 ⇒ groups failed", () => {
    const result = baselineResult()
    // 3 局小样本五行最多 3 组有样本：找一个空组删除（结构缺失与组内容无关）
    const emptyElement = Object.keys(result.techniqueByMainRoot).find(
      (key) => Object.keys(result.techniqueByMainRoot[key as Element]).length === 0,
    ) as Element | undefined
    if (emptyElement === undefined) {
      throw new Error("测试前提：3 局样本存在空的主灵根功法分组")
    }
    const techniqueByMainRoot = { ...result.techniqueByMainRoot }
    delete techniqueByMainRoot[emptyElement]
    const tampered: FullLifeSimulationResult = { ...result, techniqueByMainRoot }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("techniqueByMainRoot.groups")
    // commit 档不涉及该检查
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).not.toContain("techniqueByMainRoot.groups")
  })

  it("balance：techniqueByMainRoot / realmByElement 多出额外外层五行键 ⇒ groups failed", () => {
    const result = baselineResult()
    const extraTechnique = {
      ...result,
      techniqueByMainRoot: Object.assign({}, result.techniqueByMainRoot, { 雷: {} }),
    } as FullLifeSimulationResult
    expect(failedIds(checkFullLifeResult(extraTechnique, 3, "balance"))).toContain("techniqueByMainRoot.groups")

    const extraRealm = {
      ...result,
      realmByElement: Object.assign({}, result.realmByElement, { 雷: {} }),
    } as FullLifeSimulationResult
    expect(failedIds(checkFullLifeResult(extraRealm, 3, "balance"))).toContain("realmByElement.groups")
  })

  it("balance：techniqueByMainRoot 非法功法键 count=0 也失败", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      techniqueByMainRoot: {
        ...result.techniqueByMainRoot,
        木: { ...result.techniqueByMainRoot["木"], 赤炎吐纳法: 0 },
      },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("techniqueByMainRoot.keys")
  })

  it("balance：realmByElement 组内出现非可达境界键（count=0 / rate=0）⇒ keys failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      realmByElement: {
        ...result.realmByElement,
        木: { ...result.realmByElement["木"], "化神:初期": { count: 0, rate: 0 } },
      },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("realmByElement.keys")
    // 守恒与 commit 档不受影响（count=0 不进任何总量）
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).not.toContain("realmByElement.conservation")
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).not.toContain("realmByElement.keys")
  })

  it("balance：finalExpByTechnique 出现功法表外键（runs=0 / totalExp=0）⇒ keys failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      finalExpByTechnique: {
        ...result.finalExpByTechnique,
        太上忘情录: { runs: 0, totalExp: 0, averageExp: 0 },
      },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("finalExpByTechnique.keys")
    // commit 档不涉及该检查
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).not.toContain("finalExpByTechnique.keys")
  })

  it("balance：finalExpByTechnique 与 finalTechnique 逐键局数不一致 ⇒ consistency failed", () => {
    const result = baselineResult()
    const techniqueId = Object.keys(result.finalExpByTechnique)[0]
    if (techniqueId === undefined) {
      throw new Error("测试前提：3 局聚合至少含一个功法修为分组")
    }
    const entry = result.finalExpByTechnique[techniqueId]
    if (entry === undefined) {
      throw new Error("测试前提：分组行存在")
    }
    // 只改分组 runs（总和也被改坏，但逐键交叉应独立抓到）
    const tampered: FullLifeSimulationResult = {
      ...result,
      finalExpByTechnique: {
        ...result.finalExpByTechnique,
        [techniqueId]: { ...entry, runs: entry.runs, totalExp: entry.totalExp, averageExp: entry.averageExp },
      },
      finalTechnique: {
        ...result.finalTechnique,
        [techniqueId]: { count: entry.runs + 1, rate: (entry.runs + 1) / 3 },
      },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("finalExpByTechnique.consistency")
  })

  it("balance：realmByElement 五组计数总和不守恒 ⇒ conservation failed", () => {
    const result = baselineResult()
    // 动态取一个非空主灵根组（3 局小样本五行最多 3 组非空）
    const elements = Object.keys(result.realmByElement) as Element[]
    const element = elements.find(
      (key) => Object.keys(result.realmByElement[key]).length > 0,
    )
    if (element === undefined) {
      throw new Error("测试前提：存在非空主灵根组")
    }
    const group = result.realmByElement[element]
    const firstKey = Object.keys(group)[0]
    if (firstKey === undefined) {
      throw new Error("测试前提：组内存在境界键")
    }
    const firstEntry = group[firstKey]
    if (firstEntry === undefined) {
      throw new Error("测试前提：组内存在境界统计")
    }
    const tampered: FullLifeSimulationResult = {
      ...result,
      realmByElement: {
        ...result.realmByElement,
        [element]: { ...group, [firstKey]: { count: firstEntry.count + 1, rate: 0 } },
      },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "balance"))).toContain("realmByElement.conservation")
  })
})

describe("runSimulationCheck（报告生成）", () => {
  it("真实小规模运行：全部通过、passed 派生为 true、字段齐全", () => {
    const report = runSimulationCheck({ target: "full-life", profile: "commit", runs: 3, seed: "check-report" })
    expect(report.kind).toBe("check")
    expect(report.target).toBe("full-life")
    expect(report.profile).toBe("commit")
    expect(report.runs).toBe(3)
    expect(report.seed).toBe("check-report")
    expect(report.checks.length).toBeGreaterThan(0)
    expect(report.passed).toBe(passedFromChecks(report.checks))
    expect(report.passed).toBe(true)
  })

  it("commit / balance 档位默认值集中在 CHECK_PROFILE_DEFAULTS（按 target 分层）", () => {
    expect(CHECK_PROFILE_DEFAULTS["full-life"].commit.runs).toBe(200)
    expect(CHECK_PROFILE_DEFAULTS["full-life"].balance.runs).toBe(10_000)
    expect(typeof CHECK_PROFILE_DEFAULTS["full-life"].commit.seed).toBe("string")
    expect(typeof CHECK_PROFILE_DEFAULTS["full-life"].balance.seed).toBe("string")
  })

  it("未传 runs/seed 时使用档位默认值", () => {
    const report = runSimulationCheck({ target: "full-life", profile: "commit" })
    expect(report.runs).toBe(CHECK_PROFILE_DEFAULTS["full-life"].commit.runs)
    expect(report.seed).toBe(CHECK_PROFILE_DEFAULTS["full-life"].commit.seed)
    expect(report.passed).toBe(true)
  })

  it("非法 runs 抛 RangeError（参数错误走异常路径，不是 failed check）", () => {
    expect(() => runSimulationCheck({ target: "full-life", profile: "commit", runs: 0 })).toThrow(RangeError)
    expect(() => runSimulationCheck({ target: "full-life", profile: "balance", runs: 1.5 })).toThrow(RangeError)
  })

  it("同 target + 同 profile + 同 runs + 同 seed ⇒ 完全相同的报告（确定性 Contract）", () => {
    const options = { target: "full-life" as const, profile: "commit" as const, runs: 3, seed: "check-determinism" }
    const a = runSimulationCheck(options)
    const b = runSimulationCheck(options)
    expect(a).toEqual(b)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it("balance 档小规模运行同样全通过（检查器对真实数据零误报）", () => {
    const report = runSimulationCheck({ target: "full-life", profile: "balance", runs: 3, seed: "check-balance-small" })
    expect(report.passed).toBe(true)
    const commitCount = runSimulationCheck({ target: "full-life", profile: "commit", runs: 3, seed: "check-balance-small" }).checks.length
    expect(report.checks.length).toBeGreaterThan(commitCount)
  })

  it("报告可稳定 JSON 序列化（纯数据）", () => {
    const report = runSimulationCheck({ target: "full-life", profile: "commit", runs: 3, seed: "check-json" })
    expect(() => JSON.stringify(report)).not.toThrow()
    const restored = JSON.parse(JSON.stringify(report)) as SimulationCheckReport
    expect(restored.passed).toBe(true)
    expect(restored.checks.length).toBe(report.checks.length)
  })
})

describe("checkFullLifeResult（切片 4 新增：事件键合法性 / 资源守恒）", () => {
  it("eventTotals 非法键即使 count=0 ⇒ eventTotals.keys failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      eventTotals: { ...result.eventTotals, "no.such_event": 0 },
    }
    const failed = failedIds(checkFullLifeResult(tampered, 3, "commit"))
    expect(failed).toContain("eventTotals.keys")
    // 计数值本身合法，不连带误报
    expect(failed).not.toContain("eventTotals.counts")
  })

  it("outcomeTotals 非法复合键即使 count=0 ⇒ outcomeTotals.keys failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      outcomeTotals: { ...result.outcomeTotals, "no.such_event:bad_outcome": 0 },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("outcomeTotals.keys")
  })

  it("资源守恒出现违规 ⇒ resourceConservation failed（含首条定位信息）", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      resourceConservation: {
        checkedRuns: 3,
        violationCount: 1,
        violations: [
          { runIndex: 1, resource: "气血", eventIndex: 0, reason: "balance", detail: "注入违规" },
        ],
      },
    }
    const checks = checkFullLifeResult(tampered, 3, "commit")
    const failed = failedIds(checks)
    expect(failed).toContain("resourceConservation")
    const failedCheck = checks.find((check) => check.id === "resourceConservation")
    if (failedCheck === undefined) {
      throw new Error("测试前提：resourceConservation 检查存在")
    }
    expect(failedCheck.actual).toContain("run1")
  })

  it("checkedRuns 不守恒 ⇒ resourceConservation failed", () => {
    const result = baselineResult()
    const tampered: FullLifeSimulationResult = {
      ...result,
      resourceConservation: { checkedRuns: 2, violationCount: 0, violations: [] },
    }
    expect(failedIds(checkFullLifeResult(tampered, 3, "commit"))).toContain("resourceConservation")
  })

  it("真实数据下事件键与资源守恒检查通过（零误报）", () => {
    const result = baselineResult()
    const ids = checkFullLifeResult(result, 3, "commit").map((check) => check.id)
    for (const id of ["eventTotals.keys", "outcomeTotals.keys", "resourceConservation"]) {
      expect(ids).toContain(id)
    }
    expect(failedIds(checkFullLifeResult(result, 3, "commit"))).toEqual([])
  })
})
