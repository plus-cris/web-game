import { describe, expect, it } from "vitest"
import { TECHNIQUE_TABLE } from "../../data/techniques.ts"
import type { Element } from "../../engine/CharacterProfile.ts"
import type { GameState } from "../../engine/GameState.ts"
import type { TechniqueTableConfig } from "../../engine/techniques/technique.types.ts"
import type { WorldState } from "../../engine/world/world.types.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"
import { deepFreeze } from "../../testing/deepFreeze.ts"
import { calculatePracticeEfficiency } from "./practiceEfficiency.ts"
import { deriveGlobalModifiers, NEUTRAL_CULTIVATION_GAIN } from "./globalModifiers.ts"

function stateWith(overrides: { mainRootElement?: Element; world?: WorldState } = {}) {
  const innate = createTestInnateProfile(
    overrides.mainRootElement === undefined ? {} : { mainRootElement: overrides.mainRootElement },
  )
  return createTestGameState({
    world: overrides.world ?? createTestWorld(),
    player: { innate },
  })
}

/** 手动塞入主修功法的 state（绕过事件链，聚焦派生函数本身） */
function stateWithActiveTechnique(
  activeTechniqueId: string,
  overrides: { mainRootElement?: Element; world?: WorldState } = {},
): GameState {
  const innate = createTestInnateProfile(
    overrides.mainRootElement === undefined ? {} : { mainRootElement: overrides.mainRootElement },
  )
  return createTestGameState({
    world: overrides.world ?? createTestWorld(),
    player: {
      innate,
      techniques: { knownTechniqueIds: [activeTechniqueId], activeTechniqueId },
    },
  })
}

