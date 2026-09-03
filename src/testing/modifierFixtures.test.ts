import { describe, expect, it } from "vitest"
import { NEUTRAL_CULTIVATION_GAIN } from "../systems/cultivation/globalModifiers.ts"
import { createFlatMultiplierModifiers, createNeutralModifiers } from "./modifierFixtures.ts"

describe("modifierFixtures（全局修正 fixture）", () => {
  it("createNeutralModifiers 恒为 ×1 中性口径（与 NEUTRAL_CULTIVATION_GAIN 逐字段一致）", () => {
    expect(createNeutralModifiers()).toEqual({ cultivationGain: NEUTRAL_CULTIVATION_GAIN })
  })

  it("createFlatMultiplierModifiers：无功法来源，cap = 倍率（不截断）", () => {
    expect(createFlatMultiplierModifiers(11320)).toEqual({
      cultivationGain: {
        techniqueId: null,
        techniqueElement: null,
        techniqueGrade: null,
        techniqueSpeedBonusBps: 0,
        multiplierBps: 11320,
        speedCapBps: 11320,
      },
    })
  })

  it("两个工厂每次返回全新对象（实例间不共享引用）", () => {
    const a = createFlatMultiplierModifiers(10000)
    const b = createFlatMultiplierModifiers(10000)
    expect(a).not.toBe(b)
    expect(a.cultivationGain).not.toBe(b.cultivationGain)
    expect(createNeutralModifiers()).not.toBe(createNeutralModifiers())
  })
})
