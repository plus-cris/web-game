import { describe, expect, it } from "vitest"
import type { Affinity, Element } from "../../engine/CharacterProfile.ts"
import type {
  QiConcentrationId,
  WorldBackgroundId,
  WorldState,
} from "../../engine/world/world.types.ts"
import { CULTIVATION_EFFICIENCY_CONFIG } from "../../data/cultivation-efficiency.ts"
import type { CultivationEfficiencyConfig } from "./cultivation-efficiency.types.ts"
import { calculatePracticeEfficiency } from "./practiceEfficiency.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"

/** 功法五行固定为土：亲和度分全部写 earth 键 */
function earthAffinity(score: number): Affinity {
  return { wood: 0, fire: 0, earth: score, metal: 0, water: 0 }
}

function world(
  qiConcentrationId: QiConcentrationId,
  backgroundId: WorldBackgroundId,
): WorldState {
  return { qiConcentrationId, backgroundId }
}

const NEUTRAL = world("灵气平常", "百宗并立")
const WORST = world("灵气枯竭", "传承断绝")
const BEST = world("灵气极盛", "黄金大世")
const BASE_CAP = CULTIVATION_EFFICIENCY_CONFIG.defaultBaseSpeedCapBps

describe("calculatePracticeEfficiency 精确结果（规格边界，v0.13）", () => {
  it.each([
    {
      label: "亲和度 -300（触速度下界 -1200 / 上限下界 -1800）",
      score: -300,
      expected: {
        affinityScore: -300,
        affinitySpeedBonusBps: -1200,
        affinitySpeedCapBonusBps: -1800,
        worldSpeedBonusBps: 0,
        worldSpeedCapBonusBps: 0,
        nativeMultiplierBps: 8800,
        configuredCapBps: 13200,
        speedCapBps: 13200,
        uncappedMultiplierBps: 8800,
        finalMultiplierBps: 8800,
      },
    },
    {
      label: "亲和度 0（中性基准：native 10000 / speedCap 15000）",
      score: 0,
      expected: {
        affinityScore: 0,
        affinitySpeedBonusBps: 0,
        affinitySpeedCapBonusBps: 0,
        worldSpeedBonusBps: 0,
        worldSpeedCapBonusBps: 0,
        nativeMultiplierBps: 10000,
        configuredCapBps: 15000,
        speedCapBps: 15000,
        uncappedMultiplierBps: 10000,
        finalMultiplierBps: 10000,
      },
    },
    {
      label: "亲和度 330（速度 1320 / 上限 1980，均未触界）",
      score: 330,
      expected: {
        affinityScore: 330,
        affinitySpeedBonusBps: 1320,
        affinitySpeedCapBonusBps: 1980,
        worldSpeedBonusBps: 0,
        worldSpeedCapBonusBps: 0,
        nativeMultiplierBps: 11320,
        configuredCapBps: 16980,
        speedCapBps: 16980,
        uncappedMultiplierBps: 11320,
        finalMultiplierBps: 11320,
      },
    },
    {
      label: "亲和度 1200（恰触速度上界 4800 / 上限上界 7200）",
      score: 1200,
      expected: {
        affinityScore: 1200,
        affinitySpeedBonusBps: 4800,
        affinitySpeedCapBonusBps: 7200,
        worldSpeedBonusBps: 0,
        worldSpeedCapBonusBps: 0,
        nativeMultiplierBps: 14800,
        configuredCapBps: 22200,
        speedCapBps: 22200,
        uncappedMultiplierBps: 14800,
        finalMultiplierBps: 14800,
      },
    },
  ])("中性世界 + base 15000：$label", ({ score, expected }) => {
    const breakdown = calculatePracticeEfficiency({
      affinity: earthAffinity(score),
      techniqueElement: "土",
      world: NEUTRAL,
      baseSpeedCapBps: BASE_CAP,
    })
    expect(breakdown).toEqual(expected)
  })

  it("最差组合（枯竭 + 断绝 + 亲和 -300）：native 5800 / configuredCap 8200", () => {
    const breakdown = calculatePracticeEfficiency({
      affinity: earthAffinity(-300),
      techniqueElement: "土",
      world: WORST,
      baseSpeedCapBps: BASE_CAP,
    })
    expect(breakdown).toEqual({
      affinityScore: -300,
      affinitySpeedBonusBps: -1200,
      affinitySpeedCapBonusBps: -1800,
      worldSpeedBonusBps: -3000,
      worldSpeedCapBonusBps: -5000,
      nativeMultiplierBps: 5800,
      configuredCapBps: 8200,
      speedCapBps: 8200,
      uncappedMultiplierBps: 5800,
      finalMultiplierBps: 5800,
    })
  })

  it("最佳组合（极盛 + 黄金大世 + 亲和 1200）：native 17800 / configuredCap 27200", () => {
    const breakdown = calculatePracticeEfficiency({
      affinity: earthAffinity(1200),
      techniqueElement: "土",
      world: BEST,
      baseSpeedCapBps: BASE_CAP,
    })
    expect(breakdown).toEqual({
      affinityScore: 1200,
      affinitySpeedBonusBps: 4800,
      affinitySpeedCapBonusBps: 7200,
      worldSpeedBonusBps: 3000,
      worldSpeedCapBonusBps: 5000,
      nativeMultiplierBps: 17800,
      configuredCapBps: 27200,
      speedCapBps: 27200,
      uncappedMultiplierBps: 17800,
      finalMultiplierBps: 17800,
    })
  })

  it("小数亲和度按 Math.round（half-up）舍入：330.125 → 1321、330.1 → 1320", () => {
    const half = calculatePracticeEfficiency({
      affinity: earthAffinity(330.125),
      techniqueElement: "土",
      world: NEUTRAL,
      baseSpeedCapBps: BASE_CAP,
    })
    expect(half.affinitySpeedBonusBps).toBe(1321)
    expect(half.affinitySpeedCapBonusBps).toBe(1981) // 330.125 × 6 = 1980.75 → 1981

    const below = calculatePracticeEfficiency({
      affinity: earthAffinity(330.1),
      techniqueElement: "土",
      world: NEUTRAL,
      baseSpeedCapBps: BASE_CAP,
    })
    expect(below.affinitySpeedBonusBps).toBe(1320)
    expect(below.affinitySpeedCapBonusBps).toBe(1981) // 330.1 × 6 = 1980.6 → 1981
  })
})

