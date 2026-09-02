import { describe, expect, it } from "vitest"
import { GameEngine } from "./GameEngine.ts"
import { createInitialState } from "./GameState.ts"
import type { GameState } from "./GameState.ts"
import type { DomainEvent } from "./DomainEvent.ts"
import { SeededRandom } from "./rng/SeededRandom.ts"
import { LIFE_EVENT_POOLS } from "../data/life-events.ts"
import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"
import type { CultivationConfig } from "../systems/cultivation/cultivation.types.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import { createTestWorld } from "../testing/worldFixtures.ts"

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
  const base = createInitialState({ world: createTestWorld(), seed, innate: createTestInnateProfile(), naturalLifespan })
  return {
    ...base,
    time: { year: age },
    player: { ...base.player, age },
  }
}

/** 与生产 terminal 池同构的隔离池：用于零干扰的 RNG 消耗断言 */
const TERMINAL_ONLY_POOLS: readonly LifeEventPoolDefinition[] = LIFE_EVENT_POOLS.filter(
  (pool) => pool.id === "terminal",
)

/** 探针：从同一状态起跑 N 次 next() 后的 RNG 状态 */
function rngAfterNexts(before: number, count: number): number {
  const probe = new SeededRandom(before)
  for (let i = 0; i < count; i++) {
    probe.next()
  }
  return probe.getState()
}

function triggeredIds(events: readonly DomainEvent[]): string[] {
  return events
    .filter(
      (event): event is Extract<DomainEvent, { type: "life_event.triggered" }> =>
        event.type === "life_event.triggered",
    )
    .map((event) => event.eventId)
}

