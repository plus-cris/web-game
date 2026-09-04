import type { FullLifeSimulationResult } from "../scenarios/full-life/FullLifeTypes.ts"
import type { CharacterGenesisSimulationResult } from "../scenarios/character-genesis/CharacterGenesisTypes.ts"

/**
 * Simulator Check Contract（测试精简与 Simulator 验证增强 · 切片 3）。
 * 切片 4 扩展为带 target 判别的联合类型：full-life 与 character-genesis
 * 共用检查结果形态，各自持有 scenario 聚合结果。
 *
 * 目标：把「只输出统计」的模拟器升级为可机器判定成功/失败的验证工具。
 * - 检查失败是业务验证结果：结构化 failed Check，不抛异常；
 * - 非法参数 / 非法配置 / 程序错误仍走异常或 CLI 错误路径；
 * - passed 只能由全部 Check Result 派生，调用方不得手填。
 */

export type SimulationCheckTarget = "full-life" | "character-genesis"

export type SimulationCheckProfile = "commit" | "balance"

export type SimulationCheckStatus = "passed" | "failed"

/** 单项检查结果：纯数据，可稳定 JSON 序列化 */
export interface SimulationCheckResult {
  /** 稳定检查标识（如 "total"、"finalRealm.keys"），供失败定位 */
  readonly id: string
  readonly status: SimulationCheckStatus
  /** 人类可读的期望描述 */
  readonly expected: string
  /** 实际观测值：标量或简短描述，禁止嵌套大对象 */
  readonly actual: string | number | boolean | null
  /** 差异说明；通过时为一致性描述 */
  readonly message: string
}

/** full-life 检查报告：kind + target 判别 + 派生的 passed + 原始聚合结果 */
export interface FullLifeCheckReport {
  readonly kind: "check"
  readonly target: "full-life"
  readonly profile: SimulationCheckProfile
  /** 必须由 checks 派生（passedFromChecks），不允许手工填写 */
  readonly passed: boolean
  readonly runs: number
  readonly seed: string
  readonly checks: readonly SimulationCheckResult[]
  readonly result: FullLifeSimulationResult
}

/** character-genesis 检查报告（切片 4）：承载迁移后的投胎大样本统计检查 */
export interface CharacterGenesisCheckReport {
  readonly kind: "check"
  readonly target: "character-genesis"
  readonly profile: SimulationCheckProfile
  /** 必须由 checks 派生（passedFromChecks），不允许手工填写 */
  readonly passed: boolean
  readonly runs: number
  readonly seed: string
  readonly checks: readonly SimulationCheckResult[]
  readonly result: CharacterGenesisSimulationResult
}

export type SimulationCheckReport = FullLifeCheckReport | CharacterGenesisCheckReport

/** full-life 检查入参（切片 3 行为：无 target 时的默认目标） */
export interface FullLifeCheckOptions {
  readonly target: "full-life"
  readonly profile: SimulationCheckProfile
  readonly runs?: number
  readonly seed?: string
}

/** character-genesis 检查入参（切片 4） */
export interface CharacterGenesisCheckOptions {
  readonly target: "character-genesis"
  readonly profile: SimulationCheckProfile
  readonly runs?: number
  readonly seed?: string
}

export type SimulationCheckOptions = FullLifeCheckOptions | CharacterGenesisCheckOptions

/**
 * 检查阈值集中声明（切片 4）：分布容差迁移自原单元测试统计断言，
 * 禁止散落在测试或 CLI 中各自维护。
 * - 主灵根 / 四柱地支 20% ± 0.01：迁移自 reincarnation.sanity.test.ts（100k 样本）；
 * - 亲和度均值 330 ± 3：迁移自 affinity.test.ts（100k 样本）；
 * - 属性均值 10 ± 0.1：SeededRandom.int(5,15) 均值 10 的生产链等价验证
 *   （属性 = int(5,15) 基值 + 五行修正，四柱均衡下修正期望为 0）；
 * - rate 精度容差：聚合器除法可能引入 1ulp 漂移。
 */
export const CHECK_THRESHOLDS = {
  /** 聚合 rate / average 与精确商比较的容差（浮点除法 1ulp 漂移） */
  rateTolerance: 1e-9,
  /** 主灵根分布期望比例（六十甲子地支权重精确平衡的解析结论） */
  expectedMainRootRate: 0.2,
  /** 四柱地支五行分布期望比例 */
  expectedBranchElementRate: 0.2,
  /** 主灵根分布偏离容差（balance 档万级以上样本） */
  mainRootRateDeviation: 0.01,
  /** 四柱地支五行分布偏离容差（分母 = 局数 × 4） */
  branchElementRateDeviation: 0.01,
  /** 亲和度期望均值（1650 / 5） */
  expectedAffinityAverage: 330,
  /** 亲和度均值偏离容差 */
  affinityAverageDeviation: 3,
  /** 亲和度五项之和恒定值（统一四柱公式的量纲不变式） */
  affinityTotalConstant: 1650,
  /** 属性期望均值（int(5,15) 均匀分布均值 10） */
  expectedAttributeAverage: 10,
  /** 属性均值偏离容差 */
  attributeAverageDeviation: 0.1,
} as const

/**
 * 档位默认值：CLI、检查器与测试的唯一来源，禁止分头维护。
 * 切片 4 起按 target 分层；full-life 两档保持切片 3 数值不变。
 * character-genesis balance 档 100_000 局承接原单元测试统计门槛
 * （亲和度均值 ±3 在该样本量下为约 10σ 边界，与旧断言口径一致）。
 */
export const CHECK_PROFILE_DEFAULTS = {
  "full-life": {
    /** commit 档：约 200 局快速执行，覆盖高价值结构不变式 */
    commit: { runs: 200, seed: "check-commit-v1" },
    /** balance 档：万局；commit 的超集 + 跨维度聚合一致性 */
    balance: { runs: 10_000, seed: "technique-v015" },
  },
  "character-genesis": {
    /** commit 档：投胎局成本低，结构不变式逐局全查 */
    commit: { runs: 2_000, seed: "genesis-check-commit-v1" },
    /** balance 档：十万局；承载迁移后的分布统计门槛 */
    balance: { runs: 100_000, seed: "genesis-check-balance-v1" },
  },
} as const satisfies Record<
  SimulationCheckTarget,
  Record<SimulationCheckProfile, { runs: number; seed: string }>
>

/** 解析期的 profile 收窄（CLI 参数 → Contract 类型） */
export function isSimulationCheckProfile(value: string): value is SimulationCheckProfile {
  return value === "commit" || value === "balance"
}

/** 解析期的 target 收窄（CLI 参数 → Contract 类型） */
export function isSimulationCheckTarget(value: string): value is SimulationCheckTarget {
  return value === "full-life" || value === "character-genesis"
}

/** unknown → SimulationCheckReport 收窄：退出码判定等外部边界使用 */
export function isSimulationCheckReport(value: unknown): value is SimulationCheckReport {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "check" &&
    (isSimulationCheckTarget(
      String((value as { target?: unknown }).target),
    )) &&
    typeof (value as { passed?: unknown }).passed === "boolean"
  )
}
