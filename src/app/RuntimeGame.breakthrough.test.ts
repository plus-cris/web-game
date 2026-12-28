import { TICKS_PER_SEASON, TICKS_PER_YEAR } from "../core/index.ts"
import { describe, expect, it } from "vitest"
import { RuntimeGame } from "./RuntimeGame.ts"
import type { GameState } from "./GameState.ts"
import { SeededRandom } from "../modules/rng/index.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"
import { createTestGameState } from "../testing/gameStateFixtures.ts"
import { probabilityMajorBreakthrough } from "../modules/cultivation/index.ts"
import type { CultivationConfig, MajorBreakthroughStrategy } from "../modules/cultivation/index.ts"

/**
 * 测试专用双境界配置：凡人（无 phase）→ 炼气（四 phase）。
 * 数值与生产表无关，只服务于行为断言。
 */
const TWO_STAGE_CONFIG = {
  stages: [
    { id: "凡人", name: "凡人", phases: [] },
    { id: "炼气", name: "炼气", phases: ["初期", "中期", "后期", "大圆满"] },
  ],
  nodes: [
    {
      id: "凡人:根基",
      stage: "凡人",
      phase: null,
      requiredExp: 100,
      next: "炼气:初期",
      majorBreakthroughRate: 1,
    },
    { id: "炼气:初期", stage: "炼气", phase: "初期", requiredExp: 100, next: "炼气:中期" },
    { id: "炼气:中期", stage: "炼气", phase: "中期", requiredExp: 200, next: "炼气:后期" },
    { id: "炼气:后期", stage: "炼气", phase: "后期", requiredExp: 300, next: "炼气:大圆满" },
    { id: "炼气:大圆满", stage: "炼气", phase: "大圆满", requiredExp: null, next: null },
  ],
  entryNodeId: "凡人:根基",
} satisfies CultivationConfig

/** 仅改 凡人→炼气 的成功率，其余复用 TWO_STAGE_CONFIG */
function configWithMajorRate(rate: number): CultivationConfig {
  return {
    ...TWO_STAGE_CONFIG,
    nodes: [
      {
        id: "凡人:根基",
        stage: "凡人",
        phase: null,
        requiredExp: 100,
        next: "炼气:初期",
        majorBreakthroughRate: rate,
      },
      ...TWO_STAGE_CONFIG.nodes.slice(1),
    ],
  }
}

function stateAtCultivation(
  seed: number,
  stage: string,
  phase: string | null,
  exp: number,
): GameState {
  return createTestGameState({
    seed,
    player: {
      age: 20,
      cultivation: { stage, phase, exp },
    },
  })
}

function engineAt(
  state: GameState,
  config: CultivationConfig = TWO_STAGE_CONFIG,
  strategy: MajorBreakthroughStrategy = probabilityMajorBreakthrough,
): RuntimeGame {
  // pools 传空数组：纯策略接缝测试显式注入 strategy
  return new RuntimeGame(state, [], { config, strategy })
}

function rngAfterOneNext(before: number): number {
  const probe = new SeededRandom(before)
  probe.next()
  return probe.getState()
}

