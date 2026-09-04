import { describe, expect, it } from "vitest"
import { runCharacterGenesisSimulation } from "../cli.ts"
import type { CharacterGenesisSimulationResult } from "../scenarios/character-genesis/CharacterGenesisTypes.ts"
import { CHECK_PROFILE_DEFAULTS } from "./SimulationCheckTypes.ts"
import {
  checkCharacterGenesisResult,
  runCharacterGenesisCheck,
} from "./CharacterGenesisChecks.ts"

/**
 * character-genesis 检查器测试（切片 4）。
 * 正常路径用小规模真实模拟（结构 / 守恒 / 口径层）；balance 分布
 * 统计的失败路径用人工篡改聚合覆盖——不在 Vitest 里重跑十万局。
 */

function baselineResult(runs = 300): CharacterGenesisSimulationResult {
  return runCharacterGenesisSimulation({ runs, seed: "genesis-check-fixture" }).result
}

function failedIds(checks: readonly { id: string; status: string }[]): string[] {
  return checks.filter((check) => check.status === "failed").map((check) => check.id)
}

describe("checkCharacterGenesisResult（纯检查器）", () => {
  it("真实小规模聚合在 commit 档全部通过（结构 / 守恒 / 口径层）", () => {
    const result = baselineResult()
    expect(failedIds(checkCharacterGenesisResult(result, 300, "commit"))).toEqual([])
  })

  it("balance 档检查是 commit 档的超集（追加四项分布检查）", () => {
    const result = baselineResult()
    const commitIds = new Set(
      checkCharacterGenesisResult(result, 300, "commit").map((check) => check.id),
    )
    const balanceIds = checkCharacterGenesisResult(result, 300, "balance").map(
      (check) => check.id,
    )
    expect(balanceIds.length).toBeGreaterThan(commitIds.size)
    for (const id of commitIds) {
      expect(balanceIds).toContain(id)
    }
    // 小样本下分布检查仅存在、不要求通过（20%±0.01 需十万局样本量）
    for (const id of ["mainRoot.distribution", "branchElement.distribution", "affinity.average", "attributes.average"]) {
      expect(balanceIds).toContain(id)
    }
  })

  it("total 不守恒 ⇒ total failed（稳定 ID）", () => {
    const result = baselineResult()
    const checks = checkCharacterGenesisResult({ ...result, total: result.total + 1 }, 300, "commit")
    expect(failedIds(checks)).toContain("total")
  })

  it("invalidBaziRuns > 0 ⇒ baziStructure.valid failed", () => {
    const result = baselineResult()
    const checks = checkCharacterGenesisResult({ ...result, invalidBaziRuns: 1 }, 300, "commit")
    expect(failedIds(checks)).toEqual(["baziStructure.valid"])
  })

  it("亲和度总和恒量被破坏 ⇒ affinityTotal.constant failed", () => {
    const result = baselineResult()
    const tampered: CharacterGenesisSimulationResult = {
      ...result,
      affinityTotal: { ...result.affinityTotal, min: 1600 },
    }
    expect(failedIds(checkCharacterGenesisResult(tampered, 300, "commit"))).toContain(
      "affinityTotal.constant",
    )
  })

  it("affinityTotal count / sum 被篡改 ⇒ 完整 NumericSummary 检查 failed", () => {
    const result = baselineResult()
    const brokenCount: CharacterGenesisSimulationResult = {
      ...result,
      affinityTotal: { ...result.affinityTotal, count: result.affinityTotal.count - 1 },
    }
    expect(failedIds(checkCharacterGenesisResult(brokenCount, 300, "commit"))).toContain(
      "summary.affinityTotal",
    )

    const brokenSum: CharacterGenesisSimulationResult = {
      ...result,
      affinityTotal: { ...result.affinityTotal, sum: result.affinityTotal.sum - 1_650 },
    }
    expect(failedIds(checkCharacterGenesisResult(brokenSum, 300, "commit"))).toContain(
      "summary.affinityTotal",
    )
  })

  it("固定统计表混入零计数非法键 ⇒ 对应 keys 检查 failed", () => {
    const result = baselineResult()
    const probes: readonly {
      id: string
      value: CharacterGenesisSimulationResult
    }[] = [
      {
        id: "attributes.keys",
        value: {
          ...result,
          attributes: Object.assign({}, result.attributes, { custom: result.attributes.luck }),
        },
      },
      {
        id: "affinity.keys",
        value: {
          ...result,
          affinity: Object.assign({}, result.affinity, { custom: result.affinity.water }),
        },
      },
      {
        id: "primaryElement.keys",
        value: {
          ...result,
          primaryElementDistribution: Object.assign({}, result.primaryElementDistribution, {
            雷: { count: 0, rate: 0 },
          }),
        },
      },
      {
        id: "grade.keys",
        value: {
          ...result,
          gradeDistribution: Object.assign({}, result.gradeDistribution, {
            UR: { count: 0, rate: 0 },
          }),
        },
      },
      {
        id: "talents.keys",
        value: {
          ...result,
          talents: Object.assign({}, result.talents, { custom: { count: 0, rate: 0 } }),
        },
      },
      {
        id: "qiConcentration.keys",
        value: {
          ...result,
          qiConcentrationDistribution: Object.assign({}, result.qiConcentrationDistribution, {
            绝灵: { count: 0, rate: 0 },
          }),
        },
      },
      {
        id: "background.keys",
        value: {
          ...result,
          backgroundDistribution: Object.assign({}, result.backgroundDistribution, {
            未知纪元: { count: 0, rate: 0 },
          }),
        },
      },
      {
        id: "branchElement.keys",
        value: {
          ...result,
          branchElementDistribution: Object.assign({}, result.branchElementDistribution, {
            雷: { count: 0, rate: 0 },
          }),
        },
      },
      {
        id: "gradeByElement.keys",
        value: {
          ...result,
          gradeByElement: {
            ...result.gradeByElement,
            木: Object.assign({}, result.gradeByElement.木, { UR: { count: 0, rate: 0 } }),
          },
        },
      },
    ]

    for (const probe of probes) {
      expect(failedIds(checkCharacterGenesisResult(probe.value, 300, "commit"))).toContain(
        probe.id,
      )
    }
  })

  it("固定统计表缺行 ⇒ 返回稳定 failed，不抛 TypeError", () => {
    const result = baselineResult()
    const attributes = { ...result.attributes }
    Reflect.deleteProperty(attributes, "luck")
    const missingAttribute: CharacterGenesisSimulationResult = { ...result, attributes }
    const attributeFailures = failedIds(
      checkCharacterGenesisResult(missingAttribute, 300, "balance"),
    )
    expect(attributeFailures).toContain("attributes.keys")
    expect(attributeFailures).toContain("summary.attributes.luck")
    expect(attributeFailures).toContain("attributes.average")

    const affinity = { ...result.affinity }
    Reflect.deleteProperty(affinity, "water")
    const missingAffinity: CharacterGenesisSimulationResult = { ...result, affinity }
    const affinityFailures = failedIds(
      checkCharacterGenesisResult(missingAffinity, 300, "balance"),
    )
    expect(affinityFailures).toContain("affinity.keys")
    expect(affinityFailures).toContain("summary.affinity.water")
    expect(affinityFailures).toContain("affinity.average")
  })

  it("主灵根分布偏移（守恒与口径同步保持）⇒ mainRoot.distribution failed", () => {
    const result = baselineResult()
    const distribution = { ...result.primaryElementDistribution }
    // 木 +30、水 -30：总和与 rate 口径保持，仅偏离 20% 设计值
    distribution.木 = { count: distribution.木.count + 30, rate: (distribution.木.count + 30) / 300 }
    distribution.水 = { count: distribution.水.count - 30, rate: (distribution.水.count - 30) / 300 }
    const tampered: CharacterGenesisSimulationResult = {
      ...result,
      primaryElementDistribution: distribution,
    }
    const failed = failedIds(checkCharacterGenesisResult(tampered, 300, "balance"))
    expect(failed).toContain("mainRoot.distribution")
    // 守恒与 rate 口径未被连带误报
    expect(failed).not.toContain("primaryElement.conservation")
  })

  it("四柱地支分布偏移 ⇒ branchElement.distribution failed", () => {
    const result = baselineResult()
    const distribution = { ...result.branchElementDistribution }
    distribution.火 = { count: distribution.火.count + 60, rate: (distribution.火.count + 60) / 1_200 }
    distribution.土 = { count: distribution.土.count - 60, rate: (distribution.土.count - 60) / 1_200 }
    const tampered: CharacterGenesisSimulationResult = {
      ...result,
      branchElementDistribution: distribution,
    }
    const failed = failedIds(checkCharacterGenesisResult(tampered, 300, "balance"))
    expect(failed).toContain("branchElement.distribution")
    expect(failed).not.toContain("branchElement.conservation")
  })

  it("亲和度均值偏离 330 ⇒ affinity.average failed（balance 专属）", () => {
    const result = baselineResult()
    const wood = result.affinity.wood
    const tamperedSum = wood.sum - 60 * 300
    const tampered: CharacterGenesisSimulationResult = {
      ...result,
      affinity: {
        ...result.affinity,
        wood: { ...wood, sum: tamperedSum, average: tamperedSum / wood.count },
      },
    }
    expect(failedIds(checkCharacterGenesisResult(tampered, 300, "balance"))).toContain(
      "affinity.average",
    )
    // commit 档不做分布检查，不误报
    expect(failedIds(checkCharacterGenesisResult(tampered, 300, "commit"))).toEqual([])
  })

  it("属性均值偏离 10（int(5,15) 等价验证）⇒ attributes.average failed", () => {
    const result = baselineResult()
    const constitution = result.attributes.constitution
    const tamperedSum = constitution.sum + 3 * 300
    const tampered: CharacterGenesisSimulationResult = {
      ...result,
      attributes: {
        ...result.attributes,
        constitution: {
          ...constitution,
          sum: tamperedSum,
          average: tamperedSum / constitution.count,
        },
      },
    }
    expect(failedIds(checkCharacterGenesisResult(tampered, 300, "balance"))).toContain(
      "attributes.average",
    )
  })

  it("gradeByElement 组内守恒破坏 ⇒ gradeByElement.consistency failed", () => {
    const result = baselineResult()
    const group = result.gradeByElement.木
    const tampered: CharacterGenesisSimulationResult = {
      ...result,
      gradeByElement: {
        ...result.gradeByElement,
        木: { ...group, SR: { ...group.SR, count: group.SR.count + 1 } },
      },
    }
    expect(failedIds(checkCharacterGenesisResult(tampered, 300, "commit"))).toContain(
      "gradeByElement.consistency",
    )
  })

  it("lifespanByConstitution 非法键或口径破坏 ⇒ lifespanByConstitution.consistency failed", () => {
    const result = baselineResult()
    const illegalKey: CharacterGenesisSimulationResult = {
      ...result,
      lifespanByConstitution: { ...result.lifespanByConstitution, "x8": { runs: 0, totalLifespan: 0, averageLifespan: 0 } },
    }
    expect(failedIds(checkCharacterGenesisResult(illegalKey, 300, "commit"))).toContain(
      "lifespanByConstitution.consistency",
    )

    const brokenRuns: CharacterGenesisSimulationResult = {
      ...result,
      lifespanByConstitution: { ...result.lifespanByConstitution, "8": { runs: 1, totalLifespan: 999, averageLifespan: 999 } },
    }
    expect(failedIds(checkCharacterGenesisResult(brokenRuns, 300, "commit"))).toContain(
      "lifespanByConstitution.consistency",
    )
  })
})