describe("GameEngine 寿终事件链", () => {
  it("age < lifespan 推进一年不触发死亡，terminal Pool 零 RNG 消耗", () => {
    const before = stateAtAge(1, 78, 80)
    const engine = new GameEngine(before, TERMINAL_ONLY_POOLS)
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 1 })

    expect(state.player.life.status).toBe("alive")
    expect(state.player.age).toBe(79) // 未达 lifespan（80）的年份不触发终局
    expect(triggeredIds(events)).toEqual([])
    // 只有 terminal 池在场且条件不满足 ⇒ RNG 纹丝不动
    expect(state.rng.state).toBe(before.rng.state)
  })

  it("age 从 lifespan-1 推进一年触发死亡（注入寿元 3）", () => {
    const engine = new GameEngine(stateAtAge(1, 2, 3))
    const { state } = engine.dispatch({ type: "time.advance", amount: 1 })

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
    const engine = new GameEngine(extended)

    const alive = engine.dispatch({ type: "time.advance", amount: 3 })
    expect(alive.state.player.life.status).toBe("alive")
    expect(alive.state.player.age).toBe(3)

    const dead = engine.dispatch({ type: "time.advance", amount: 2 })
    expect(dead.state.player.life.status).toBe("dead")
    expect(dead.state.player.life.death).toEqual({ cause: "寿尽", age: 5, atYear: 5 })
    expect(dead.state.player.life.naturalLifespan).toBe(3)
  })

  it("死亡年事件顺序严格：time.advanced → life_event.triggered(寿终正寝) → character.died", () => {
    const engine = new GameEngine(stateAtAge(1, 2, 3))
    const { events } = engine.dispatch({ type: "time.advance", amount: 1 })

    expect(events).toEqual([
      { type: "time.advanced", from: 2, to: 3 },
      { type: "life_event.triggered", eventId: "寿终正寝" },
      { type: "character.died", characterId: "player", cause: "寿尽", age: 3, atYear: 3 },
    ])
  })

  it("死亡年恰好消耗两次 RNG（chance roll + 单候选抽取）", () => {
    const before = stateAtAge(42, 2, 3)
    const engine = new GameEngine(before)
    const { state } = engine.dispatch({ type: "time.advance", amount: 1 })

    expect(state.player.life.status).toBe("dead")
    expect(state.rng.state).toBe(rngAfterNexts(before.rng.state, 2))
  })

  it("死亡 tick 内不出现修炼 / 日常 / 奇遇事件（默认内容表）", () => {
    const engine = new GameEngine(stateAtAge(1, 2, 3))
    const { events } = engine.dispatch({ type: "time.advance", amount: 1 })

    expect(triggeredIds(events)).toEqual(["寿终正寝"])
    expect(events.some((event) => event.type === "flag.set")).toBe(false)
    expect(events.some((event) => event.type === "cultivation.gained")).toBe(false)
  })

  it("amount > 1 在死亡年份停止剩余 tick：只推进一年、无终局拒绝事件", () => {
    const engine = new GameEngine(stateAtAge(1, 2, 3))
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 10 })

    expect(state.player.age).toBe(3)
    expect(state.time.year).toBe(3)
    expect(events.filter((event) => event.type === "time.advanced")).toHaveLength(1)
    expect(events.some((event) => event.type === "command.rejected")).toBe(false)
    expect(state.player.life.death).toEqual({ cause: "寿尽", age: 3, atYear: 3 })
  })

  it("eventHistory 正确记录 寿终正寝 一次", () => {
    const engine = new GameEngine(stateAtAge(1, 2, 3))
    const { state } = engine.dispatch({ type: "time.advance", amount: 1 })

    expect(state.eventHistory.occurrences["寿终正寝"]).toEqual({
      count: 1,
      lastTriggeredAt: 3,
    })
  })

  it("同 seed + 同输入序列 ⇒ 相同死亡年份、事件流与最终状态", () => {
    const run = () =>
      new GameEngine(stateAtAge(7, 2, 3)).dispatch({ type: "time.advance", amount: 10 })

    const runA = run()
    const runB = run()

    expect(runA.events).toEqual(runB.events)
    expect(runA.state).toEqual(runB.state)
    expect(runA.state.player.life.death?.atYear).toBe(runB.state.player.life.death?.atYear)
  })

  it("终局路径不改入参（冻结 initialState 与默认池表）", () => {
    const frozen = deepFreeze(stateAtAge(1, 2, 3))
    const frozenPools = deepFreeze([...LIFE_EVENT_POOLS])

    const engine = new GameEngine(frozen, frozenPools)
    expect(() => engine.dispatch({ type: "time.advance", amount: 5 })).not.toThrow()
    expect(frozen.player.life.status).toBe("alive")
    expect(frozen.player.life.death).toBeNull()
    expect(frozen.player.age).toBe(2)
    expect(frozen.eventHistory.occurrences["寿终正寝"]).toBeUndefined()
    expect(frozenPools[0]?.id).toBe("终局")
  })
})

describe("GameEngine 终局命令封锁（GAME_ALREADY_ENDED）", () => {
  function deadEngine(seed = 1): { engine: GameEngine; beforeRng: number } {
    const engine = new GameEngine(stateAtAge(seed, 2, 3))
    engine.dispatch({ type: "time.advance", amount: 1 })
    return { engine, beforeRng: engine.currentState.rng.state }
  }

  it("死亡后 time.advance ⇒ GAME_ALREADY_ENDED，状态与 RNG 均不变", () => {
    const { engine, beforeRng } = deadEngine()
    const before = engine.currentState
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 5 })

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

  it("终局拒绝优先于修炼配置校验（CONFIG_INVALID 也让位）", () => {
    const invalidConfig = {
      stages: [],
      nodes: [],
      entryNodeId: "missing",
    } satisfies CultivationConfig

    const { engine } = deadEngine()
    // 构造带非法配置的已死亡引擎：直接换壳，state 沿用死亡局面
    const deadState = engine.currentState
    const withBadConfig = new GameEngine(deadState, [], { config: invalidConfig })
    const { state, events } = withBadConfig.dispatch({ type: "cultivation.breakthrough" })

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: "command.rejected", code: "GAME_ALREADY_ENDED" })
    expect(state).toBe(deadState)
  })
})
