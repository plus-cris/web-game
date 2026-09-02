import type { GlobalModifiers } from "../engine/modifiers/modifier.types.ts"
import { NEUTRAL_CULTIVATION_GAIN } from "../systems/cultivation/globalModifiers.ts"

/**
 * 中性全局修正 fixture（v0.14）：multiplierBps 10000（×1），
 * 不关注倍率的测试统一从这里取，保证基础数值断言不受倍率机制影响。
 * 每次返回全新对象，改写不污染其他用例。
 */
export function createNeutralModifiers(): GlobalModifiers {
  return { cultivationGain: { ...NEUTRAL_CULTIVATION_GAIN } }
}
