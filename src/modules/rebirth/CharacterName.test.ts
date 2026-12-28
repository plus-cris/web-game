import { describe, expect, it, vi } from "vitest"
import { queryCharacterNamePool } from "./index.ts"
import { CharacterModule, createCharacterState } from "../character/index.ts"
import { createGameRuntime } from "../../app/createGameRuntime.ts"
import { previewGameSetup } from "../../app/generateGameSetup.ts"
import { generateTrueRandomName, generateTrueRandomSeed } from "../../ui/session/trueRandom.ts"

describe("修仙姓名库、角色姓名持久化与投胎同源预览", () => {
  it("姓名库 40 姓氏 × 60 名全部为纯中文非空且无重复", () => {
    const { surnames, givenNames, maxLength } = queryCharacterNamePool()
    expect(maxLength).toBe(16)
    expect(surnames).toHaveLength(40)
    expect(givenNames).toHaveLength(60)
    expect(new Set(surnames).size).toBe(40)
    expect(new Set(givenNames).size).toBe(60)
    for (const part of [...surnames, ...givenNames]) {
      expect(part).toMatch(/^[\u4e00-\u9fa5]+$/)
    }
  })

  it("createCharacterState / CharacterModule.restore 正确保存姓名并拒绝空白或超长", () => {
    const sample = previewGameSetup(314159)
    const characterModule = new CharacterModule()
    const named = createCharacterState(sample.innate, sample.initialLifespan.total, sample.initialAge, "  苏青冥  ")
    expect(named.name).toBe("苏青冥")
    expect(() => characterModule.restore(named)).not.toThrow()
    expect(characterModule.getState()?.name).toBe("苏青冥")

    const unnamed = createCharacterState(sample.innate, sample.initialLifespan.total, sample.initialAge)
    expect(unnamed.name).toBeUndefined()
    expect(() => characterModule.restore(unnamed)).not.toThrow()

    expect(() => createCharacterState(sample.innate, sample.initialLifespan.total, 0, "   ")).toThrow(RangeError)
    expect(() => createCharacterState(sample.innate, sample.initialLifespan.total, 0, "甲".repeat(17))).toThrow(RangeError)
    expect(() => characterModule.restore({ ...unnamed, name: "   " })).toThrow(RangeError)
    expect(() => characterModule.restore({ ...unnamed, name: "甲".repeat(17) })).toThrow(RangeError)
  })

  it("携带 characterName 开局零额外 RNG 消耗，且 previewGameSetup 与正式开局 100% 一致", () => {
    const seed = 314159
    const preview = previewGameSetup(seed)
    const unnamedRuntime = createGameRuntime({ seed })
    const namedRuntime = createGameRuntime({ seed, characterName: "顾听雪" })

    const unnamedSnap = unnamedRuntime.getSnapshot()
    const namedSnap = namedRuntime.getSnapshot()

    expect(namedSnap.player.character?.name).toBe("顾听雪")
    expect(unnamedSnap.player.character?.name).toBeUndefined()
    expect(namedSnap.rng).toEqual(unnamedSnap.rng)
    expect(namedSnap.player.character?.innate).toEqual(preview.innate)
    expect(namedSnap.player.character?.age).toBe(preview.initialAge)
    expect(namedSnap.player.character?.life.naturalLifespan).toBe(preview.initialLifespan.total)
    expect(namedSnap.world).toEqual(preview.world)

    unnamedRuntime.dispose()
    namedRuntime.dispose()
  })

  it("trueRandom 通过 crypto.getRandomValues 生成真随机种子与合法修仙姓名", () => {
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues")
    try {
      const seed = generateTrueRandomSeed()
      const name = generateTrueRandomName()
      expect(spy).toHaveBeenCalled()
      expect(Number.isSafeInteger(seed)).toBe(true)
      expect(seed).toBeGreaterThanOrEqual(1)
      expect(seed).toBeLessThanOrEqual(999_999_999)
      expect(name).toMatch(/^[\u4e00-\u9fa5]{2,6}$/)
    } finally {
      spy.mockRestore()
    }
  })
})
