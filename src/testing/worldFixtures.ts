import type { WorldState } from "../engine/world/world.types.ts"

/**
 * 统一世界 fixture（v0.13）：GameState.world 必填后，测试一律从这里
 * 派生，不在各测试文件散落手写对象。默认中性世界（灵气平常 +
 * 百宗并立）——两项加成均为零，是修炼效率结算的天然基准线。
 *
 * 工厂每次返回全新字面量，改写不污染其他用例。
 */
export function createTestWorld(): WorldState {
  return { qiConcentrationId: "灵气平常", backgroundId: "百宗并立" }
}
