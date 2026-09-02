import { describe, expect, it } from "vitest"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import type { WorldTablesConfig } from "../../engine/world/world.types.ts"
import { generateWorld } from "./generateWorld.ts"

/** 受控序列 RNG：next() 依次返回预设值——锁定抽取顺序与维度独立性 */
class SequenceRng implements RandomSource {
  private index = 0
  nextCalls = 0
  intCalls = 0
  chanceCalls = 0

  constructor(private readonly sequence: readonly number[]) {}

  next(): number {
    this.nextCalls++
    const value = this.sequence[this.index] ?? 0
    this.index++
    return value
  }

  int(): number {
    this.intCalls++
    return 0
  }

  chance(): boolean {
    this.chanceCalls++
    return true
  }
}

describe("generateWorld 随机流契约（v0.13）", () => {
  it("同 seed ⇒ 完全相同的世界（确定性）", () => {
    const first = generateWorld(new SeededRandom(20260901))
    const second = generateWorld(new SeededRandom(20260901))
    expect(first).toEqual(second)
  })

  it("恰好消耗两次 next()：与手动两次 next 后的状态一致，且不消耗 int/chance", () => {
    const spy = new SequenceRng([0.05, 0.999])
    generateWorld(spy)
    expect(spy.nextCalls).toBe(2)
    expect(spy.intCalls).toBe(0)
    expect(spy.chanceCalls).toBe(0)

    // 状态偏移视角：seeded 流上两次 next() 的终点 === generateWorld 的终点
    const consumedByGenerate = new SeededRandom(42)
    generateWorld(consumedByGenerate)
    const consumedManually = new SeededRandom(42)
    consumedManually.next()
    consumedManually.next()
    expect(consumedByGenerate.getState()).toBe(consumedManually.getState())
  })

  it("固定顺序：第一次 next() 决定灵气浓度，第二次决定世界背景", () => {
    // 生产浓度表权重 10/20/40/20/10（总 100）：
    // 0.05 → 5 ∈ [0,10) 灵气枯竭；0.999 → 99.9 ∈ [90,100) 黄金大世
    const world = generateWorld(new SequenceRng([0.05, 0.999]))
    expect(world).toEqual({ qiConcentrationId: "灵气枯竭", backgroundId: "黄金大世" })
  })

  it("两维度互不构成条件依赖：改第一次取值只动浓度，改第二次只动背景", () => {
    const base = generateWorld(new SequenceRng([0.05, 0.999]))

    const firstChanged = generateWorld(new SequenceRng([0.5, 0.999]))
    expect(firstChanged.qiConcentrationId).not.toBe(base.qiConcentrationId)
    expect(firstChanged.qiConcentrationId).toBe("灵气平常") // 50 ∈ [30,70)
    expect(firstChanged.backgroundId).toBe(base.backgroundId)

    const secondChanged = generateWorld(new SequenceRng([0.05, 0.15]))
    expect(secondChanged.qiConcentrationId).toBe(base.qiConcentrationId)
    expect(secondChanged.backgroundId).not.toBe(base.backgroundId)
    expect(secondChanged.backgroundId).toBe("散修为主") // 15 ∈ [10,30)
  })

  it("非法世界表 ⇒ RangeError", () => {
    const bad: WorldTablesConfig = {
      qiConcentration: {
        灵气枯竭: { weight: 0, speedBonusBps: -2000, speedCapBonusBps: -3000 },
        灵气稀薄: { weight: 0, speedBonusBps: -1000, speedCapBonusBps: -1500 },
        灵气平常: { weight: 0, speedBonusBps: 0, speedCapBonusBps: 0 },
        灵气浓郁: { weight: 0, speedBonusBps: 1000, speedCapBonusBps: 1500 },
        灵气极盛: { weight: 0, speedBonusBps: 2000, speedCapBonusBps: 3000 },
      },
      background: {
        传承断绝: { weight: 10, speedBonusBps: -1000, speedCapBonusBps: -2000 },
        散修为主: { weight: 20, speedBonusBps: -500, speedCapBonusBps: -1000 },
        百宗并立: { weight: 40, speedBonusBps: 0, speedCapBonusBps: 0 },
        道法昌盛: { weight: 20, speedBonusBps: 500, speedCapBonusBps: 1000 },
        黄金大世: { weight: 10, speedBonusBps: 1000, speedCapBonusBps: 2000 },
      },
    }
    expect(() => generateWorld(new SeededRandom(1), bad)).toThrow(/世界参数配置非法/)
  })

  it("WorldState 可 JSON 序列化往返", () => {
    const world = generateWorld(new SeededRandom(7))
    expect(JSON.parse(JSON.stringify(world))).toEqual(world)
  })
})

describe("generateWorld 加权分布（生产表，统计容差）", () => {
  /**
   * 权重 10/20/40/20/10 ⇒ 期望频率 0.10/0.20/0.40/0.20/0.10。
   * 10000 样本下二项标准差最大约 0.005，容差 0.02 留足余量；
   * 双维度各自断言（两条独立序列的消费位置不重叠）。
   */
  it("10000 局：两维度各档频率均落在期望 ±0.02", () => {
    const runs = 10_000
    const expected: Record<string, number> = {
      灵气枯竭: 0.1,
      灵气稀薄: 0.2,
      灵气平常: 0.4,
      灵气浓郁: 0.2,
      灵气极盛: 0.1,
      传承断绝: 0.1,
      散修为主: 0.2,
      百宗并立: 0.4,
      道法昌盛: 0.2,
      黄金大世: 0.1,
    }
    const counts: Record<string, number> = {}
    for (let index = 0; index < runs; index++) {
      const world = generateWorld(new SeededRandom(index))
      counts[world.qiConcentrationId] = (counts[world.qiConcentrationId] ?? 0) + 1
      counts[world.backgroundId] = (counts[world.backgroundId] ?? 0) + 1
    }
    expect(Object.keys(counts)).toHaveLength(10)
    for (const [id, count] of Object.entries(counts)) {
      // 键缺失时 expected[id] 为 undefined，?? NaN 让断言必然失败并指明坏键
      const rate = expected[id] ?? Number.NaN
      expect(Math.abs(count / runs - rate)).toBeLessThanOrEqual(0.02)
    }
  }, 20_000)
})
