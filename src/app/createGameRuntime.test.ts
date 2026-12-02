import { describe, expect, it } from "vitest"
import { issueCommand, runQuery } from "../core/index.ts"
import { SeededRandom } from "../engine/rng/SeededRandom.ts"
import { generateCharacterGenesis } from "../testing/legacy/generateCharacterGenesis.ts"
import { LIFE_CONFIG } from "../data/life.ts"
import { WORLD_CONFIG } from "../data/world.ts"
import { characterInnateQuery } from "../modules/character/index.ts"
import { lifeDie } from "../modules/life/index.ts"
import { cultivationBreakthrough } from "../modules/cultivation/index.ts"
import { rngStateQuery } from "../modules/rng/index.ts"
import { createGameRuntime } from "./createGameRuntime.ts"

describe("createGameRuntime", () => {
  it("新入口在寿终当年停止推进，后续突破走终局拒绝", () => {
    const runtime = createGameRuntime({ seed: 314159, interrupted: () => false })
    const result = runtime.advanceTicks(100)
    expect(result.executedTicks).toBe(76)
    expect(result.interrupted).toBe(true)
    expect(result.events).toHaveLength(452)
    expect(result.events.at(-1)).toMatchObject({ type: "character.died", age: 76 })
    expect(runtime.dispatch(issueCommand(cultivationBreakthrough, undefined)).events)
      .toMatchObject([{ type: "command.rejected", code: "GAME_ALREADY_ENDED" }])
  })

  it("恢复后修改原存档对象不会改动局内寿元和世界", () => {
    const snapshot = createGameRuntime({ seed: 314159 }).getSnapshot()
    const source = structuredClone({
      year: snapshot.time.year,
      character: snapshot.player.character ?? failBefore(),
      life: { ...snapshot.life },
      world: { ...(snapshot.world ?? failBefore()) },
      rng: snapshot.rng,
    })
    const runtime = createGameRuntime({ restore: source })
    source.life.lifespanLimit = 1
    source.world.backgroundId = "黄金大世"
    expect(runtime.getSnapshot().life).toEqual(snapshot.life)
    expect(runtime.getSnapshot().world).toEqual(snapshot.world)
  })

  it("UI 订阅看到 Character 与 Clock 同步落地，整条推进命令只通知一次快照", () => {
    const runtime = createGameRuntime({ seed: 42 })
    const observed: number[] = []
    runtime.subscribe((event) => {
      if (event.type !== "time.advanced") return
      const snapshot = runtime.getSnapshot()
      expect(snapshot.player.character?.age).toBe(snapshot.time.year)
      observed.push(snapshot.time.year)
    })
    const snapshots: number[] = []
    runtime.subscribeSnapshot((snapshot) => snapshots.push(snapshot.time.year))
    runtime.advanceTicks(3)
    expect(observed).toEqual([3, 3, 3])
    expect(snapshots).toEqual([3])
    expect(runtime.getStatus()).toBe("ready")
    runtime.dispose()
    expect(() => runtime.advanceTicks(1)).toThrow("已释放")
  })

  it("seed 开局：投胎链结果与旧 generateCharacterGenesis 逐字段一致（行为兼容锚点）", () => {
    const runtime = createGameRuntime({ seed: 314159 })
    const legacy = generateCharacterGenesis(new SeededRandom(314159), LIFE_CONFIG, WORLD_CONFIG)
    expect(runtime.query(runQuery(characterInnateQuery, undefined))).toEqual(legacy.innate)
    expect(runtime.getSnapshot().life).toEqual({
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

  it("advanceTicks：每年先推进时间，再结算人生事件，角色年龄与年份同步", () => {
    const runtime = createGameRuntime({ seed: 42 })
    const outcome = runtime.advanceTicks(3)
    expect(outcome.events).toEqual([
      { type: "time.advanced", from: 0, to: 1 },
      { type: "life_event.triggered", eventId: "平淡的一天" },
      { type: "time.advanced", from: 1, to: 2 },
      { type: "life_event.triggered", eventId: "平淡的一天" },
      { type: "time.advanced", from: 2, to: 3 },
      { type: "life_event.triggered", eventId: "平淡的一天" },
      { type: "life_event.triggered", eventId: "萍水相逢" },
      { type: "life_event.outcome_resolved", eventId: "萍水相逢", outcomeId: "得到指点" },
      { type: "cultivation.gained", characterId: "player", baseAmount: 8, multiplierBps: 10000, amount: 8 },
    ])
    expect(outcome.executedTicks).toBe(3)
    expect(outcome.interrupted).toBe(false)
    expect(outcome.snapshot.time).toEqual({ year: 3 })
    expect(outcome.snapshot.player.character?.age).toBe(3)
  })

  it("core.* 协议消息不进入公开事件流，但可经 subscribeRaw 观察", () => {
    const runtime = createGameRuntime({ seed: 42 })
    const raw: string[] = []
    const publicSeen: string[] = []
    runtime.subscribeRaw((type) => raw.push(type))
    runtime.subscribe((event) => publicSeen.push(event.type))
    runtime.advanceTicks(1)
    expect(raw).toEqual(["core.tick_started", "time.advanced", "life_event.triggered", "core.tick_completed"])
    expect(publicSeen).toEqual(["time.advanced", "life_event.triggered"])
  })

  it("死亡：character.died 进入公开事件流（键序与旧事件一致）；终局封锁后续推进", () => {
    const runtime = createGameRuntime({ seed: 42, life: {
      baseLifespan: 100, randomOffsetMin: 0, randomOffsetMax: 0, constitutionFactor: 0,
    } })
    runtime.advanceTicks(76)
    const outcome = runtime.dispatch(
      issueCommand(lifeDie, { characterId: "player", cause: "寿尽", age: 76, atYear: 76 }),
    )
    expect(outcome.events).toEqual([
      {
        type: "character.died",
        characterId: "player",
        cause: "寿尽",
        age: 76,
        atYear: 76,
      },
    ])
    expect(Object.keys(outcome.events[0] as unknown as Record<string, unknown>)).toEqual([
      "type",
      "characterId",
      "cause",
      "age",
      "atYear",
    ])
    expect(runtime.getSnapshot().life?.status).toBe("dead")

    const blocked = runtime.advanceTicks(5)
    expect(blocked.events).toEqual([
      {
        type: "command.rejected",
        command: { type: "time.advance", amount: 5 },
        code: "GAME_ALREADY_ENDED",
        reason: "角色已于第 76 年死亡（寿尽），本局已结束",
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
    expect(runtime.getSnapshot().time).toEqual({ year: 76 })
  })

  it("终局封锁优先于 amount 自身校验（死亡后非法 amount 也报 GAME_ALREADY_ENDED）", () => {
    const runtime = createGameRuntime({ seed: 42 })
    runtime.dispatch(
      issueCommand(lifeDie, { characterId: "player", cause: "寿尽", age: 0, atYear: 0 }),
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
    expect(outcome.snapshot.time).toEqual({ year: 0 })
    expect(outcome.executedTicks).toBe(0)
  })

  it("restore 存档恢复：各 Slice 原样回填、RNG 从存档点继续", () => {
    const source = createGameRuntime({ seed: 314159 })
    source.advanceTicks(5)
    const saved = source.getSnapshot()
    const restored = createGameRuntime({
      restore: {
        year: saved.time.year,
        character: saved.player.character ?? failBefore(),
        life: saved.life ?? failBefore(),
        world: saved.world ?? failBefore(),
        rng: saved.rng,
      },
    })
    expect(restored.getSnapshot().time).toEqual({ year: 5 })
    expect(restored.getSnapshot().player.character?.age).toBe(5)
    expect(restored.getSnapshot().life).toEqual(saved.life)
    expect(restored.getSnapshot().world).toEqual(saved.world)
    expect(restored.query(runQuery(rngStateQuery, undefined))).toEqual(saved.rng)
  })

  it("完整快照恢复后，后天状态、事件历史及余生与原局一致", () => {
    const source = createGameRuntime({ seed: 314159 })
    const saved = source.advanceTicks(30).snapshot
    expect(saved.techniques.activeTechniqueId).not.toBeNull()
    expect(saved.cultivation.exp).toBeGreaterThan(0)
    expect(Object.keys(saved.eventHistory.occurrences)).not.toHaveLength(0)

    const restored = createGameRuntime({ restore: saved })
    expect(restored.getSnapshot()).toEqual(saved)
    expect(restored.advanceTicks(100)).toEqual(source.advanceTicks(100))
  })

  it("每次快照可共享已冻结的模块状态，旧快照在继续推进后保持原值", () => {
    const runtime = createGameRuntime({ seed: 314159 })
    const previous = runtime.advanceTicks(30).snapshot
    const saved = structuredClone(previous)
    const freezeChecked = (value: unknown): void => {
      if (value === null || typeof value !== "object") return
      expect(Object.isFrozen(value)).toBe(true)
      for (const child of Object.values(value)) freezeChecked(child)
    }
    freezeChecked(previous)
    freezeChecked(runtime.advanceTicks(100).snapshot)
    expect(previous).toEqual(saved)
  })

  it("seed 与 restore 校验：必填其一、互斥", () => {
    expect(() => createGameRuntime()).toThrow(RangeError)
    expect(() =>
      createGameRuntime({ seed: 1, restore: minimalRestore() }),
    ).toThrow(RangeError)
  })

  it("中断谓词注入生效：停止剩余 Tick 并报告 interrupted", () => {
    const runtime = createGameRuntime({ seed: 42, interrupted: () => true })
    const outcome = runtime.advanceTicks(10)
    expect(outcome.executedTicks).toBe(1)
    expect(outcome.interrupted).toBe(true)
    expect(outcome.events).toEqual([
      { type: "time.advanced", from: 0, to: 1 },
      { type: "life_event.triggered", eventId: "平淡的一天" },
    ])
  })
})

function failBefore(): never {
  throw new RangeError("测试前置失败：快照切片不应为 null")
}

function minimalRestore() {
  return {
    year: 0,
    character: { id: "player", age: 0, innate: { bazi: {} } } as never,
    life: { status: "alive", naturalLifespan: 80, lifespanLimit: 80, death: null },
    world: { qiConcentrationId: "灵气平常", backgroundId: "百宗并立" },
    rng: { state: 1 },
  } as const
}

/** 旧链路结束后的 RNG 状态（投胎 + 寿元 + 世界抽取消耗完） */
function legacyRngAfter(seed: number): number {
  const rng = new SeededRandom(seed)
  generateCharacterGenesis(rng, LIFE_CONFIG, WORLD_CONFIG)
  return rng.getState()
}
