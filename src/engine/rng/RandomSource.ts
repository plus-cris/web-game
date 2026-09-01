/**
 * 引擎唯一的随机源接口。
 *
 * 引擎层禁止 Math.random()（AGENTS.md §3b），所有随机必须经由注入的
 * RandomSource，以保证「同 seed + 同输入序列 ⇒ 同局面」。
 */
export interface RandomSource {
  /** 返回 [0, 1) 内的浮点数 */
  next(): number
  /** 返回 [min, max] 闭区间内的整数 */
  int(min: number, max: number): number
  /** 以 probability（0~1）的概率返回 true */
  chance(probability: number): boolean
}
