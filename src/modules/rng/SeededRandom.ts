import type { RandomSource } from "./RandomSource.ts"

/**
 * mulberry32 种子随机数实现。
 *
 * 为什么选 mulberry32：算法极小（<10 行）、质量对游戏随机足够、
 * 无第三方依赖；同 state ⇒ 完全相同的输出序列。
 */
export class SeededRandom implements RandomSource {
  private state: number

  constructor(initialState: number) {
    this.state = initialState | 0
  }

  next(): number {
    // mulberry32。所有位运算保持在 32 位内，跨平台结果一致。
    this.state = (this.state + 0x6d2b79f5) | 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }

  /** next() ∈ [0, 1)，因此 p=1 恒真、p=0 恒假，且与加权选择共享同一条确定性序列 */
  chance(probability: number): boolean {
    return this.next() < probability
  }

  /** 导出内部状态，供写回 GameState.rng */
  getState(): number {
    return this.state
  }
}
