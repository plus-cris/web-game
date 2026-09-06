import { describe, expect, it } from "vitest"
import { CoreBus, issueCommand, runQuery } from "../../core/index.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { RngModule, createRngState, rngStateQuery, type RandomSource } from "../rng/index.ts"
import { CharacterModule, characterInitialize, characterSnapshotQuery } from "../character/index.ts"
import { RebirthModule, rebirthReincarnate, reincarnationReincarnate, reincarnate } from "./index.ts"

function assemble(seed: number) {
  const bus = new CoreBus()
  new RngModule(createRngState(seed)).register(bus)
  new RebirthModule().register(bus)
  return bus
}

describe("Rebirth 公开契约", () => {
  it("锁定物理迁移前的命格、字段顺序与随机流终态", () => {
    const bus = assemble(314159)
    const result = bus.dispatchCommand(issueCommand(rebirthReincarnate, undefined))
    expect(JSON.stringify(result)).toBe('{"bazi":{"year":{"stem":"庚","branch":"午"},"month":{"stem":"辛","branch":"巳"},"day":{"stem":"丁","branch":"亥"},"hour":{"stem":"辛","branch":"亥"}},"mainRootElement":"火","affinity":{"wood":205,"fire":515,"earth":357.5,"metal":230,"water":342.5},"sameElementCount":3,"innateTalent":{"rarity":"NONE"},"attributes":{"constitution":8,"intelligence":9,"willpower":18,"charisma":7,"luck":13}}')
    expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual({ state: -695462708 })
  })

  it("先抽取四柱，再依属性顺序消耗五次整数随机数", () => {
    const calls: string[] = []
    const rng: RandomSource = {
      next: () => { calls.push("next"); return 0 },
      int: (min, max) => { calls.push(`int:${min}:${max}`); return min },
      chance: () => { throw new Error("投胎不应调用 chance") },
    }
    reincarnate(rng)
    expect(calls).toEqual(["next", "next", "next", "next", ...Array<string>(5).fill("int:5:15")])
  })

  it("新旧命令交替消费同一随机流且不发布事件", () => {
    const bus = assemble(7)
    const rng = new SeededRandom(7)
    const events: unknown[] = []
    bus.subscribeAll((event) => events.push(event))
    for (const definition of [rebirthReincarnate, reincarnationReincarnate, rebirthReincarnate]) {
      expect(bus.dispatchCommand(issueCommand(definition, undefined))).toEqual(reincarnate(rng))
      expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual({ state: rng.getState() })
    }
    expect(events).toEqual([])
  })

  it("生成不会初始化或覆盖 Character，修改返回值不会污染后续结果", () => {
    const bus = assemble(42)
    new CharacterModule().register(bus)
    const first = bus.dispatchCommand(issueCommand(rebirthReincarnate, undefined))
    expect(bus.executeQuery(runQuery(characterSnapshotQuery, undefined))).toBeNull()
    bus.dispatchCommand(issueCommand(characterInitialize, { innate: first }))
    const state = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
    first.bazi.year.stem = "癸"
    first.attributes.constitution = -100
    const rng = new SeededRandom(42)
    reincarnate(rng)
    expect(bus.dispatchCommand(issueCommand(rebirthReincarnate, undefined))).toEqual(reincarnate(rng))
    expect(bus.executeQuery(runQuery(characterSnapshotQuery, undefined))).toBe(state)
    expect(state?.innate.attributes.constitution).not.toBe(-100)
  })
})
