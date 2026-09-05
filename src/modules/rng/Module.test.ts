import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/bus/CoreBus.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { runQuery } from "../../core/contracts/query.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import {
  BusRandomSource,
  RngModule,
  createRngState,
  rngChance,
  rngInt,
  rngNext,
  rngSeed,
  rngStateQuery,
} from "./index.ts"

function 建装配(seed: number): { bus: CoreBus; module: RngModule } {
  const bus = new CoreBus()
  const module = new RngModule(createRngState(seed))
  module.register(bus)
  return { bus, module }
}

describe("RngModule", () => {
  it("与旧 SeededRandom 同 seed 逐位一致（行为兼容锚点）", () => {
    const { bus } = 建装配(42)
    const legacy = new SeededRandom(42)
    for (let i = 0; i < 100; i++) {
      expect(bus.dispatchCommand(issueCommand(rngNext, undefined))).toBe(legacy.next())
    }
    expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual({
      state: legacy.getState(),
    })
  })

  it("int / chance 与旧实现一致（组合消耗同一条流）", () => {
    const { bus } = 建装配(314159)
    const legacy = new SeededRandom(314159)
    expect(bus.dispatchCommand(issueCommand(rngInt, { min: 5, max: 10 }))).toBe(
      legacy.int(5, 10),
    )
    expect(bus.dispatchCommand(issueCommand(rngChance, { probability: 0.37 }))).toBe(
      legacy.chance(0.37),
    )
    expect(bus.dispatchCommand(issueCommand(rngNext, undefined))).toBe(legacy.next())
  })

  it("每次取数立即推进内部状态（无 dispatch 首尾窗口）", () => {
    const { bus, module } = 建装配(7)
    const before = module.getState().state
    bus.dispatchCommand(issueCommand(rngNext, undefined))
    expect(module.getState().state).not.toBe(before)
  })

  it("rng.state 查询只读：重复读取不推进", () => {
    const { bus } = 建装配(9)
    const first = bus.executeQuery(runQuery(rngStateQuery, undefined))
    const second = bus.executeQuery(runQuery(rngStateQuery, undefined))
    expect(first).toEqual(second)
  })

  it("rng.seed 重建随机流；restore 回填存档状态", () => {
    const { bus, module } = 建装配(100)
    bus.dispatchCommand(issueCommand(rngNext, undefined))
    const consumed = module.getState()
    const afterConsume = bus.dispatchCommand(issueCommand(rngNext, undefined))

    module.restore(consumed)
    expect(bus.dispatchCommand(issueCommand(rngNext, undefined))).toBe(afterConsume)

    bus.dispatchCommand(issueCommand(rngSeed, { seed: 100 }))
    const fresh = new SeededRandom(100)
    expect(bus.dispatchCommand(issueCommand(rngNext, undefined))).toBe(fresh.next())
  })

  it("BusRandomSource 桥接：接口方法与直连命令消耗同一条流", () => {
    const { bus } = 建装配(2026)
    const source = new BusRandomSource(bus)
    const legacy = new SeededRandom(2026)
    expect(source.next()).toBe(legacy.next())
    expect(source.int(1, 6)).toBe(legacy.int(1, 6))
    expect(source.chance(0.5)).toBe(legacy.chance(0.5))
    expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual({
      state: legacy.getState(),
    })
  })

  it("重复注册显式失败（唯一 Owner）", () => {
    const { bus } = 建装配(1)
    const second = new RngModule(createRngState(2))
    expect(() => second.register(bus)).toThrow()
  })
})