describe("runCharacterGenesisCheck（报告生成）", () => {
  it("真实小规模运行：全部通过、字段齐全、passed 派生", () => {
    const report = runCharacterGenesisCheck({ profile: "commit", runs: 50, seed: "genesis-report" })
    expect(report.kind).toBe("check")
    expect(report.target).toBe("character-genesis")
    expect(report.profile).toBe("commit")
    expect(report.runs).toBe(50)
    expect(report.seed).toBe("genesis-report")
    expect(report.passed).toBe(report.checks.every((check) => check.status === "passed"))
    expect(report.passed).toBe(true)
  })

  it("character-genesis 档位默认值锁定（balance 十万局承接原统计门槛）", () => {
    expect(CHECK_PROFILE_DEFAULTS["character-genesis"].commit.runs).toBe(2_000)
    expect(CHECK_PROFILE_DEFAULTS["character-genesis"].balance.runs).toBe(100_000)
    expect(typeof CHECK_PROFILE_DEFAULTS["character-genesis"].commit.seed).toBe("string")
    expect(typeof CHECK_PROFILE_DEFAULTS["character-genesis"].balance.seed).toBe("string")
  })

  it("非法 runs 抛 RangeError（参数错误走异常路径）", () => {
    expect(() => runCharacterGenesisCheck({ profile: "commit", runs: 0 })).toThrow(RangeError)
    expect(() => runCharacterGenesisCheck({ profile: "balance", runs: 2.5 })).toThrow(RangeError)
  })

  it("同参数两次报告逐字节一致（确定性 Contract）", () => {
    const options = { profile: "commit" as const, runs: 40, seed: "genesis-determinism" }
    const a = runCharacterGenesisCheck(options)
    const b = runCharacterGenesisCheck(options)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect(() => JSON.stringify(a)).not.toThrow()
  })
})
