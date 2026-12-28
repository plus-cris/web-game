import { TICKS_PER_YEAR, TICKS_PER_SEASON } from "../core/index.ts"
import { describe, expect, it } from "vitest"
import { RuntimeGame } from "./RuntimeGame.ts"
import type { GameState } from "./GameState.ts"
import { SeededRandom } from "../modules/rng/index.ts"
import { LIFE_EVENT_POOLS } from "../data/module/life-events/index.ts"
import type { LifeEventPoolDefinition } from "../modules/life-events/index.ts"
import type { CultivationConfig } from "../modules/cultivation/index.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"
import { createTestGameState } from "../testing/gameStateFixtures.ts"
import { triggeredIds } from "../testing/lifeEventFixtures.ts"

/**
 * v0.5 寿终事件链的引擎级验收：
 *
 *   time.advanced → life_event.triggered(寿终正寝) → character.died
 *   → 本 tick 终止 → 剩余 tick 作废 → 终局命令封锁（GAME_ALREADY_ENDED）
 *
 * RNG 契约：未寿尽年 terminal Pool 零消耗；死亡年恰好两次
 * （triggerChance 的 chance roll + 单候选事件抽取的 next roll）。
 */

function stateAtAge(seed: number, age: number, naturalLifespan: number): GameState {
  return createTestGameState({
    seed,
    year: age,
    player: { life: { naturalLifespan } },
  })
}

/**
 * 生产 终局 池的隔离切片（v0.8 中文化后 id 为「终局」；历史上曾按
 * "terminal" 过滤得到空数组，令首条零 RNG 断言退化为平凡通过——已修复）。
 */
const TERMINAL_ONLY_POOLS: readonly LifeEventPoolDefinition[] = LIFE_EVENT_POOLS.filter(
  (pool) => pool.id === "终局",
)

/** 探针：从同一状态起跑 N 次 next() 后的 RNG 状态 */
function rngAfterNexts(before: number, count: number): number {
  const probe = new SeededRandom(before)
  for (let i = 0; i < count; i++) {
    probe.next()
  }
  return probe.getState()
}

describe("RuntimeGame 寿终事件链", () => {
  it("age < lifespan 推进一年不触发死亡，terminal Pool 零 RNG 消耗", () => {
    const before = stateAtAge(1, 78, 80)
    const engine = new RuntimeGame(before, TERMINAL_ONLY_POOLS)
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 1 * TICKS_PER_YEAR })

    expect(state.player.life.status).toBe("alive")
    expect(state.player.age).toBe(79) // 未达 lifespan（80）的年份不触发终局
    expect(triggeredIds(events)).toEqual([])
    // 只有 terminal 池在场且条件不满足 ⇒ RNG 纹丝不动
    expect(state.rng.state).toBe(before.rng.state)
  })

  it("age 从 lifespan-1 推进一年触发死亡（注入寿元 3）", () => {
    const engine = new RuntimeGame(stateAtAge(1, 2, 3))
    const { state } = engine.dispatch({ type: "time.advance", amount: 1 * TICKS_PER_YEAR })

    expect(state.player.life.status).toBe("dead")
    expect(state.player.life.death).toEqual({ cause: "寿尽", age: 3, atYear: 3 })
  })

  it("v0.12：寿终判定读 lifespanLimit 而非 naturalLifespan（延寿预留语义）", () => {
    // 天生寿元 3，但 lifespanLimit 已被推到 5（模拟未来境界延寿）：
    // 3 岁不终局，5 岁才终局——证明 age >= lifespanLimit 是唯一判定基准
    const base = stateAtAge(1, 0, 3)
    const extended: GameState = {
      ...base,
      player: { ...base.player, life: { ...base.player.life, lifespanLimit: 5 } },
    }
    const engine = new RuntimeGame(extended)

    const alive = engine.dispatch({ type: "time.advance", amount: 3 * TICKS_PER_YEAR })
    expect(alive.state.player.life.status).toBe("alive")
    expect(alive.state.player.age).toBe(3)

    const dead = engine.dispatch({ type: "time.advance", amount: 2 * TICKS_PER_YEAR })
    expect(dead.state.player.life.status).toBe("dead")
    expect(dead.state.player.life.death).toEqual({ cause: "寿尽", age: 5, atYear: 5 })
    expect(dead.state.player.life.naturalLifespan).toBe(3)
  })

  it("寿终当季事件顺序严格：time.advanced → time.season_advanced → life_event.triggered(寿终正寝) → character.died", () => {
    const engine = new RuntimeGame(createTestGameState({ seed: 1, ticks: 3 * TICKS_PER_YEAR - TICKS_PER_SEASON, player: { life: { naturalLifespan: 3 } } }))
    const { events } = engine.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON })

    expect(events).toEqual([
      { type: "time.advanced", from: 2, to: 3 },
      { type: "time.season_advanced", from: 11, to: 12 },
      { type: "life_event.triggered", eventId: "寿终正寝" },
      { type: "character.died", characterId: "player", cause: "寿尽", age: 3, atYear: 3 },
    ])
  })

  it("寿终当季恰好消耗两次 RNG（chance roll + 单候选抽取）", () => {
    const before = createTestGameState({ seed: 42, ticks: 3 * TICKS_PER_YEAR - TICKS_PER_SEASON, player: { life: { naturalLifespan: 3 } } })
    const engine = new RuntimeGame(before)
    const { state } = engine.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON })

    expect(state.player.life.status).toBe("dead")
    expect(state.rng.state).toBe(rngAfterNexts(before.rng.state, 2))
  })

  it("死亡 tick 内不出现修炼 / 日常 / 奇遇事件（默认内容表）", () => {
    const engine = new RuntimeGame(createTestGameState({ seed: 1, ticks: 3 * TICKS_PER_YEAR - TICKS_PER_SEASON, player: { life: { naturalLifespan: 3 } } }))
    const { events } = engine.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON })

    expect(triggeredIds(events)).toEqual(["寿终正寝"])
    expect(events.some((event) => event.type === "flag.set")).toBe(false)
    expect(events.some((event) => event.type === "cultivation.gained")).toBe(false)
  })

  it("amount > 1 在死亡年份停止剩余 tick：只推进一年、无终局拒绝事件", () => {
    const engine = new RuntimeGame(stateAtAge(1, 2, 3))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 10 * TICKS_PER_YEAR })

    expect(state.player.age).toBe(3)
    expect(state.time.year).toBe(3)
    expect(events.filter((event) => event.type === "time.advanced")).toHaveLength(1)
    expect(events.some((event) => event.type === "command.rejected")).toBe(false)
    expect(state.player.life.death).toEqual({ cause: "寿尽", age: 3, atYear: 3 })
  })

  it("eventHistory 正确记录 寿终正寝 一次", () => {
    const engine = new RuntimeGame(stateAtAge(1, 2, 3))
    const { state } = engine.dispatch({ type: "time.advance", amount: 1 * TICKS_PER_YEAR })

    expect(state.eventHistory.occurrences["寿终正寝"]).toEqual({
      count: 1,
      lastTriggeredSeason: 12,
    })
  })

  it("同 seed + 同输入序列 ⇒ 相同死亡年份、事件流与最终状态", () => {
    const run = () =>
      new RuntimeGame(stateAtAge(7, 2, 3)).dispatch({ type: "time.advance", amount: 10 * TICKS_PER_YEAR })

    const runA = run()
    const runB = run()

    expect(runA.events).toEqual(runB.events)
    expect(runA.state).toEqual(runB.state)
    expect(runA.state.player.life.death?.atYear).toBe(runB.state.player.life.death?.atYear)
  })

  it("终局路径不改入参（冻结 initialState 与默认池表）", () => {
    const frozen = deepFreeze(stateAtAge(1, 2, 3))
    const frozenPools = deepFreeze([...LIFE_EVENT_POOLS])

    const engine = new RuntimeGame(frozen, frozenPools)
    expect(() => engine.dispatch({ type: "time.advance", amount: 5 * TICKS_PER_YEAR })).not.toThrow()
    expect(frozen.player.life.status).toBe("alive")
    expect(frozen.player.life.death).toBeNull()
    expect(frozen.player.age).toBe(2)
    expect(frozen.eventHistory.occurrences["寿终正寝"]).toBeUndefined()
    expect(frozenPools[0]?.id).toBe("终局")
  })
})

