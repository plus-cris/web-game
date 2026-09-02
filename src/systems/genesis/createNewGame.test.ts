import { describe, expect, it } from "vitest"
import { createNewGame } from "./createNewGame.ts"
import { generateCharacterGenesis } from "./generateCharacterGenesis.ts"
import { reincarnate } from "../reincarnation/reincarnation.ts"
import { calculateInitialLifespan } from "../life/calculateInitialLifespan.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { LIFE_CONFIG } from "../../data/life.ts"
import type { LifeConfig } from "../life/life.types.ts"

/** 锁定寿元的测试 LifeConfig：偏移与体质系数归零，寿元恒等于 n */
function fixedLife(n: number): LifeConfig {
  return { baseLifespan: n, randomOffsetMin: 0, randomOffsetMax: 0, constitutionFactor: 0 }
}

/**
 * 生产新游戏工厂的核心契约（v0.12）：
 * - 投胎 → 初始寿元抽取 → 人生开局共用一条 RNG 流；
 * - 人生起点 = 寿元抽取（恰好一次 rng.int）后的 RNG 状态；
 * - naturalLifespan === lifespanLimit 开局成立，寿元由体质参与结算。
 */
describe("createNewGame", () => {
  it("投胎结果完整写入 player.innate（与手动 reincarnate 逐字段一致）", () => {
    const state = createNewGame({ seed: 20260901 })

    const rng = new SeededRandom(20260901)
    const expected = reincarnate(rng)

    expect(state.player.innate).toEqual(expected)
  })

  it("人生 RNG 从寿元抽取消耗后的状态起步（一条连续命运流）", () => {
    const state = createNewGame({ seed: 20260901 })

    // 手动复算：投胎消耗 + 寿元抽取恰好一次 rng.int(-5, 5)
    const rng = new SeededRandom(20260901)
    const innate = reincarnate(rng)
    calculateInitialLifespan(innate.attributes.constitution, rng, LIFE_CONFIG)

    expect(state.rng.state).toBe(rng.getState())
    expect(state.rng.state).not.toBe(new SeededRandom(20260901).getState())
  })

  it("寿元写入正确：naturalLifespan === lifespanLimit，且等于生产链结算值", () => {
    const state = createNewGame({ seed: 20260901 })

    const rng = new SeededRandom(20260901)
    const { initialLifespan } = generateCharacterGenesis(rng)

    expect(state.player.life.naturalLifespan).toBe(initialLifespan.total)
    expect(state.player.life.lifespanLimit).toBe(initialLifespan.total)
    expect(state.player.life.naturalLifespan).toBe(
      LIFE_CONFIG.baseLifespan
        + initialLifespan.randomOffset
        + state.player.innate.attributes.constitution * LIFE_CONFIG.constitutionFactor,
    )
  })

  it("默认配置寿元落在理论范围内（70 ± 5 + 体质×1 ⇒ 62~98）", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const state = createNewGame({ seed })
      const lifespan = state.player.life.naturalLifespan
      expect(Number.isInteger(lifespan)).toBe(true)
      expect(lifespan).toBeGreaterThanOrEqual(62)
      expect(lifespan).toBeLessThanOrEqual(98)
    }
  })

  it("同 seed ⇒ 完全相同的 GameState；不同 seed ⇒ 不同", () => {
    const a = createNewGame({ seed: 42 })
    const b = createNewGame({ seed: 42 })
    const c = createNewGame({ seed: 43 })

    expect(a).toEqual(b)
    expect(a.player.innate).not.toEqual(c.player.innate)
    expect(a.rng.state).not.toBe(c.rng.state)
  })

  it("支持注入小型 LifeConfig（锁定寿元 3），默认沿用 LIFE_CONFIG", () => {
    const short = createNewGame({ seed: 1, life: fixedLife(3) })
    expect(short.player.life.naturalLifespan).toBe(3)
    expect(short.player.life.lifespanLimit).toBe(3)

    const standard = createNewGame({ seed: 1 })
    const rng = new SeededRandom(1)
    const { initialLifespan } = generateCharacterGenesis(rng)
    expect(standard.player.life.naturalLifespan).toBe(initialLifespan.total)
  })

  it("初始状态字段完整：时间 0 / 凡人 / 空历史 / 无 flag", () => {
    const state = createNewGame({ seed: 9 })

    expect(state.time).toEqual({ year: 0 })
    expect(state.player.age).toBe(0)
    expect(state.player.cultivation).toEqual({ stage: "凡人", phase: null, exp: 0 })
    expect(state.player.life.status).toBe("alive")
    expect(state.player.life.death).toBeNull()
    expect(state.eventHistory.occurrences).toEqual({})
    expect(state.flags).toEqual({})
  })

  it("GameState 可 JSON 序列化且往返无损（含寿元字段）", () => {
    const state = createNewGame({ seed: 7 })
    const restored: typeof state = JSON.parse(JSON.stringify(state))
    expect(restored).toEqual(state)
  })
})
