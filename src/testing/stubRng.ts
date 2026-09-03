import type { RandomSource } from "../engine/rng/RandomSource.ts"

/**
 * 统一桩 RNG（测试结构精简切片 2）：预置 next() 序列 + 分方法消耗计数。
 *
 * - next() 按构造序列依序返回，耗尽后回退 0（不接入 SeededRandom，只服务断言）；
 * - int / chance 与生产工具同口径派生自 next()，并各自计数——
 *   断言「某些路径零 int / 零 chance 调用」时读 intCalls / chanceCalls；
 * - consumed = nextCalls：随机消耗模式的统一读数。
 *
 * 替代各测试文件内散落的 StubRng / CountingRng 本地副本；
 * 每个用例各自 new，实例间不共享状态。
 */
export class StubRng implements RandomSource {
  private index = 0
  nextCalls = 0
  intCalls = 0
  chanceCalls = 0

  constructor(private readonly values: readonly number[]) {}

  next(): number {
    this.nextCalls++
    const value = this.values[this.index]
    this.index++
    return value ?? 0
  }

  int(min: number, max: number): number {
    this.intCalls++
    return min + Math.floor(this.next() * (max - min + 1))
  }

  chance(probability: number): boolean {
    this.chanceCalls++
    return this.next() < probability
  }

  get consumed(): number {
    return this.nextCalls
  }
}