describe("RuntimeGame 终局命令封锁（GAME_ALREADY_ENDED）", () => {
  function deadEngine(seed = 1): { engine: RuntimeGame; beforeRng: number } {
    const engine = new RuntimeGame(stateAtAge(seed, 2, 3))
    engine.dispatch({ type: "time.advance", amount: 1 * TICKS_PER_YEAR })
    return { engine, beforeRng: engine.currentState.rng.state }
  }

  it("死亡后 time.advance ⇒ GAME_ALREADY_ENDED，状态与 RNG 均不变", () => {
    const { engine, beforeRng } = deadEngine()
    const before = engine.currentState
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 5 * TICKS_PER_YEAR })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: "command.rejected", code: "GAME_ALREADY_ENDED" })
    expect(state).toBe(before) // 原引用返回
    expect(state.rng.state).toBe(beforeRng)
    expect(state.time.year).toBe(3)
    expect(state.player.age).toBe(3)
  })

  it("死亡后 cultivation.breakthrough ⇒ GAME_ALREADY_ENDED（优先于 exp 校验）", () => {
    const { engine, beforeRng } = deadEngine()
    const before = engine.currentState
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(events).toHaveLength(1)
    // exp 0 < 100 本应 CULTIVATION_EXP_INSUFFICIENT：终局封锁优先
    expect(events[0]).toMatchObject({ type: "command.rejected", code: "GAME_ALREADY_ENDED" })
    expect(state).toBe(before)
    expect(state.rng.state).toBe(beforeRng)
  })

  it("终局拒绝优先于 amount 参数校验（非法 amount 也报 GAME_ALREADY_ENDED）", () => {
    const { engine } = deadEngine()
    const { events } = engine.dispatch({ type: "time.advance", amount: 0 })

    expect(events).toHaveLength(1)
    const rejected = events[0]
    expect(rejected?.type).toBe("command.rejected")
    if (rejected?.type === "command.rejected") {
      expect(rejected.code).toBe("GAME_ALREADY_ENDED")
    }
  })

  it("坏修炼配置在创建 Runtime 时拒绝，即使恢复的是死亡局面", () => {
    const invalidConfig = {
      stages: [],
      nodes: [],
      entryNodeId: "missing",
    } satisfies CultivationConfig

    const { engine } = deadEngine()
    // 构造带非法配置的已死亡引擎：直接换壳，state 沿用死亡局面
    const deadState = engine.currentState
    const before = structuredClone(deadState)
    expect(() => new RuntimeGame(deadState, [], { config: invalidConfig })).toThrow("修炼配置非法")
    expect(deadState).toEqual(before)
    const blocked = engine.dispatch({ type: "cultivation.breakthrough" })
    expect(blocked.events).toHaveLength(1)
    expect(blocked.events[0]).toMatchObject({ type: "command.rejected", code: "GAME_ALREADY_ENDED" })
    expect(blocked.state).toBe(deadState)
  })
})
