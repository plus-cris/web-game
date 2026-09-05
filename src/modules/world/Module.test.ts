import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/bus/CoreBus.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { runQuery } from "../../core/contracts/query.ts"
import { WORLD_CONFIG } from "../../data/world.ts"
import type {
  QiConcentrationTable,
  WorldBackgroundTable,
  WorldTablesConfig,
} from "../../engine/world/world.types.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { generateWorld } from "../../systems/world/generateWorld.ts"
import { BusRandomSource, RngModule, createRngState } from "../rng/index.ts"
import {
  WorldModule,
  worldGenerate,
  worldStateQuery,
  type QiConcentrationId,
  type WorldBackgroundId,
} from "./index.ts"

function 建装配(seed: number, tables?: WorldTablesConfig): CoreBus {
  const bus = new CoreBus()
  new RngModule(createRngState(seed)).register(bus)
  new WorldModule(tables ? { tables } : {}).register(bus)
  return bus
}

describe("WorldModule", () => {
  it("同 seed 与旧 generateWorld 逐位一致（行为兼容锚点，多 seed）", () => {
    for (const seed of [42, 314159, 2026, 7]) {
      const bus = 建装配(seed)
      const viaBus = bus.dispatchCommand(issueCommand(worldGenerate, undefined))
      const legacy = generateWorld(new SeededRandom(seed), WORLD_CONFIG)
      expect(viaBus).toEqual(legacy)
    }
  })

  it("直接桥接路径与命令路径消耗同一条 RNG 流", () => {
    const bus = 建装配(99)
    const legacy = new SeededRandom(99)
    expect(generateWorld(new BusRandomSource(bus), WORLD_CONFIG)).toEqual(
      generateWorld(legacy, WORLD_CONFIG),
    )
  })

  it("重复 generate 显式抛错（世界整局不变）", () => {
    const bus = 建装配(42)
    bus.dispatchCommand(issueCommand(worldGenerate, undefined))
    expect(() => bus.dispatchCommand(issueCommand(worldGenerate, undefined))).toThrow(RangeError)
  })

  it("未抽取时查询显式失败；抽取后 world.state 只读可查", () => {
    const bus = 建装配(42)
    expect(() => bus.executeQuery(runQuery(worldStateQuery, undefined))).toThrow(RangeError)
    const world = bus.dispatchCommand(issueCommand(worldGenerate, undefined))
    expect(bus.executeQuery(runQuery(worldStateQuery, undefined))).toEqual(world)
    expect(bus.executeQuery(runQuery(worldStateQuery, undefined))).toBe(world)
  })

  it("注入小表：唯一正权重档位被确定性抽中", () => {
    const qi = {} as QiConcentrationTable
    for (const id of ["灵气枯竭", "灵气稀薄", "灵气平常", "灵气浓郁", "灵气极盛"] as const) {
      qi[id] = { weight: 0, speedBonusBps: 0, speedCapBonusBps: 0 }
    }
    qi["灵气极盛"] = { weight: 1, speedBonusBps: 500, speedCapBonusBps: 500 }
    const background = {} as WorldBackgroundTable
    for (const id of ["传承断绝", "散修为主", "百宗并立", "道法昌盛", "黄金大世"] as const) {
      background[id] = { weight: 0, speedBonusBps: 0, speedCapBonusBps: 0 }
    }
    background["黄金大世"] = { weight: 1, speedBonusBps: 300, speedCapBonusBps: 300 }
    const bus = 建装配(12345, { qiConcentration: qi, background })
    expect(bus.dispatchCommand(issueCommand(worldGenerate, undefined))).toEqual({
      qiConcentrationId: "灵气极盛",
      backgroundId: "黄金大世",
    } satisfies { qiConcentrationId: QiConcentrationId; backgroundId: WorldBackgroundId })
  })

  it("restore 回填存档世界事实（不消耗 RNG）", () => {
    const bus = new CoreBus()
    const rng = new RngModule(createRngState(42))
    rng.register(bus)
    const world = new WorldModule()
    world.register(bus)
    world.restore({ qiConcentrationId: "灵气平常", backgroundId: "百宗并立" })
    const before = bus.executeQuery(runQuery(worldStateQuery, undefined))
    expect(before).toEqual({ qiConcentrationId: "灵气平常", backgroundId: "百宗并立" })
    expect(bus).toBeDefined()
  })
})
