import { describe, expect, it } from "vitest"
import { deriveSimulationSeed, MAX_SIMULATION_RUNS } from "./seed.ts"

describe("deriveSimulationSeed", () => {
  it("相同 master seed 与 runIndex 永远派生相同的数值 seed", () => {
    expect(deriveSimulationSeed("genesis-balance-v1", 42)).toBe(
      deriveSimulationSeed("genesis-balance-v1", 42),
    )
  })

  it("同一次模拟中连续 runIndex 派生不同 seed", () => {
    const seeds = [0, 1, 2].map((runIndex) =>
      deriveSimulationSeed("genesis-balance-v1", runIndex),
    )
    expect(new Set(seeds).size).toBe(3)
  })

  it("在 32 位边界索引上仍派生不同 seed", () => {
    const indices = [0, 1, 0x7fff_ffff, 0xffff_fffe, 0xffff_ffff]
    const seeds = indices.map((runIndex) =>
      deriveSimulationSeed("genesis-balance-v1", runIndex),
    )

    expect(new Set(seeds).size).toBe(indices.length)
  })

  it("同一 master seed 的前 100000 个 run seed 无重复", () => {
    const seeds = new Set<number>()
    for (let runIndex = 0; runIndex < 100_000; runIndex++) {
      seeds.add(deriveSimulationSeed("large-simulation", runIndex))
    }

    expect(seeds.size).toBe(100_000)
  })

  it("不同 master seed 在同一 runIndex 派生不同 seed", () => {
    expect(deriveSimulationSeed("balance-a", 10)).not.toBe(
      deriveSimulationSeed("balance-b", 10),
    )
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "拒绝非法 runIndex：%s",
    (runIndex) => {
      expect(() => deriveSimulationSeed("seed", runIndex)).toThrow(
        "runIndex 必须为非负安全整数",
      )
    },
  )

  it("拒绝超出 32 位派生空间的 runIndex", () => {
    expect(() => deriveSimulationSeed("seed", MAX_SIMULATION_RUNS)).toThrow(
      "不超过",
    )
  })
})
