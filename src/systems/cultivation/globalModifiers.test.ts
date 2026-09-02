import { describe, expect, it } from "vitest"
import { CULTIVATION_EFFICIENCY_CONFIG } from "../../data/cultivation-efficiency.ts"
import type { Element } from "../../engine/CharacterProfile.ts"
import { createInitialState } from "../../engine/GameState.ts"
import type { WorldState } from "../../engine/world/world.types.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { calculatePracticeEfficiency } from "./practiceEfficiency.ts"
import { deriveGlobalModifiers, NEUTRAL_CULTIVATION_GAIN } from "./globalModifiers.ts"

function stateWith(overrides: { mainRootElement?: Element; world?: WorldState } = {}) {
  const innate = createTestInnateProfile(
    overrides.mainRootElement === undefined ? {} : { mainRootElement: overrides.mainRootElement },
  )
  return createInitialState({
    world: overrides.world ?? createTestWorld(),
    naturalLifespan: 80,
    seed: 1,
    innate,
  })
}

describe("deriveGlobalModifiers（v0.14 全局修正派生）", () => {
  it("v0.14 暂定规则：主灵根为功法五行 + defaultBaseSpeedCapBps + 无临时加成", () => {
    const state = stateWith({ mainRootElement: "火" })
    const modifiers = deriveGlobalModifiers(state)

    const expected = calculatePracticeEfficiency({
      affinity: state.player.innate.affinity,
      techniqueElement: "火",
      world: state.world,
      baseSpeedCapBps: CULTIVATION_EFFICIENCY_CONFIG.defaultBaseSpeedCapBps,
      otherSpeedBonusBps: 0,
    })
    expect(modifiers).toEqual({
      cultivationGain: {
        techniqueElement: "火",
        multiplierBps: expected.finalMultiplierBps,
        speedCapBps: expected.speedCapBps,
      },
    })
  })

  it("不复制公式：multiplierBps / speedCapBps 与 calculatePracticeEfficiency 逐字段一致", () => {
    const state = stateWith({})
    const breakdown = calculatePracticeEfficiency({
      affinity: state.player.innate.affinity,
      techniqueElement: state.player.innate.mainRootElement,
      world: state.world,
      baseSpeedCapBps: CULTIVATION_EFFICIENCY_CONFIG.defaultBaseSpeedCapBps,
    })
    expect(deriveGlobalModifiers(state).cultivationGain.multiplierBps).toBe(
      breakdown.finalMultiplierBps,
    )
    expect(deriveGlobalModifiers(state).cultivationGain.speedCapBps).toBe(breakdown.speedCapBps)
  })

  it("默认测试命格（土主灵根 + 中性世界）⇒ 倍率 12830（亲和 707.5 × 4）", () => {
    // native = 10000 + 2830 + 0 = 12830；cap = 15000 + 4245 = 19245 > native
    expect(deriveGlobalModifiers(stateWith({}))).toEqual({
      cultivationGain: { techniqueElement: "土", multiplierBps: 12830, speedCapBps: 19245 },
    })
  })

  it("注入 cultivationGain 快照 ⇒ 跳过派生原样返回（测试注入通道）", () => {
    const injected = { techniqueElement: "金", multiplierBps: 11320, speedCapBps: 11320 } as const
    expect(deriveGlobalModifiers(stateWith({}), { cultivationGain: injected })).toEqual({
      cultivationGain: injected,
    })
  })

  it("runtimeConfig 覆盖派生输入：techniqueElement / baseSpeedCapBps / otherSpeedBonusBps", () => {
    const state = stateWith({ mainRootElement: "土" })
    const overridden = deriveGlobalModifiers(state, {
      techniqueElement: "水",
      baseSpeedCapBps: 20000,
      otherSpeedBonusBps: 1000,
    })
    const expected = calculatePracticeEfficiency({
      affinity: state.player.innate.affinity,
      techniqueElement: "水",
      world: state.world,
      baseSpeedCapBps: 20000,
      otherSpeedBonusBps: 1000,
    })
    expect(overridden.cultivationGain.techniqueElement).toBe("水")
    expect(overridden.cultivationGain.multiplierBps).toBe(expected.finalMultiplierBps)
  })

  it("世界事实参与派生：极盛黄金大世倍率高于枯竭断绝世界", () => {
    const rich = deriveGlobalModifiers(
      stateWith({ world: { qiConcentrationId: "灵气极盛", backgroundId: "黄金大世" } }),
    )
    const poor = deriveGlobalModifiers(
      stateWith({ world: { qiConcentrationId: "灵气枯竭", backgroundId: "传承断绝" } }),
    )
    expect(rich.cultivationGain.multiplierBps).toBeGreaterThan(
      poor.cultivationGain.multiplierBps,
    )
  })

  it("纯函数：不修改输入、同输入同输出、零 RNG（无随机源参与）", () => {
    const state = deepFreeze(stateWith({}))
    const a = deriveGlobalModifiers(state)
    const b = deriveGlobalModifiers(state)
    expect(a).toEqual(b)
    expect(state.player.innate.mainRootElement).toBe("土")
    expect(state.world).toEqual(createTestWorld())
  })

  it("中性快照常量：multiplierBps === speedCapBps === 10000（×1 口径）", () => {
    expect(NEUTRAL_CULTIVATION_GAIN.multiplierBps).toBe(10000)
    expect(NEUTRAL_CULTIVATION_GAIN.speedCapBps).toBe(10000)
  })
})
