import { describe, expect, it } from "vitest"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { getStemElement } from "./elements.ts"
import { reincarnate } from "./reincarnation.ts"

describe("reincarnate", () => {
  it("返回完整投胎结果，主灵根严格取日干五行", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const result = reincarnate(new SeededRandom(seed))

      expect(result.mainRootElement).toBe(getStemElement(result.bazi.day.stem))
      expect(result.dayTier).toBeGreaterThanOrEqual(1)
      expect(result.dayTier).toBeLessThanOrEqual(5)
      expect(result.sameElementCount).toBeGreaterThanOrEqual(1)
      expect(result.sameElementCount).toBeLessThanOrEqual(8)
      expect(Object.keys(result.affinity).sort()).toEqual(["earth", "fire", "metal", "water", "wood"])
      expect(Object.keys(result.attributes).sort()).toEqual(["charisma", "constitution", "intelligence", "luck", "willpower"])
    }
  })

  it("同一 seed 产生完全相同的 ReincarnationResult", () => {
    const first = reincarnate(new SeededRandom(8675309))
    const second = reincarnate(new SeededRandom(8675309))

    expect(first).toEqual(second)
  })
})
