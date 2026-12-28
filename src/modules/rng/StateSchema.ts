/**
 * RNG Module 的持久 State Slice（唯一 Owner：modules/rng）。
 *
 * state 即 mulberry32 的内部 32 位有符号整数。
 * 随存档序列化；恢复存档时原样回填，保证「同 state ⇒ 同后续序列」。
 */
export interface RngState {
  state: number
}

/** 从原始种子构建 RNG 状态（| 0 归一到 32 位有符号整数） */
export function createRngState(seed: number): RngState {
  return { state: seed | 0 }
}
