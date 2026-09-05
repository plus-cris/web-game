import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/bus/CoreBus.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { reincarnate } from "../../systems/reincarnation/reincarnation.ts"
import { RngModule, createRngState } from "../rng/index.ts"
import { ReincarnationModule, reincarnationReincarnate } from "./index.ts"

function 建装配(seed: number): CoreBus {
  const bus = new CoreBus()
  new RngModule(createRngState(seed)).register(bus)
  new ReincarnationModule().register(bus)
  return bus
}

describe("ReincarnationModule", () => {
  it("同 seed 与旧 reincarnate 逐字段一致（行为兼容锚点，多 seed）", () => {
    for (const seed of [42, 314159, 2026]) {
      const bus = 建装配(seed)
      const viaBus = bus.dispatchCommand(issueCommand(reincarnationReincarnate, undefined))
      const legacy = reincarnate(new SeededRandom(seed))
      expect(viaBus).toEqual(legacy)
    }
  })

  it("重复投胎可多次调用：每次独立生成，消耗同一条流", () => {
    const bus = 建装配(7)
    const first = bus.dispatchCommand(issueCommand(reincarnationReincarnate, undefined))
    const second = bus.dispatchCommand(issueCommand(reincarnationReincarnate, undefined))
    const legacy = new SeededRandom(7)
    expect(first).toEqual(reincarnate(legacy))
    expect(second).toEqual(reincarnate(legacy))
  })
})
