import type { LifeConfig } from "../systems/life/life.types.ts"

/**
 * 锁定寿元的测试 LifeConfig（测试结构精简切片 2 统一）：
 * 偏移区间与体质系数归零，寿元恒等于 n——用于需要确定性终局年份的用例
 * （full-life 场景、引擎资源因果链、领域值端到端验收）。
 */
export function fixedLife(n: number): LifeConfig {
  return { baseLifespan: n, randomOffsetMin: 0, randomOffsetMax: 0, constitutionFactor: 0 }
}