describe("deriveGlobalModifiers（v0.15 全局修正派生）", () => {
  describe("无主修功法 ⇒ 中性快照，亲和 / 世界 / 主灵根一律不参与", () => {
    it("初始状态（未学功法）⇒ multiplierBps === speedCapBps === 10000，功法事实字段全空", () => {
      expect(deriveGlobalModifiers(stateWith({}))).toEqual({
        cultivationGain: NEUTRAL_CULTIVATION_GAIN,
      })
      expect(NEUTRAL_CULTIVATION_GAIN).toEqual({
        techniqueId: null,
        techniqueElement: null,
        techniqueGrade: null,
        techniqueSpeedBonusBps: 0,
        multiplierBps: 10000,
        speedCapBps: 10000,
      })
    })

    it("主灵根不得冒充功法五行：火 / 水主灵根的无功法状态都严格 10000", () => {
      for (const element of ["火", "水"] as const) {
        const modifiers = deriveGlobalModifiers(stateWith({ mainRootElement: element }))
        expect(modifiers.cultivationGain.techniqueElement).toBeNull()
        expect(modifiers.cultivationGain.multiplierBps).toBe(10000)
      }
    })

    it("世界参数不参与：极盛黄金大世与枯竭断绝世界的中性倍率完全相同", () => {
      const rich = deriveGlobalModifiers(
        stateWith({ world: { qiConcentrationId: "灵气极盛", backgroundId: "黄金大世" } }),
      )
      const poor = deriveGlobalModifiers(
        stateWith({ world: { qiConcentrationId: "灵气枯竭", backgroundId: "传承断绝" } }),
      )
      expect(rich).toEqual(poor)
      expect(rich.cultivationGain.multiplierBps).toBe(10000)
      expect(poor.cultivationGain.multiplierBps).toBe(10000)
    })

    it("亲和度不参与：极端亲和 fixture（水 -12.5 与 土 707.5 共存）下仍 10000", () => {
      // 测试命格 earth 亲和 707.5：若有功法会 +2830 速度加成；
      // 无功法时该差异完全不进入结算，即为「不读亲和」的直接证据
      const modifiers = deriveGlobalModifiers(stateWith({}))
      expect(modifiers.cultivationGain.multiplierBps).toBe(10000)
    })
  })

  describe("有主修功法 ⇒ 功法表驱动结算", () => {
    it("凡品基础功法恰好 +1000 BPS：土功法 + 中性世界 ⇒ 12830 → 13830", () => {
      // native = 10000 + earth 亲和 707.5×4 = 12830；cap = 15000 + 707.5×6 = 19245
      // uncapped = 12830 + 1000 = 13830 < cap ⇒ final = 13830（加成恰好体现）
      const modifiers = deriveGlobalModifiers(stateWithActiveTechnique("厚土培元功"))
      expect(modifiers.cultivationGain).toEqual({
        techniqueId: "厚土培元功",
        techniqueElement: "土",
        techniqueGrade: "凡品",
        techniqueSpeedBonusBps: 1000,
        multiplierBps: 13830,
        speedCapBps: 19245,
      })
    })

    it("倍率读取功法 element 而非角色主灵根：土主灵根修木功法 ⇒ 走 wood 亲和通道", () => {
      // 主灵根土（earth 707.5）若被误读 ⇒ 13830；正确读功法木（wood 215）
      // ⇒ native 10860 + 1000 = 11860 —— 两值明确区分，锁定五行来源
      const modifiers = deriveGlobalModifiers(stateWithActiveTechnique("青木引气诀"))
      expect(modifiers.cultivationGain.techniqueElement).toBe("木")
      expect(modifiers.cultivationGain.multiplierBps).toBe(11860)
    })

    it("功法加成与其他加成统一受 speedCapBps 截断（未来丹药通道同一上限）", () => {
      // 极盛黄金大世：native 15830、cap 24245；注入 100000 临时加成 ⇒
      // uncapped 远超上限 ⇒ final 恰为 cap——功法 +1000 与临时加成一起被截断
      const state = stateWithActiveTechnique("厚土培元功", {
        world: { qiConcentrationId: "灵气极盛", backgroundId: "黄金大世" },
      })
      const modifiers = deriveGlobalModifiers(state, { otherSpeedBonusBps: 100000 })
      expect(modifiers.cultivationGain.speedCapBps).toBe(24245)
      expect(modifiers.cultivationGain.multiplierBps).toBe(24245)
    })

    it("不复制公式：与 calculatePracticeEfficiency（功法 element + cap + bonus）逐字段一致", () => {
      const state = stateWithActiveTechnique("白帝纳气诀")
      const expected = calculatePracticeEfficiency({
        affinity: state.player.innate.affinity,
        techniqueElement: "金",
        world: state.world,
        baseSpeedCapBps: 15000,
        otherSpeedBonusBps: 1000,
      })
      const modifiers = deriveGlobalModifiers(state)
      expect(modifiers.cultivationGain.multiplierBps).toBe(expected.finalMultiplierBps)
      expect(modifiers.cultivationGain.speedCapBps).toBe(expected.speedCapBps)
    })

    it("世界事实参与派生：同功法下极盛黄金大世倍率高于枯竭断绝世界", () => {
      const rich = deriveGlobalModifiers(
        stateWithActiveTechnique("厚土培元功", {
          world: { qiConcentrationId: "灵气极盛", backgroundId: "黄金大世" },
        }),
      )
      const poor = deriveGlobalModifiers(
        stateWithActiveTechnique("厚土培元功", {
          world: { qiConcentrationId: "灵气枯竭", backgroundId: "传承断绝" },
        }),
      )
      expect(rich.cultivationGain.multiplierBps).toBeGreaterThan(
        poor.cultivationGain.multiplierBps,
      )
    })

    it("注入功法表生效：改表数值 ⇒ 派生跟随表（ resolver 层不硬编码功法参数）", () => {
      const boosted: TechniqueTableConfig = {
        techniques: TECHNIQUE_TABLE.techniques.map((technique) =>
          technique.id === "厚土培元功"
            ? { ...technique, cultivationSpeedBonusBps: 2000 }
            : technique,
        ),
        mainRootTechniqueByElement: TECHNIQUE_TABLE.mainRootTechniqueByElement,
      }
      const modifiers = deriveGlobalModifiers(stateWithActiveTechnique("厚土培元功"), {
        techniques: boosted,
      })
      expect(modifiers.cultivationGain.techniqueSpeedBonusBps).toBe(2000)
      expect(modifiers.cultivationGain.multiplierBps).toBe(14830)
    })

    it("未知功法 ID ⇒ 立即抛 RangeError（快速失败，不静默回退）", () => {
      expect(() => deriveGlobalModifiers(stateWithActiveTechnique("不存在功法"))).toThrow(
        /未知功法 ID/,
      )
    })
  })

  it("注入 cultivationGain 快照 ⇒ 跳过派生原样返回（测试注入通道）", () => {
    const injected = {
      techniqueId: null,
      techniqueElement: null,
      techniqueGrade: null,
      techniqueSpeedBonusBps: 0,
      multiplierBps: 11320,
      speedCapBps: 11320,
    } as const
    // 无功法与有功法两种 state 都必须被注入快照短路（跳过派生全流程）
    expect(deriveGlobalModifiers(stateWith({}), { cultivationGain: injected })).toEqual({
      cultivationGain: injected,
    })
    expect(
      deriveGlobalModifiers(stateWithActiveTechnique("厚土培元功"), {
        cultivationGain: injected,
      }),
    ).toEqual({ cultivationGain: injected })
  })

  it("纯函数：不修改输入、同输入同输出、零 RNG（无随机源参与）", () => {
    const frozen = deepFreeze(stateWithActiveTechnique("厚土培元功"))
    const a = deriveGlobalModifiers(frozen)
    const b = deriveGlobalModifiers(frozen)
    expect(a).toEqual(b)
    expect(frozen.player.acquired.techniques.activeTechniqueId).toBe("厚土培元功")
  })
})
