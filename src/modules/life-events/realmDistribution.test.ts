import { describe, expect, it } from "vitest"
import { LIFE_EVENT_POOLS } from "../../data/module/life-events/index.ts"
import { SeededRandom } from "../rng/index.ts"
import {
  REALM_NODE_ORDER,
  MAX_REALM_INDEX,
  resolveRealmIndex,
  resolveRealmUpperIndex,
  computeGaussianRealmWeight,
  selectOne,
} from "./index.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"

describe("realmDistribution（17 阶境界序号与离散高斯正态分布）", () => {
  it("REALM_NODE_ORDER 覆盖 凡人:根基(0) 到 元婴:大圆满(16)", () => {
    expect(REALM_NODE_ORDER).toHaveLength(17)
    expect(MAX_REALM_INDEX).toBe(16)
    expect(REALM_NODE_ORDER[0]).toBe("凡人:根基")
    expect(REALM_NODE_ORDER[16]).toBe("元婴:大圆满")
    REALM_NODE_ORDER.forEach((node, index) => {
      const [stage, phase] = node.split(":")
      expect(resolveRealmIndex(stage, phase === "根基" ? null : phase)).toBe(index)
      expect(resolveRealmUpperIndex(stage, phase === "根基" ? null : phase)).toBe(index)
    })
  })

  it("仅传大境界时 lower 取首阶、upper 取末阶", () => {
    expect(resolveRealmIndex("凡人", null)).toBe(0)
    expect(resolveRealmUpperIndex("凡人", null)).toBe(0)
    expect(resolveRealmIndex("炼气")).toBe(1)
    expect(resolveRealmUpperIndex("炼气")).toBe(4)
    expect(resolveRealmIndex("筑基")).toBe(5)
    expect(resolveRealmUpperIndex("筑基")).toBe(8)
    expect(resolveRealmIndex("金丹")).toBe(9)
    expect(resolveRealmUpperIndex("金丹")).toBe(12)
    expect(resolveRealmIndex("元婴")).toBe(13)
    expect(resolveRealmUpperIndex("元婴")).toBe(16)
    expect(resolveRealmIndex(undefined)).toBe(0)
    expect(resolveRealmIndex("未知境界")).toBe(0)
  })

  it("高斯权重峰值在 delta=0，左右对称且单调衰减，支持边界截断与非法 sigma 兜底", () => {
    const config = { sigma: 1.6 }
    const center = computeGaussianRealmWeight(10, 6, 6, config)
    const plus1 = computeGaussianRealmWeight(10, 7, 6, config)
    const minus1 = computeGaussianRealmWeight(10, 5, 6, config)
    const plus3 = computeGaussianRealmWeight(10, 9, 6, config)
    const minus3 = computeGaussianRealmWeight(10, 3, 6, config)

    expect(center).toBeCloseTo(10, 10)
    expect(plus1).toBeCloseTo(minus1, 10)
    expect(plus3).toBeCloseTo(minus3, 10)
    expect(center).toBeGreaterThan(plus1)
    expect(plus1).toBeGreaterThan(plus3)

    expect(computeGaussianRealmWeight(10, 10, 6, { sigma: 1.6, maxAbove: 2 })).toBe(0)
    expect(computeGaussianRealmWeight(10, 2, 6, { sigma: 1.6, maxBelow: 2 })).toBe(0)
    expect(computeGaussianRealmWeight(10, 6, 6, { sigma: 0 })).toBe(0)
    expect(computeGaussianRealmWeight(0, 6, 6, { sigma: 1.6 })).toBe(0)
  })

  it("生产遭遇池在多境界下呈以自身境界为均值的正态分布且允许高阶遭遇", () => {
    const pool = LIFE_EVENT_POOLS.find((item) => item.id === "遭遇")
    expect(pool).toBeDefined()
    expect(pool!.events).toHaveLength(15)
    expect(pool!.selection.realmGaussian?.sigma).toBe(0.85)

    const samples = 3000
    const cases: ReadonlyArray<{ stage: string; phase: string | null; index: number; meanTolerance: number; expectHigher?: boolean }> = [
      { stage: "凡人", phase: null, index: 0, meanTolerance: 1.5, expectHigher: true },
      { stage: "炼气", phase: "中期", index: 2, meanTolerance: 0.7, expectHigher: true },
      { stage: "筑基", phase: "中期", index: 6, meanTolerance: 0.6, expectHigher: true },
      { stage: "金丹", phase: "初期", index: 9, meanTolerance: 0.6, expectHigher: true },
      // 元婴中期(14) + maxAbove=1 => 上界 15，而高阶事件在 14 与 16，15 无事件因此此处仅允许 14 以下与同阶
      { stage: "元婴", phase: "中期", index: 14, meanTolerance: 0.8, expectHigher: false },
    ]

    for (const testCase of cases) {
      const rng = new SeededRandom(20260000 + testCase.index * 97)
      const baseState = createTestGameState({ year: 30 })
      const state = {
        ...baseState,
        player: {
          ...baseState.player,
          cultivation: { ...baseState.player.cultivation, stage: testCase.stage, phase: testCase.phase },
        },
      }
      const counts = new Map<number, number>()
      let sum = 0
      let higherCount = 0

      for (let i = 0; i < samples; i++) {
        const picked = selectOne(state, pool!, new Set(), rng)
        expect(picked).not.toBeNull()
        const idx = picked!.realmIndex ?? 0
        counts.set(idx, (counts.get(idx) ?? 0) + 1)
        sum += idx
        if (idx > testCase.index) higherCount++
      }

      const mean = sum / samples
      expect(Math.abs(mean - testCase.index)).toBeLessThanOrEqual(testCase.meanTolerance)
      if (testCase.expectHigher !== false) {
        expect(higherCount).toBeGreaterThan(0)
      }

      // 峰值应在自身境界或其紧邻 ±1 阶
      const centerCount = counts.get(testCase.index) ?? 0
      const maxCount = Math.max(...counts.values())
      expect(centerCount).toBeGreaterThan(maxCount * 0.5)

      // 远离均值 ≥ 4 阶的频次显著低于中心附近
      const farCount = [...counts.entries()]
        .filter(([idx]) => Math.abs(idx - testCase.index) >= 4)
        .reduce((acc, [, count]) => acc + count, 0)
      expect(farCount / samples).toBeLessThan(0.1)
    }
  })
})
