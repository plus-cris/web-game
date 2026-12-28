import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/index.ts"
import { issueCommand } from "../../core/index.ts"
import { runQuery } from "../../core/index.ts"
import { SeededRandom } from "../rng/index.ts"
import { generateGameSetup } from "../../app/generateGameSetup.ts"
import { LIFE_CONFIG } from "../../data/module/rebirth/index.ts"
import { WORLD_CONFIG } from "../../data/module/world/index.ts"
import { CharacterModule, characterAgeQuery, characterInnateQuery } from "../character/index.ts"
import { characterLifeQuery, characterSnapshotQuery } from "../character/index.ts"
import { RngModule, createRngState, rngStateQuery } from "../rng/index.ts"
import { RebirthModule, rebirthCreateCharacter, generateCharacter } from "./index.ts"
import { WorldModule, worldStateQuery, worldGenerate } from "../world/index.ts"

function 建装配(seed: number): CoreBus {
  const bus = new CoreBus()
  new RngModule(createRngState(seed)).register(bus)
  new RebirthModule().register(bus)
  new CharacterModule().register(bus)
  new WorldModule().register(bus)
  return bus
}

describe("Rebirth 创建角色与世界装配", () => {
  it("新角色创建 全链与旧 generateGameSetup 逐字段一致（行为兼容锚点，多 seed）", () => {
    for (const seed of [42, 314159, 2026]) {
      const bus = 建装配(seed)
      const outcome = create(bus)
      const legacy = generateGameSetup(
        new SeededRandom(seed),
        LIFE_CONFIG,
        WORLD_CONFIG,
      )
      expect(outcome).toEqual(legacy)
    }
  })

  it("新角色创建 后各 Owner 状态就位：Character（含生命状态）/ World 查询可见", () => {
    const bus = 建装配(314159)
    const outcome = create(bus)
    expect(bus.executeQuery(runQuery(characterInnateQuery, undefined))).toBe(outcome.innate)
    expect(bus.executeQuery(runQuery(characterAgeQuery, undefined))).toEqual({ age: outcome.initialAge })
    expect(outcome.initialAge).toBeGreaterThanOrEqual(0)
    expect(outcome.initialAge).toBeLessThanOrEqual(16)
    expect(bus.executeQuery(runQuery(characterLifeQuery, undefined))).toEqual({
      status: "alive",
      naturalLifespan: outcome.initialLifespan.total,
      lifespanLimit: outcome.initialLifespan.total,
      death: null,
    })
    expect(bus.executeQuery(runQuery(worldStateQuery, undefined))).toBe(outcome.world)
  })

  it("新角色创建 结束后的 RNG 状态与旧链路结束点一致（人生起点逐位复现）", () => {
    for (const seed of [42, 314159]) {
      const bus = 建装配(seed)
      create(bus)
      const legacy = new SeededRandom(seed)
      generateGameSetup(legacy, LIFE_CONFIG, WORLD_CONFIG)
      expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual({
        state: legacy.getState(),
      })
    }
  })

  it("重复 新角色创建 显式失败（一个 Runtime 一局）且零额外 RNG 消耗", () => {
    const bus = 建装配(42)
    create(bus)
    const after = bus.executeQuery(runQuery(rngStateQuery, undefined))
    expect(() => create(bus)).toThrow(
      RangeError,
    )
    expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual(after)
  })

  it("新角色创建 全链零事件发布（开局不进入事件流）", () => {
    const bus = 建装配(42)
    const types: string[] = []
    bus.subscribeAll((type) => types.push(type))
    create(bus)
    expect(types).toEqual([])
  })
})

function create(bus: CoreBus) {
  const result = bus.dispatchCommand(issueCommand(rebirthCreateCharacter, undefined))
  expect(bus.executeQuery(runQuery(characterSnapshotQuery, undefined))).toBe(result.character)
  const world = bus.dispatchCommand(issueCommand(worldGenerate, undefined))
  return { innate: result.character.innate, initialLifespan: result.initialLifespan, initialAge: result.character.age, world }
}

it("新角色随机调用顺序固定，寿元与初始年龄依次紧随先天属性", () => {
  const calls: string[] = []
  const result = generateCharacter({
    next: () => { calls.push("next"); return 0 },
    int: (min, max) => { calls.push(`int:${min}:${max}`); return min },
    chance: () => { throw new Error("不应消费 chance") },
  })
  expect(calls).toEqual(["next", "next", "next", "next", ...Array<string>(5).fill("int:5:15"), "int:-5:5", "int:0:16"])
  expect(result.character.life.naturalLifespan).toBe(result.initialLifespan.total)
  expect(result.character.life.lifespanLimit).toBe(result.initialLifespan.total)
  expect(result.character.age).toBe(0)
})

it("生产配置下多 seed 初始年龄覆盖 0～16 岁且同 seed 确定可复现", () => {
  const ages = new Set<number>()
  for (let seed = 1; seed <= 100; seed++) {
    const bus = 建装配(seed)
    const outcome = create(bus)
    expect(Number.isInteger(outcome.initialAge)).toBe(true)
    expect(outcome.initialAge).toBeGreaterThanOrEqual(0)
    expect(outcome.initialAge).toBeLessThanOrEqual(16)
    ages.add(outcome.initialAge)
  }
  expect(Math.min(...ages)).toBe(0)
  expect(Math.max(...ages)).toBe(16)
  expect(ages.size).toBeGreaterThan(10)
})

it("新角色命令隔离配置与返回值，非法配置在随机消费之前拒绝", () => {
  const bus = new CoreBus()
  new RngModule(createRngState(314159)).register(bus)
  new CharacterModule().register(bus)
  const config = { baseLifespan: 3, randomOffsetMin: 0, randomOffsetMax: 0, constitutionFactor: 0 }
  new RebirthModule({ life: config }).register(bus)
  config.baseLifespan = 999
  const result = bus.dispatchCommand(issueCommand(rebirthCreateCharacter, undefined))
  expect(result.character.life.naturalLifespan).toBe(3)
  result.initialLifespan.total = 999
  expect(bus.executeQuery(runQuery(characterLifeQuery, undefined)).naturalLifespan).toBe(3)
  expect(Object.isFrozen(result.character.life)).toBe(true)
  const before = bus.executeQuery(runQuery(rngStateQuery, undefined))
  expect(() => new RebirthModule({ life: { ...config, baseLifespan: 0 } })).toThrow(RangeError)
  expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual(before)
})
