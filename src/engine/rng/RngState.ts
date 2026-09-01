/**
 * RNG 的可序列化状态（AGENTS.md §3b：随机状态属于 GameState，
 * 必须随存档一起保存与恢复）。
 *
 * state 即 mulberry32 的内部 32 位整数，纯数据、无函数。
 */
export interface RngState {
  state: number
}

export function createRngState(seed: number): RngState {
  // | 0 归一到 32 位有符号整数，保证与 SeededRandom 内部状态同构
  return { state: seed | 0 }
}
