import { describe, expect, it } from "vitest"
import { CoreBus } from "../../core/bus/CoreBus.ts"
import { issueCommand } from "../../core/contracts/command.ts"
import { runQuery } from "../../core/contracts/query.ts"
import { applyEvent } from "../../testing/legacy/applyEvent.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { calculateInitialLifespan } from "../../systems/life/calculateInitialLifespan.ts"
import { LIFE_CONFIG } from "../../data/life.ts"
import { RngModule, createRngState, rngStateQuery } from "../rng/index.ts"
import {
  LifeModule,
  characterDied,
  lifeDie,
  lifeInitialize,
  lifeSettleInitialLifespan,
  lifeStateQuery,
  type CharacterDiedPayload,
} from "./index.ts"

function 建装配(seed = 42): { bus: CoreBus; life: LifeModule } {
  const bus = new CoreBus()
  const life = new LifeModule()
  life.register(bus)
  new RngModule(createRngState(seed)).register(bus)
  return { bus, life }
}

describe("LifeModule", () => {
  it("settle_initial_lifespan 与旧 calculateInitialLifespan 逐字段一致（行为兼容锚点）", () => {
    const { bus } = 建装配(314159)
    const viaBus = bus.dispatchCommand(
      issueCommand(lifeSettleInitialLifespan, { constitution: 12 }),
    )
    const legacy = calculateInitialLifespan(12, new SeededRandom(314159), LIFE_CONFIG)
    expect(viaBus).toEqual(legacy)
  })

  it("settle 恰好消耗 1 次 rng.int（RNG 消耗序保持）", () => {
    const bus = new CoreBus()
    new RngModule(createRngState(7)).register(bus)
    new LifeModule().register(bus)
    bus.dispatchCommand(issueCommand(lifeSettleInitialLifespan, { constitution: 5 }))
    const legacy = new SeededRandom(7)
    legacy.int(LIFE_CONFIG.randomOffsetMin, LIFE_CONFIG.randomOffsetMax)
    expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual({
      state: legacy.getState(),
    })
  })

  it("initialize 开局写入 alive 且 naturalLifespan === lifespanLimit；非法寿元抛错", () => {
    const { bus, life } = 建装配()
    bus.dispatchCommand(issueCommand(lifeInitialize, { naturalLifespan: 80 }))
    expect(life.getState()).toEqual({
      status: "alive",
      naturalLifespan: 80,
      lifespanLimit: 80,
      death: null,
    })
    expect(() =>
      bus.dispatchCommand(issueCommand(lifeInitialize, { naturalLifespan: 80 })),
    ).toThrow(RangeError)

    const fresh = new CoreBus()
    const freshLife = new LifeModule()
    freshLife.register(fresh)
    for (const bad of [0, -3, 2.5, Number.NaN]) {
      expect(() =>
        fresh.dispatchCommand(issueCommand(lifeInitialize, { naturalLifespan: bad })),
      ).toThrow(RangeError)
    }
  })

  it("die 落地 status/death 并发布 character.died（字段与键序与旧事件一致）", () => {
    const { bus, life } = 建装配()
    bus.dispatchCommand(issueCommand(lifeInitialize, { naturalLifespan: 80 }))
    const seen: CharacterDiedPayload[] = []
    const seenTypes: string[] = []
    bus.subscribe(characterDied, (payload) => seen.push(payload))
    bus.subscribeAll((type) => seenTypes.push(type))
    bus.dispatchCommand(
      issueCommand(lifeDie, { characterId: "player", cause: "寿尽", age: 76, atYear: 76 }),
    )
    expect(seen).toEqual([{ characterId: "player", cause: "寿尽", age: 76, atYear: 76 }])
    expect(Object.keys(seen[0] as unknown as Record<string, unknown>)).toEqual([
      "characterId",
      "cause",
      "age",
      "atYear",
    ])
    expect(seenTypes).toEqual(["character.died"])
    expect(life.getState()?.status).toBe("dead")
    expect(life.getState()?.death).toEqual({ cause: "寿尽", age: 76, atYear: 76 })
    expect(() =>
      bus.dispatchCommand(
        issueCommand(lifeDie, { characterId: "player", cause: "寿尽", age: 77, atYear: 77 }),
      ),
    ).toThrow(RangeError)
  })

  it("die 落地结果与旧 applyEvent(character.died) 一致（行为兼容锚点）", () => {
    const { bus, life } = 建装配()
    bus.dispatchCommand(issueCommand(lifeInitialize, { naturalLifespan: 80 }))
    bus.dispatchCommand(
      issueCommand(lifeDie, { characterId: "player", cause: "寿尽", age: 64, atYear: 64 }),
    )
    const legacyAfter = applyEvent(createTestGameState(), {
      type: "character.died",
      characterId: "player",
      cause: "寿尽",
      age: 64,
      atYear: 64,
    })
    expect(life.getState()).toEqual(legacyAfter.player.life)
  })

  it("未初始化时查询与 die 显式失败；life.state 只读", () => {
    const bus = new CoreBus()
    const life = new LifeModule()
    life.register(bus)
    expect(() => bus.executeQuery(runQuery(lifeStateQuery, undefined))).toThrow(RangeError)
    expect(() =>
      bus.dispatchCommand(
        issueCommand(lifeDie, { characterId: "player", cause: "寿尽", age: 1, atYear: 1 }),
      ),
    ).toThrow(RangeError)
  })

  it("restore 回填存档生命状态（含死亡终局）", () => {
    const life = new LifeModule()
    life.restore({
      status: "dead",
      naturalLifespan: 80,
      lifespanLimit: 80,
      death: { cause: "寿尽", age: 76, atYear: 76 },
    })
    expect(life.getState()?.death?.age).toBe(76)
  })
})