describe("亲和度换算边界与单调性（v0.13）", () => {
  it("越界亲和度被 clamp 到 [-1200, 4800] / [-1800, 7200]", () => {
    const overflow = calculatePracticeEfficiency({
      affinity: earthAffinity(2000),
      techniqueElement: "土",
      world: NEUTRAL,
      baseSpeedCapBps: BASE_CAP,
    })
    expect(overflow.affinitySpeedBonusBps).toBe(4800)
    expect(overflow.affinitySpeedCapBonusBps).toBe(7200)

    const underflow = calculatePracticeEfficiency({
      affinity: earthAffinity(-400),
      techniqueElement: "土",
      world: NEUTRAL,
      baseSpeedCapBps: BASE_CAP,
    })
    expect(underflow.affinitySpeedBonusBps).toBe(-1200)
    expect(underflow.affinitySpeedCapBonusBps).toBe(-1800)
  })

  it("换算与 native 随亲和度单调非降（-600 → 1800 步进 100）", () => {
    let previousSpeed = Number.NEGATIVE_INFINITY
    let previousCap = Number.NEGATIVE_INFINITY
    let previousNative = Number.NEGATIVE_INFINITY
    for (let score = -600; score <= 1800; score += 100) {
      const breakdown = calculatePracticeEfficiency({
        affinity: earthAffinity(score),
        techniqueElement: "土",
        world: NEUTRAL,
        baseSpeedCapBps: BASE_CAP,
      })
      expect(breakdown.affinitySpeedBonusBps).toBeGreaterThanOrEqual(previousSpeed)
      expect(breakdown.affinitySpeedCapBonusBps).toBeGreaterThanOrEqual(previousCap)
      expect(breakdown.nativeMultiplierBps).toBeGreaterThanOrEqual(previousNative)
      previousSpeed = breakdown.affinitySpeedBonusBps
      previousCap = breakdown.affinitySpeedCapBonusBps
      previousNative = breakdown.nativeMultiplierBps
    }
  })

  it("五行 → 亲和度键映射：功法五行读取对应键（不建第二套映射）", () => {
    const affinity: Affinity = { wood: 100, fire: 200, earth: 300, metal: 400, water: 500 }
    const cases: readonly [Element, number][] = [
      ["木", 100],
      ["火", 200],
      ["土", 300],
      ["金", 400],
      ["水", 500],
    ]
    for (const [element, expectedScore] of cases) {
      const breakdown = calculatePracticeEfficiency({
        affinity,
        techniqueElement: element,
        world: NEUTRAL,
        baseSpeedCapBps: BASE_CAP,
      })
      expect(breakdown.affinityScore).toBe(expectedScore)
    }
  })
})