describe("RuntimeGame.dispatch(cultivation.breakthrough)", () => {
  it("exp 不足 ⇒ command.rejected(code=CULTIVATION_EXP_INSUFFICIENT)，state 原引用返回且 RNG 不动", () => {
    const engine = engineAt(stateAtCultivation(1, "凡人", null, 99))
    const beforeRng = engine.currentState.rng.state
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(state).toBe(engine.currentState)
    expect(state.rng.state).toBe(beforeRng)
    expect(events).toEqual([
      {
        type: "command.rejected",
        command: { type: "cultivation.breakthrough" },
        reason: expect.stringContaining("99"),
        code: "CULTIVATION_EXP_INSUFFICIENT",
      },
    ])
  })

  it("小阶段手动突破被拒（CULTIVATION_PHASE_EVENT_ONLY）且不消耗 RNG；事件命令推进一阶且保留 exp", async () => {
    const { issueCommand } = await import("../core/index.ts")
    const { cultivationAdvancePhase } = await import("../modules/cultivation/index.ts")
    const state = stateAtCultivation(2, "炼气", "初期", 150)
    const engine = engineAt(state)
    const beforeRng = engine.currentState.rng.state
    const rejected = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(rejected.events).toEqual([
      {
        type: "command.rejected",
        command: { type: "cultivation.breakthrough" },
        code: "CULTIVATION_PHASE_EVENT_ONLY",
        reason: "小境界突破将在修炼事件中自动触发，无需手动突破",
      },
    ])
    expect(rejected.state.player.cultivation).toEqual({ stage: "炼气", phase: "初期", exp: 150 })
    expect(rejected.state.rng.state).toBe(beforeRng)

    const advanced = engine.runtime.dispatch(issueCommand(cultivationAdvancePhase, undefined))
    expect(advanced.events.map((e) => e.type)).toEqual([
      "cultivation.breakthrough_attempted",
      "cultivation.phase_advanced",
    ])
    expect(advanced.snapshot.cultivation).toEqual({ stage: "炼气", phase: "中期", exp: 150 })
    expect(advanced.snapshot.rng.state).toBe(beforeRng)
  })

  it("大境界成功（rate=1）⇒ stage_advanced，进入新境界首 phase，exp 完整保留", () => {
    const engine = engineAt(stateAtCultivation(3, "凡人", null, 120))
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(events[0]?.type).toBe("cultivation.breakthrough_attempted")
    expect(events[1]).toEqual({
      type: "cultivation.stage_advanced",
      characterId: "player",
      fromStage: "凡人",
      toStage: "炼气",
      toPhase: "初期",
      exp: 120,
    })
    expect(state.player.cultivation).toEqual({ stage: "炼气", phase: "初期", exp: 120 })
  })

  it("大境界失败（rate=0）⇒ breakthrough_failed，exp/stage/phase 不变，不推进时间", () => {
    const engine = engineAt(stateAtCultivation(4, "凡人", null, 120), configWithMajorRate(0))
    const before = engine.currentState
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(events).toEqual([
      {
        type: "cultivation.breakthrough_attempted",
        characterId: "player",
        fromStage: "凡人",
        fromPhase: null,
        toStage: "炼气",
        toPhase: "初期",
        kind: "stage",
        exp: 120,
        requiredExp: 100,
      },
      {
        type: "cultivation.breakthrough_failed",
        characterId: "player",
        fromStage: "凡人",
        fromPhase: null,
        toStage: "炼气",
        toPhase: "初期",
        exp: 120,
      },
    ])
    expect(state.player.cultivation).toEqual(before.player.cultivation)
    expect(state.time).toEqual(before.time)
    expect(state.player.age).toBe(before.player.age)
  })

  it("有效大境界尝试恰好消耗一次 RNG（成功与失败路径都只走一次 next）", () => {
    const beforeRng = stateAtCultivation(5, "凡人", null, 100).rng.state
    const expectedAfter = rngAfterOneNext(beforeRng)

    const successEngine = engineAt(stateAtCultivation(5, "凡人", null, 100), configWithMajorRate(1))
    const success = successEngine.dispatch({ type: "cultivation.breakthrough" })
    expect(success.state.rng.state).toBe(expectedAfter)

    const failEngine = engineAt(stateAtCultivation(5, "凡人", null, 100), configWithMajorRate(0))
    const failure = failEngine.dispatch({ type: "cultivation.breakthrough" })
    expect(failure.state.rng.state).toBe(expectedAfter)
  })

  it("高 exp 经事件命令每次也只推进一个节点（炼气:初期 + 巨额 exp ⇒ 一次只到 中期）", async () => {
    const { issueCommand } = await import("../core/index.ts")
    const { cultivationAdvancePhase } = await import("../modules/cultivation/index.ts")
    const engine = engineAt(stateAtCultivation(6, "炼气", "初期", 999_999))
    const result = engine.runtime.dispatch(issueCommand(cultivationAdvancePhase, undefined))

    expect(result.events.filter((event) => event.type === "cultivation.phase_advanced")).toHaveLength(1)
    expect(result.snapshot.cultivation.phase).toBe("中期")
  })

  it("最高节点拒绝（code=CULTIVATION_APEX_REACHED）且不消耗 RNG", () => {
    const engine = engineAt(stateAtCultivation(7, "炼气", "大圆满", 999_999))
    const beforeRng = engine.currentState.rng.state
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(state).toBe(engine.currentState)
    expect(state.rng.state).toBe(beforeRng)
    expect(events).toEqual([
      {
        type: "command.rejected",
        command: { type: "cultivation.breakthrough" },
        reason: expect.any(String),
        code: "CULTIVATION_APEX_REACHED",
      },
    ])
  })

  it("状态引用了配置外的节点：恢复时拒绝，输入与 RNG 不变", () => {
    const initial = deepFreeze(stateAtCultivation(8, "unknown_stage", null, 100))
    const before = structuredClone(initial)
    expect(() => engineAt(initial)).toThrow("修炼存档非法")
    expect(initial).toEqual(before)
  })

  it("注入配置非法：构造期拒绝，不进入判定且输入和 RNG 不变", () => {
    const brokenConfig: CultivationConfig = {
      ...TWO_STAGE_CONFIG,
      nodes: [
        {
          id: "凡人:根基",
          stage: "凡人",
          phase: null,
          requiredExp: 100,
          next: "lianhua:root", // 指向不存在的节点
          majorBreakthroughRate: 1,
        },
        ...TWO_STAGE_CONFIG.nodes.slice(1),
      ],
    }
    const initial = deepFreeze(stateAtCultivation(9, "凡人", null, 100))
    const before = structuredClone(initial)
    expect(() => engineAt(initial, brokenConfig)).toThrow("修炼配置非法")
    expect(initial).toEqual(before)
  })

  it("同 seed + 同状态 + 同命令序列 ⇒ 完全相同的 state 与 events（确定性）", () => {
    const commands = [
      { type: "time.advance", amount: 2 * TICKS_PER_YEAR },
      { type: "cultivation.breakthrough", },
      { type: "time.advance", amount: 1 * TICKS_PER_YEAR },
      { type: "cultivation.breakthrough", },
      { type: "cultivation.breakthrough", },
    ] as const

    const runA = new RuntimeGame(
      stateAtCultivation(20260901, "凡人", null, 100),
      [],
      { config: configWithMajorRate(0.5) },
    )
    const runB = new RuntimeGame(
      stateAtCultivation(20260901, "凡人", null, 100),
      [],
      { config: configWithMajorRate(0.5) },
    )

    for (const command of commands) {
      const a = runA.dispatch(command)
      const b = runB.dispatch(command)
      expect(a.state).toEqual(b.state)
      expect(a.events).toEqual(b.events)
    }
  })

  it("冻结输入后执行（含大境界 RNG 路径）不发生 mutation", () => {
    const frozen = deepFreeze(stateAtCultivation(10, "凡人", null, 120))
    const engine = new RuntimeGame(frozen, [], { config: configWithMajorRate(0.5) })
    expect(() => engine.dispatch({ type: "cultivation.breakthrough" })).not.toThrow()
    expect(frozen.player.cultivation.exp).toBe(120)
  })

  it("大样本概率：rate=0.25 的 stage 突破频率落在 [0.21, 0.29]", () => {
    const RUNS = 4000
    const RATE = 0.25
    const TOLERANCE = 0.04
    const config = configWithMajorRate(RATE)
    let successes = 0

    for (let i = 0; i < RUNS; i++) {
      // 每 run 必须换 seed：同 seed 会得到完全相同的判定，频率退化为 0 或 1
      const engine = engineAt(stateAtCultivation(20_000 + i, "凡人", null, 100), config)
      const { events } = engine.dispatch({ type: "cultivation.breakthrough" })
      if (events.some((event) => event.type === "cultivation.stage_advanced")) {
        successes++
      }
    }

    const frequency = successes / RUNS
    expect(frequency).toBeGreaterThan(RATE - TOLERANCE)
    expect(frequency).toBeLessThan(RATE + TOLERANCE)
  })
})

