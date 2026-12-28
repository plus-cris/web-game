import { describe, expect, it } from "vitest"
import type { RandomSource } from "../rng/index.ts"
import { SeededRandom } from "../rng/index.ts"
import { LIFE_CONFIG } from "../../data/module/rebirth/index.ts"
import type { LifeConfig } from "./index.ts"
import { calculateInitialLifespan } from "./index.ts"
import { validateLifeConfig } from "./index.ts"

/** 固定返回 offset 的桩 RNG，记录 int 调用次数用于契约断言 */
function stubRng(offset: number): RandomSource & { intCalls: number } {
  return {
    intCalls: 0,
    next: () => 0.5,
    int(min, max) {
      this.intCalls += 1
      if (offset < min || offset > max) {
        throw new RangeError(`桩 RNG 收到越界请求：offset=${offset} 不在 [${min}, ${max}]`)
      }
      return offset
    },
    chance: () => false,
  }
}

describe("calculateInitialLifespan（v0.12）", () => {
  it("随机偏移边界 -5 / 0 / +5 的结算结果", () => {
    const constitution = 10
    expect(calculateInitialLifespan(constitution, stubRng(-5), LIFE_CONFIG)).toEqual({
      base: 70,
      randomOffset: -5,
      constitutionContribution: 10,
      total: 75,
    })
    expect(calculateInitialLifespan(constitution, stubRng(0), LIFE_CONFIG)).toEqual({
      base: 70,
      randomOffset: 0,
      constitutionContribution: 10,
      total: 80,
    })
    expect(calculateInitialLifespan(constitution, stubRng(5), LIFE_CONFIG)).toEqual({
      base: 70,
      randomOffset: 5,
      constitutionContribution: 10,
      total: 85,
    })
  })

  it("恰好消耗一次 rng.int，不调用 next / chance", () => {
    const rng = stubRng(3)
    calculateInitialLifespan(8, rng, LIFE_CONFIG)
    expect(rng.intCalls).toBe(1)
  })

  it("使用注入的 SeededRandom：同 seed 同结果，且消耗后 RNG 状态前进", () => {
    const first = new SeededRandom(42)
    const second = new SeededRandom(42)
    const a = calculateInitialLifespan(10, first, LIFE_CONFIG)
    const b = calculateInitialLifespan(10, second, LIFE_CONFIG)
    expect(a).toEqual(b)
    expect(first.getState()).not.toBe(42)
    expect(first.getState()).toBe(second.getState())
  })

  it("不修改入参（冻结 config 可重复结算）", () => {
    const config = Object.freeze({ ...LIFE_CONFIG })
    expect(() => calculateInitialLifespan(10, stubRng(0), config)).not.toThrow()
  })

  it.each<[string, LifeConfig]>([
    ["baseLifespan 非整数", { ...LIFE_CONFIG, baseLifespan: 70.5 }],
    ["baseLifespan 非正", { ...LIFE_CONFIG, baseLifespan: 0 }],
    ["randomOffsetMin > randomOffsetMax", { ...LIFE_CONFIG, randomOffsetMin: 6, randomOffsetMax: 5 }],
    ["constitutionFactor 非有限", { ...LIFE_CONFIG, constitutionFactor: Number.NaN }],
    ["只提供 initialAgeMin 缺 initialAgeMax", { ...LIFE_CONFIG, initialAgeMax: undefined }],
    ["initialAgeMin 为负数", { ...LIFE_CONFIG, initialAgeMin: -1, initialAgeMax: 16 }],
    ["initialAgeMax 非整数", { ...LIFE_CONFIG, initialAgeMin: 0, initialAgeMax: 16.5 }],
    ["initialAgeMin > initialAgeMax", { ...LIFE_CONFIG, initialAgeMin: 12, initialAgeMax: 8 }],
  ])("非法 LifeConfig 明确失败：%s", (_label, config) => {
    expect(validateLifeConfig(config).length).toBeGreaterThan(0)
    expect(() => calculateInitialLifespan(10, stubRng(0), config)).toThrow(RangeError)
  })

  it("结算寿元非正 ⇒ RangeError（配置合法但体质极负兜底）", () => {
    const config: LifeConfig = {
      baseLifespan: 5,
      randomOffsetMin: -5,
      randomOffsetMax: 5,
      constitutionFactor: 1,
    }
    expect(() => calculateInitialLifespan(-10, stubRng(0), config)).toThrow(RangeError)
  })

  it("validateLifeConfig 对生产表判定合法（空错误列表）", () => {
    expect(validateLifeConfig(LIFE_CONFIG)).toEqual([])
  })
})

// 原 Life 命令的随机消费回归迁入生成规则 Owner。
it("寿元公开生成 API 与既有固定种子结果一致", () => {
  expect(calculateInitialLifespan(12, new SeededRandom(314159), LIFE_CONFIG)).toEqual({
    base: 70, randomOffset: -4, constitutionContribution: 12, total: 78,
  })
})
it("寿元生成恰好消费一次整数随机数", () => {
  const rng = new SeededRandom(7)
  const expected = new SeededRandom(7)
  calculateInitialLifespan(5, rng, LIFE_CONFIG)
  expected.int(LIFE_CONFIG.randomOffsetMin, LIFE_CONFIG.randomOffsetMax)
  expect(rng.getState()).toBe(expected.getState())
})