describe("上限与地板的不变式（v0.13）", () => {
  it("额外速度加成受上限截断：中性 + other 10000 → final = speedCap 15000", () => {
    const breakdown = calculatePracticeEfficiency({
      affinity: earthAffinity(0),
      techniqueElement: "土",
      world: NEUTRAL,
      baseSpeedCapBps: BASE_CAP,
      otherSpeedBonusBps: 10000,
    })
    expect(breakdown.uncappedMultiplierBps).toBe(20000)
    expect(breakdown.finalMultiplierBps).toBe(15000)
  })

  it("负面加成受 5000 地板保护：最差组合 + other -10000 → final = 5000", () => {
    const breakdown = calculatePracticeEfficiency({
      affinity: earthAffinity(-300),
      techniqueElement: "土",
      world: WORST,
      baseSpeedCapBps: BASE_CAP,
      otherSpeedBonusBps: -10000,
    })
    expect(breakdown.uncappedMultiplierBps).toBe(-4200)
    expect(breakdown.finalMultiplierBps).toBe(5000)
  })

  it("configuredCap 低于 native 时 speedCap 自动抬升到 native（固有加成不被反截断）", () => {
    // base 5000 + 最差世界 + 亲和 -300：configuredCap clamp 到 5000 < native 5800
    const breakdown = calculatePracticeEfficiency({
      affinity: earthAffinity(-300),
      techniqueElement: "土",
      world: WORST,
      baseSpeedCapBps: 5000,
    })
    expect(breakdown.configuredCapBps).toBe(5000)
    expect(breakdown.nativeMultiplierBps).toBe(5800)
    expect(breakdown.speedCapBps).toBe(5800)
    expect(breakdown.finalMultiplierBps).toBe(5800)

    // native 兜底的上限同样约束额外加成：other 8000 全部被吃掉
    const boosted = calculatePracticeEfficiency({
      affinity: earthAffinity(-300),
      techniqueElement: "土",
      world: WORST,
      baseSpeedCapBps: 5000,
      otherSpeedBonusBps: 8000,
    })
    expect(boosted.uncappedMultiplierBps).toBe(13800)
    expect(boosted.finalMultiplierBps).toBe(5800)
  })
})

describe("calculatePracticeEfficiency 纯函数契约（v0.13）", () => {
  /**
   * 「不消耗 RNG」由签名结构性保证：本函数不接收 RandomSource，
   * 也不调用任何全局随机源（AGENTS.md §3b）——运行期无对应断言可写。
   * 「不修改输入」用 deepFreeze 锁定：strict mode 下写 frozen 对象抛 TypeError。
   */
  it("不修改输入（deepFreeze 全量入参）", () => {
    const input = deepFreeze({
      affinity: earthAffinity(330),
      techniqueElement: "土" as Element,
      world: NEUTRAL,
      baseSpeedCapBps: BASE_CAP,
      otherSpeedBonusBps: 500,
    })
    const before = JSON.stringify(input)
    const breakdown = calculatePracticeEfficiency(input)
    expect(JSON.stringify(input)).toBe(before)
    expect(breakdown.finalMultiplierBps).toBeGreaterThan(0)
  })

  it("结果可 JSON 序列化且两次调用结果一致（无缓存 / 无隐藏状态）", () => {
    const input = {
      affinity: earthAffinity(707.5),
      techniqueElement: "土" as Element,
      world: BEST,
      baseSpeedCapBps: BASE_CAP,
    }
    const first = calculatePracticeEfficiency(input)
    const second = calculatePracticeEfficiency(input)
    expect(first).toEqual(second)
    expect(JSON.parse(JSON.stringify(first))).toEqual(first)
  })

  it("未知世界 ID ⇒ RangeError", () => {
    const unknownWorld = world(
      // 收窄依据：模拟存档损坏 / 运行期注入的非法 ID，类型层被 as 绕过
      "灵气混沌" as QiConcentrationId,
      "百宗并立",
    )
    expect(() =>
      calculatePracticeEfficiency({
        affinity: earthAffinity(0),
        techniqueElement: "土",
        world: unknownWorld,
        baseSpeedCapBps: BASE_CAP,
      }),
    ).toThrow(/未知的灵气浓度 ID/)
  })

  it("baseSpeedCapBps / otherSpeedBonusBps 非有限整数 ⇒ RangeError", () => {
    const base = {
      affinity: earthAffinity(0),
      techniqueElement: "土" as Element,
      world: NEUTRAL,
    }
    expect(() =>
      calculatePracticeEfficiency({ ...base, baseSpeedCapBps: 1.5 }),
    ).toThrow(/baseSpeedCapBps 必须为有限整数/)
    expect(() =>
      calculatePracticeEfficiency({ ...base, baseSpeedCapBps: Number.NaN }),
    ).toThrow(/baseSpeedCapBps 必须为有限整数/)
    expect(() =>
      calculatePracticeEfficiency({ ...base, baseSpeedCapBps: BASE_CAP, otherSpeedBonusBps: 0.5 }),
    ).toThrow(/otherSpeedBonusBps 必须为有限整数/)
  })

  it("非法效率配置 ⇒ RangeError（min > max 被配置校验拦截）", () => {
    const badConfig: CultivationEfficiencyConfig = {
      ...CULTIVATION_EFFICIENCY_CONFIG,
      nativeMultiplierMinBps: 30000,
      nativeMultiplierMaxBps: 5000,
    }
    expect(() =>
      calculatePracticeEfficiency(
        {
          affinity: earthAffinity(0),
          techniqueElement: "土",
          world: NEUTRAL,
          baseSpeedCapBps: BASE_CAP,
        },
        badConfig,
      ),
    ).toThrow(/修炼效率配置非法/)
  })
})