it("突破预览沿用正式门槛，查询不消耗随机数，战报期间给出封锁原因", async () => {
  const { createGameRuntime } = await import("./createGameRuntime.ts")
  const { resolveEncounter } = await import("./BattleRuntime.ts")
  const { runQuery, issueCommand } = await import("../core/index.ts")
  const { breakthroughPreviewQuery, cultivationAdd, cultivationBreakthrough } = await import("../modules/cultivation/index.ts")
  const game = createGameRuntime({ seed: 1, pools: [] })
  const preview = () => game.query(runQuery(breakthroughPreviewQuery, undefined))
  const before = game.getSnapshot().rng
  const first = preview()
  expect(first.available).toBe(false)
  expect(first.kind).toBe("stage")
  expect(first.tribulationEnemyId).toBe("炼气雷劫化形")
  expect(first.next).toEqual({ stage: "炼气", phase: "初期" })
  expect(game.dispatch(issueCommand(cultivationBreakthrough, undefined)).events[0]).toMatchObject({ reason: first.reason })
  expect(game.getSnapshot().rng).toEqual(before)
  game.dispatch(issueCommand(cultivationAdd, { baseAmount: first.requiredExp! * 2 }))
  expect(preview().available).toBe(true)
  game.dispatch(issueCommand(resolveEncounter, { enemyId: "山道野狼" }))
  expect(preview()).toMatchObject({ available: false, reason: "请先看完战报并继续" })
})

