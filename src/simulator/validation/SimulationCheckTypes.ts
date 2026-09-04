import type { FullLifeSimulationResult } from "../scenarios/full-life/FullLifeTypes.ts"

/**
 * Simulator Check Contract（测试精简与 Simulator 验证增强 · 切片 3）。
 *
 * 目标：把「只输出统计」的模拟器升级为可机器判定成功/失败的验证工具。
 * - 检查失败是业务验证结果：结构化 failed Check，不抛异常；
 * - 非法参数 / 非法配置 / 程序错误仍走异常或 CLI 错误路径；
 * - passed 只能由全部 Check Result 派生，调用方不得手填。
 */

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

/** 检查报告：kind 判别 + 派生的 passed + 原始聚合结果 */
export interface SimulationCheckReport {
  readonly kind: "check"
  readonly profile: SimulationCheckProfile
  /** 必须由 checks 派生（passedFromChecks），不允许手工填写 */
  readonly passed: boolean
  readonly runs: number
  readonly seed: string
  readonly checks: readonly SimulationCheckResult[]
  readonly result: FullLifeSimulationResult
}

/** 档位默认值：CLI、检查器与测试的唯一来源，禁止分头维护 */
export const CHECK_PROFILE_DEFAULTS = {
  /** commit 档：约 200 局快速执行，覆盖高价值结构不变式 */
  commit: { runs: 200, seed: "check-commit-v1" },
  /** balance 档：万局；commit 的超集 + 跨维度聚合一致性 */
  balance: { runs: 10_000, seed: "technique-v015" },
} as const satisfies Record<SimulationCheckProfile, { runs: number; seed: string }>

/** 解析期的 profile 收窄（CLI 参数 → Contract 类型） */
export function isSimulationCheckProfile(value: string): value is SimulationCheckProfile {
  return value === "commit" || value === "balance"
}

/** unknown → SimulationCheckReport 收窄：退出码判定等外部边界使用 */
export function isSimulationCheckReport(value: unknown): value is SimulationCheckReport {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "check" &&
    typeof (value as { passed?: unknown }).passed === "boolean"
  )
}
