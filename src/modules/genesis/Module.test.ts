import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/bus/CoreBus.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { runQuery } from "../../core/contracts/query.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { generateCharacterGenesis } from "../../systems/genesis/generateCharacterGenesis.ts"
import { LIFE_CONFIG } from "../../data/life.ts"
import { WORLD_CONFIG } from "../../data/world.ts"
import { CharacterModule, characterAgeQuery, characterInnateQuery } from "../character/index.ts"
import { LifeModule, lifeStateQuery } from "../life/index.ts"
import { RngModule, createRngState, rngStateQuery } from "../rng/index.ts"
import { ReincarnationModule } from "../reincarnation/index.ts"
import { WorldModule, worldStateQuery } from "../world/index.ts"
import { GenesisModule, genesisNewGame } from "./index.ts"

function 建装配(seed: number): CoreBus {
  const bus = new CoreBus()
  new RngModule(createRngState(seed)).register(bus)
  new ReincarnationModule().register(bus)
  new CharacterModule().register(bus)
  new LifeModule().register(bus)
  new WorldModule().register(bus)
  new GenesisModule().register(bus)
  return bus
}

describe("GenesisModule", () => {
  it("new_game 全链与旧 generateCharacterGenesis 逐字段一致（行为兼容锚点，多 seed）", () => {
    for (const seed of [42, 314159, 2026]) {
      const bus = 建装配(seed)
      const outcome = bus.dispatchCommand(issueCommand(genesisNewGame, undefined))
      const legacy = generateCharacterGenesis(
        new SeededRandom(seed),
        LIFE_CONFIG,
        WORLD_CONFIG,
      )
      expect(outcome).toEqual(legacy)
    }
  })

  it("new_game 后各 Owner 状态就位：character / life / world 查询可见", () => {
    const bus = 建装配(314159)
    const outcome = bus.dispatchCommand(issueCommand(genesisNewGame, undefined))
    expect(bus.executeQuery(runQuery(characterInnateQuery, undefined))).toBe(outcome.innate)
    expect(bus.executeQuery(runQuery(characterAgeQuery, undefined))).toEqual({ age: 0 })
    expect(bus.executeQuery(runQuery(lifeStateQuery, undefined))).toEqual({
      status: "alive",
      naturalLifespan: outcome.initialLifespan.total,
      lifespanLimit: outcome.initialLifespan.total,
      death: null,
    })
    expect(bus.executeQuery(runQuery(worldStateQuery, undefined))).toBe(outcome.world)
  })

  it("new_game 结束后的 RNG 状态与旧链路结束点一致（人生起点逐位复现）", () => {
    for (const seed of [42, 314159]) {
      const bus = 建装配(seed)
      bus.dispatchCommand(issueCommand(genesisNewGame, undefined))
      const legacy = new SeededRandom(seed)
      generateCharacterGenesis(legacy, LIFE_CONFIG, WORLD_CONFIG)
      expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual({
        state: legacy.getState(),
      })
    }
  })

  it("重复 new_game 显式失败（一个 Runtime 一局）且零额外 RNG 消耗", () => {
    const bus = 建装配(42)
    bus.dispatchCommand(issueCommand(genesisNewGame, undefined))
    const after = bus.executeQuery(runQuery(rngStateQuery, undefined))
    expect(() => bus.dispatchCommand(issueCommand(genesisNewGame, undefined))).toThrow(
      RangeError,
    )
    expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual(after)
  })

  it("new_game 全链零事件发布（开局不进入事件流）", () => {
    const bus = 建装配(42)
    const types: string[] = []
    bus.subscribeAll((type) => types.push(type))
    bus.dispatchCommand(issueCommand(genesisNewGame, undefined))
    expect(types).toEqual([])
  })
})