it("大境界生产模式强制进入雷劫化形战斗：胜则晋升，低血战败死因为天劫，寿尽渡劫倒数第二季必触发", async () => {
  const { createGameRuntime } = await import("./createGameRuntime.ts")
  const { advanceAndComplete, completeBattleReports } = await import("./completeBattleReports.ts")
  const { issueCommand } = await import("../core/index.ts")
  const { cultivationBreakthrough } = await import("../modules/cultivation/index.ts")
  const { LIFE_EVENT_POOLS } = await import("../data/module/life-events/index.ts")

  // 1. 凡人→炼气 手动突破强制迎战炼气雷劫化形并带被动金属性伤害
  const winEngine = new RuntimeGame(stateAtCultivation(42, "凡人", null, 120), [])
  const winRes = winEngine.dispatch({ type: "cultivation.breakthrough" })
  const battleEvent = winRes.events.find((e) => e.type === "battle.resolved")
  expect(battleEvent?.type).toBe("battle.resolved")
  if (battleEvent?.type === "battle.resolved") {
    expect(battleEvent.report.participants.enemy).toBe("炼气雷劫化形")
    expect(battleEvent.report.facts.some((f) => f.type === "passive_damage" && f.element === "金")).toBe(true)
  }
  expect(winRes.state.player.cultivation).toEqual({ stage: "炼气", phase: "初期", exp: 120 })

  // 2. 低血量强冲筑基雷劫化形战败，死因为「天劫」
  const lowHpState = createTestGameState({
    seed: 42,
    player: {
      age: 40,
      cultivation: { stage: "炼气", phase: "大圆满", exp: 3000 },
      resources: { 气血: 10 },
    },
  })
  const loseEngine = new RuntimeGame(lowHpState, [])
  const loseRes = loseEngine.dispatch({ type: "cultivation.breakthrough" })
  expect(loseRes.state.player.life.status).toBe("dead")
  expect(loseRes.state.player.life.death?.cause).toBe("天劫")
  expect(loseRes.state.player.cultivation.stage).toBe("炼气")

  // 3. 寿尽渡劫在倒数第二个季（剩余 2 季）100% 必触发并延寿续命
  const trainingPool = LIFE_EVENT_POOLS.find((pool) => pool.id === "修炼")!
  const endState = createTestGameState({
    seed: 77,
    year: 69,
    player: {
      age: 69,
      life: { naturalLifespan: 70, lifespanLimit: 70 },
      cultivation: { stage: "炼气", phase: "大圆满", exp: 3000 },
      resources: { 气血: 360, 真气: 180 },
    },
  })
  const runtime = createGameRuntime({
    restore: {
      ticks: 69 * TICKS_PER_YEAR + TICKS_PER_SEASON, // 69岁夏（剩余 3 季）
      character: { id: endState.player.id, age: 69, innate: endState.player.innate, life: endState.player.life },
      world: endState.world,
      rng: endState.rng,
      cultivation: endState.player.cultivation,
      resources: endState.player.acquired.resources,
      techniques: endState.player.acquired.techniques,
      flags: {},
      eventHistory: { occurrences: {} },
      battle: endState.battle,
      worldProtection: endState.worldProtection,
      inventory: endState.inventory,
      exploration: endState.exploration,
    },
    pools: [{ ...trainingPool, events: [trainingPool.events.find((e) => e.id === "寿尽渡劫")!] }],
  })
  const triggered = advanceAndComplete(runtime, TICKS_PER_SEASON) // 进入 69岁秋（剩余 2 季 = 倒数第二季）
  completeBattleReports(runtime)
  expect(triggered.events.some((e) => e.type === "life_event.triggered" && e.eventId === "寿尽渡劫")).toBe(true)
  expect(triggered.events.some((e) => e.type === "battle.resolved")).toBe(true)
  // 若未战死则必已晋升筑基并延长寿元；无论胜负都必定触发了雷劫战斗
  if (triggered.snapshot.player.character?.life.status === "alive") {
    expect(triggered.snapshot.cultivation.stage).toBe("筑基")
    expect(triggered.snapshot.player.character.life.lifespanLimit).toBeGreaterThan(70)
  } else {
    expect(triggered.snapshot.player.character?.life.death?.cause).toBe("天劫")
  }
})
