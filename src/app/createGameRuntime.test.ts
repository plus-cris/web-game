import { advanceAndComplete } from "./completeBattleReports.ts"
import { TICKS_PER_YEAR, TICKS_PER_SEASON, calendarFromTicks } from "../core/index.ts"
import { describe, expect, it } from "vitest"
import { issueCommand } from "../core/index.ts"
import { runQuery } from "../core/index.ts"
import { SeededRandom } from "../modules/rng/index.ts"
import { generateGameSetup } from "./generateGameSetup.ts"
import { LIFE_CONFIG } from "../data/module/rebirth/index.ts"
import { WORLD_CONFIG } from "../data/module/world/index.ts"
import { characterInnateQuery } from "../modules/character/index.ts"
import { characterDie } from "../modules/character/index.ts"
import { rngStateQuery } from "../modules/rng/index.ts"
import { createGameRuntime } from "./createGameRuntime.ts"

describe("createGameRuntime（完整玩法组合层）", () => {
  it("UI 订阅看到 Character 与 Clock 同步落地，整条推进命令只通知一次快照", () => {
    const runtime = createGameRuntime({ seed: 42 })
    const initialAge = runtime.getSnapshot().player.character!.age
    const observed: number[] = []
    runtime.subscribe(() => {
      const snapshot = runtime.getSnapshot()
      expect(snapshot.player.character?.age).toBe(initialAge + snapshot.time.year)
      observed.push(snapshot.time.year)
    })
    const snapshots: number[] = []
    runtime.subscribeSnapshot((snapshot) => snapshots.push(snapshot.time.year))
    runtime.advanceTicks(3 * TICKS_PER_YEAR)
    expect(observed).toEqual(Array.from({ length: 113 }, () => 3))
    expect(snapshots).toEqual([3])
    expect(runtime.getStatus()).toBe("ready")
    runtime.dispose()
    expect(() => runtime.advanceTicks(1 * TICKS_PER_YEAR)).toThrow("已释放")
  })

  it("seed 开局：投胎链结果与旧 generateGameSetup 逐字段一致（行为兼容锚点）", () => {
    const runtime = createGameRuntime({ seed: 314159 })
    const legacy = generateGameSetup(new SeededRandom(314159), LIFE_CONFIG, WORLD_CONFIG)
    expect(runtime.query(runQuery(characterInnateQuery, undefined))).toEqual(legacy.innate)
    expect(runtime.getSnapshot().player.character?.life).toEqual({
      status: "alive",
      naturalLifespan: legacy.initialLifespan.total,
      lifespanLimit: legacy.initialLifespan.total,
      death: null,
    })
    expect(runtime.getSnapshot().world).toEqual(legacy.world)
    expect(runtime.query(runQuery(rngStateQuery, undefined))).toEqual({
      state: legacyRngAfter(314159),
    })
  })

  it("advanceTicks：纪季、人生事件、分支与收益按真实顺序交付，季内不增龄", () => {
    const runtime = createGameRuntime({ seed: 42 })
    const initialAge = runtime.getSnapshot().player.character!.age
    const outcome = runtime.advanceTicks(3 * TICKS_PER_SEASON)
    expect(outcome.events).toEqual([
  {
    "type": "time.season_advanced",
    "from": 0,
    "to": 1
  },
  {
    "type": "life_event.triggered",
    "eventId": "丹铺学徒"
  },
  {
    "type": "life_event.outcome_resolved",
    "eventId": "丹铺学徒",
    "outcomeId": "初成丹药"
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "灵石",
    "before": 0,
    "requestedDelta": 8,
    "appliedDelta": 8,
    "after": 8
  },
  {
    "type": "inventory.item_acquired",
    "itemId": "回春散",
    "amount": 1,
    "total": 1
  },
  {
    "type": "flag.set",
    "key": "习得药理"
  },
  {
    "type": "life_event.triggered",
    "eventId": "医修施针"
  },
  {
    "type": "life_event.outcome_resolved",
    "eventId": "医修施针",
    "outcomeId": "交流丹道"
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "气血",
    "before": 100,
    "requestedDelta": 50,
    "appliedDelta": 0,
    "after": 100
  },
  {
    "type": "inventory.item_acquired",
    "itemId": "回春散",
    "amount": 1,
    "total": 2
  },
  {
    "type": "flag.set",
    "key": "医修续命"
  },
  {
    "type": "life_event.triggered",
    "eventId": "药堂赠丹"
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "气血",
    "before": 100,
    "requestedDelta": 35,
    "appliedDelta": 0,
    "after": 100
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "真气",
    "before": 0,
    "requestedDelta": 10.5,
    "appliedDelta": 10.5,
    "after": 10.5
  },
  {
    "type": "inventory.item_acquired",
    "itemId": "回春散",
    "amount": 1,
    "total": 3
  },
  {
    "type": "time.season_advanced",
    "from": 1,
    "to": 2
  },
  {
    "type": "life_event.triggered",
    "eventId": "平淡的一天"
  },
  {
    "type": "life_event.triggered",
    "eventId": "灵石矿脉"
  },
  {
    "type": "life_event.outcome_resolved",
    "eventId": "灵石矿脉",
    "outcomeId": "仅得碎晶"
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "灵石",
    "before": 8,
    "requestedDelta": 20,
    "appliedDelta": 20,
    "after": 28
  },
  {
    "type": "life_event.triggered",
    "eventId": "静养生息"
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "气血",
    "before": 100,
    "requestedDelta": 10,
    "appliedDelta": 0,
    "after": 100
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "真气",
    "before": 10.5,
    "requestedDelta": 6,
    "appliedDelta": 6,
    "after": 16.5
  },
  {
    "type": "time.season_advanced",
    "from": 2,
    "to": 3
  },
  {
    "type": "life_event.triggered",
    "eventId": "铁匠铺淬火"
  },
  {
    "type": "life_event.outcome_resolved",
    "eventId": "铁匠铺淬火",
    "outcomeId": "烫伤手背"
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "灵石",
    "before": 28,
    "requestedDelta": 5,
    "appliedDelta": 5,
    "after": 33
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "气血",
    "before": 100,
    "requestedDelta": -4,
    "appliedDelta": -4,
    "after": 96
  },
  {
    "type": "life_event.triggered",
    "eventId": "萍水相逢"
  },
  {
    "type": "life_event.outcome_resolved",
    "eventId": "萍水相逢",
    "outcomeId": "得到指点"
  },
  {
    "type": "cultivation.gained",
    "characterId": "player",
    "baseAmount": 8,
    "multiplierBps": 10000,
    "amount": 8
  },
  {
    "type": "flag.set",
    "key": "结识同道"
  },
  {
    "type": "life_event.triggered",
    "eventId": "静养生息"
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "气血",
    "before": 96,
    "requestedDelta": 10,
    "appliedDelta": 4,
    "after": 100
  },
  {
    "type": "resource.changed",
    "characterId": "player",
    "resource": "真气",
    "before": 16.5,
    "requestedDelta": 6,
    "appliedDelta": 6,
    "after": 22.5
  }
])
    expect(outcome.executedTicks).toBe(3 * TICKS_PER_SEASON)
    expect(outcome.interrupted).toBe(false)
    expect(outcome.snapshot.time).toEqual(calendarFromTicks(3 * TICKS_PER_SEASON))
    expect(outcome.snapshot.player.character?.age).toBe(initialAge)
  })

  it("core.* 协议消息不进入公开事件流，但可经 subscribeRaw 观察", () => {
    const runtime = createGameRuntime({ seed: 42 })
    const raw: string[] = []
    const publicSeen: string[] = []
    runtime.subscribeRaw((type) => raw.push(type))
    runtime.subscribe((event) => publicSeen.push(event.type))
    runtime.advanceTicks(TICKS_PER_SEASON - 1)
    expect(raw).toEqual(Array.from({ length: TICKS_PER_SEASON - 1 }, () => ["core.tick_started", "core.tick_completed"]).flat())
    expect(publicSeen).toEqual([])
    raw.length = 0
    runtime.advanceTicks(1)
    expect(raw).toEqual(["core.tick_started", "time.season_advanced", "life_event.triggered", "life_event.outcome_resolved", "resource.changed", "inventory.item_acquired", "flag.set", "life_event.triggered", "life_event.outcome_resolved", "resource.changed", "inventory.item_acquired", "flag.set", "life_event.triggered", "resource.changed", "resource.changed", "inventory.item_acquired", "core.tick_completed"])
    expect(publicSeen).toEqual(["time.season_advanced", "life_event.triggered", "life_event.outcome_resolved", "resource.changed", "inventory.item_acquired", "flag.set", "life_event.triggered", "life_event.outcome_resolved", "resource.changed", "inventory.item_acquired", "flag.set", "life_event.triggered", "resource.changed", "resource.changed", "inventory.item_acquired"])
  })

  it("死亡：character.died 进入公开事件流（键序与旧事件一致）；终局封锁后续推进", () => {
    const runtime = createGameRuntime({ seed: 42 })
    const initialAge = runtime.getSnapshot().player.character!.age
    advanceAndComplete(runtime, 10 * TICKS_PER_YEAR)
    const outcome = runtime.dispatch(
      issueCommand(characterDie, { cause: "寿尽", atYear: 10 }),
    )
    expect(outcome.events).toEqual([
      {
        type: "character.died",
        characterId: "player",
        cause: "寿尽",
        age: initialAge + 10,
        atYear: 10,
      },
    ])
    expect(Object.keys(outcome.events[0] as unknown as Record<string, unknown>)).toEqual([
      "type",
      "characterId",
      "cause",
      "age",
      "atYear",
    ])
    expect(runtime.getSnapshot().player.character?.life?.status).toBe("dead")

    const blocked = runtime.advanceTicks(5 * TICKS_PER_YEAR)
    expect(blocked.events).toEqual([
      {
        type: "command.rejected",
        command: { type: "time.advance", amount: 5 * TICKS_PER_YEAR },
        code: "GAME_ALREADY_ENDED",
        reason: "角色已于第 10 年死亡（寿尽），本局已结束",
      },
    ])
    expect(Object.keys(blocked.events[0] as unknown as Record<string, unknown>)).toEqual([
      "type",
      "command",
      "code",
      "reason",
    ])
    expect(blocked.executedTicks).toBe(0)
    expect(blocked.interrupted).toBe(false)
    expect(runtime.getSnapshot().time).toEqual(calendarFromTicks(10 * TICKS_PER_YEAR))
  })

  it("终局封锁优先于 amount 自身校验（死亡后非法 amount 也报 GAME_ALREADY_ENDED）", () => {
    const runtime = createGameRuntime({ seed: 42 })
    runtime.dispatch(
      issueCommand(characterDie, { cause: "寿尽", atYear: 0 }),
    )
    const outcome = runtime.advanceTicks(-1)
    expect(outcome.events[0]).toMatchObject({ code: "GAME_ALREADY_ENDED" })
  })

  it("非法 amount：command.rejected 进入事件流，零推进", () => {
    const runtime = createGameRuntime({ seed: 42 })
    const outcome = runtime.advanceTicks(-1)
    expect(outcome.events).toEqual([
      {
        type: "command.rejected",
        command: { type: "time.advance", amount: -1 },
        reason: expect.stringContaining("正整数"),
      },
    ])
    expect(outcome.snapshot.time).toEqual(calendarFromTicks(0 * TICKS_PER_YEAR))
    expect(outcome.executedTicks).toBe(0)
  })

  it("restore 存档恢复：各 Slice 原样回填、RNG 从存档点继续", () => {
    const source = createGameRuntime({ seed: 314159 })
    source.advanceTicks(5 * TICKS_PER_YEAR)
    const saved = source.getSnapshot()
    const restored = createGameRuntime({
      restore: {
        ...saved,
        ticks: saved.time.ticks,
        character: saved.player.character ?? failBefore(),
        world: saved.world ?? failBefore(),
        rng: saved.rng,
      },
    })
    expect(restored.getSnapshot().time).toEqual(calendarFromTicks(5 * TICKS_PER_YEAR))
    expect(restored.getSnapshot().player.character?.age).toBe(saved.player.character?.age)
    expect(restored.getSnapshot().player.character?.life).toEqual(saved.player.character?.life)
    expect(restored.getSnapshot().world).toEqual(saved.world)
    expect(restored.query(runQuery(rngStateQuery, undefined))).toEqual(saved.rng)
  })

  it("seed 与 restore 校验：必填其一、互斥", () => {
    expect(() => createGameRuntime()).toThrow(RangeError)
    expect(() =>
      createGameRuntime({ seed: 1, restore: minimalRestore() }),
    ).toThrow(RangeError)
  })

  it("中断谓词注入生效：停止剩余 Tick 并报告 interrupted", () => {
    const runtime = createGameRuntime({ seed: 42, interrupted: () => true })
    const outcome = runtime.advanceTicks(10 * TICKS_PER_YEAR)
    expect(outcome.executedTicks).toBe(1)
    expect(outcome.interrupted).toBe(true)
    expect(outcome.events).toEqual([])
    expect(outcome.snapshot.time.ticks).toBe(1)
  })
})

function failBefore(): never {
  throw new RangeError("测试前置失败：快照切片不应为 null")
}

function minimalRestore() {
  return {
    ...createGameRuntime({ seed: 1 }).getSnapshot(),
    ticks: 0,
    character: { id: "player", age: 0, innate: { bazi: {} } } as never,
    world: { qiConcentrationId: "灵气平常", backgroundId: "百宗并立" },
    rng: { state: 1 },
  } as const
}

/** 旧链路结束后的 RNG 状态（投胎 + 寿元 + 世界抽取消耗完） */
function legacyRngAfter(seed: number): number {
  const rng = new SeededRandom(seed)
  generateGameSetup(rng, LIFE_CONFIG, WORLD_CONFIG)
  return rng.getState()
}
