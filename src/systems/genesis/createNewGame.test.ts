import { describe, expect, it } from "vitest"
import { createNewGame } from "./createNewGame.ts"
import { reincarnate } from "../reincarnation/reincarnation.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { LIFE_CONFIG } from "../../data/life.ts"

/**
 * 生产新游戏工厂的核心契约：投胎与人生共用一条 RNG 流——
 * 人生起点 = 投胎消耗后的 RNG 状态，而非从原始 seed 重新起步。
 */
describe("createNewGame", () => {
  it("投胎结果完整写入 player.innate（与手动 reincarnate 逐字段一致）", () => {
    const state = createNewGame({ seed: 20260901 })

    const rng = new SeededRandom(20260901)
    const expected = reincarnate(rng)

    expect(state.player.innate).toEqual(expected)
  })

  it("人生 RNG 从投胎消耗后的状态起步（一条连续命运流）", () => {
    const state = createNewGame({ seed: 20260901 })

    const rng = new SeededRandom(20260901)
    reincarnate(rng)

    expect(state.rng.state).toBe(rng.getState())
    expect(state.rng.state).not.toBe(new SeededRandom(20260901).getState())
  })

  it("同 seed ⇒ 完全相同的 GameState；不同 seed ⇒ 不同", () => {
    const a = createNewGame({ seed: 42 })
    const b = createNewGame({ seed: 42 })
    const c = createNewGame({ seed: 43 })

    expect(a).toEqual(b)
    expect(a.player.innate).not.toEqual(c.player.innate)
    expect(a.rng.state).not.toBe(c.rng.state)
  })

  it("支持注入小型 LifeConfig，默认沿用 LIFE_CONFIG", () => {
    const short = createNewGame({ seed: 1, life: { lifespan: 3 } })
    expect(short.player.life.lifespan).toBe(3)

    const standard = createNewGame({ seed: 1 })
    expect(standard.player.life.lifespan).toBe(LIFE_CONFIG.lifespan)
  })

  it("初始状态字段完整：时间 0 / 凡人 / 空历史 / 无 flag", () => {
    const state = createNewGame({ seed: 9 })

    expect(state.time).toEqual({ year: 0 })
    expect(state.player.age).toBe(0)
    expect(state.player.cultivation).toEqual({ stage: "fanren", phase: null, exp: 0 })
    expect(state.player.life.status).toBe("alive")
    expect(state.eventHistory.occurrences).toEqual({})
    expect(state.flags).toEqual({})
  })
})
