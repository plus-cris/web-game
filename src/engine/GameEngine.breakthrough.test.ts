import { describe, expect, it } from "vitest"
import { GameEngine } from "./GameEngine.ts"
import { createInitialState } from "./GameState.ts"
import type { GameState } from "./GameState.ts"
import { SeededRandom } from "./rng/SeededRandom.ts"
import { deepFreeze } from "../testing/deepFreeze.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import type { CultivationConfig } from "../systems/cultivation/cultivation.types.ts"
import { createTestWorld } from "../testing/worldFixtures.ts"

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
  return {
    ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed, innate: createTestInnateProfile() }),
    player: {
      id: "player",
      age: 20,
      innate: createTestInnateProfile(),
      acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } },
      cultivation: { stage, phase, exp },
      life: { status: "alive", naturalLifespan: 80, lifespanLimit: 80, death: null },
    },
  }
}

function engineAt(state: GameState, config: CultivationConfig = TWO_STAGE_CONFIG): GameEngine {
  // pools 传空数组：突破命令不依赖人生事件池，保持用例纯净
  return new GameEngine(state, [], { config })
}

function rngAfterOneNext(before: number): number {
  const probe = new SeededRandom(before)
  probe.next()
  return probe.getState()
}

describe("GameEngine.dispatch(cultivation.breakthrough)", () => {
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

  it("小阶段突破必定成功且不消耗 RNG：炼气:初期 → 炼气:中期，exp 完整保留", () => {
    const state = stateAtCultivation(2, "炼气", "初期", 150)
    const engine = engineAt(state)
    const beforeRng = engine.currentState.rng.state
    const result = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(result.events).toEqual([
      {
        type: "cultivation.breakthrough_attempted",
        characterId: "player",
        fromStage: "炼气",
        fromPhase: "初期",
        toStage: "炼气",
        toPhase: "中期",
        kind: "phase",
        exp: 150,
        requiredExp: 100,
      },
      {
        type: "cultivation.phase_advanced",
        characterId: "player",
        stage: "炼气",
        fromPhase: "初期",
        toPhase: "中期",
        exp: 150,
      },
    ])
    expect(result.state.player.cultivation).toEqual({ stage: "炼气", phase: "中期", exp: 150 })
    expect(result.state.rng.state).toBe(beforeRng)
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

  it("高 exp 每次也只推进一个节点（炼气:初期 + 巨额 exp ⇒ 一次只到 中期）", () => {
    const engine = engineAt(stateAtCultivation(6, "炼气", "初期", 999_999))
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(events.filter((event) => event.type === "cultivation.phase_advanced")).toHaveLength(1)
    expect(state.player.cultivation.phase).toBe("中期")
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

  it("状态引用了配置外的节点 ⇒ code=CULTIVATION_STATE_INVALID", () => {
    const engine = engineAt(stateAtCultivation(8, "unknown_stage", null, 100))
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(state).toBe(engine.currentState)
    expect(events[0]).toMatchObject({
      type: "command.rejected",
      code: "CULTIVATION_STATE_INVALID",
    })
  })

  it("注入配置非法 ⇒ code=CULTIVATION_CONFIG_INVALID，不进入判定", () => {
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
    const engine = engineAt(stateAtCultivation(9, "凡人", null, 100), brokenConfig)
    const beforeRng = engine.currentState.rng.state
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(state).toBe(engine.currentState)
    expect(state.rng.state).toBe(beforeRng)
    expect(events[0]).toMatchObject({
      type: "command.rejected",
      code: "CULTIVATION_CONFIG_INVALID",
    })
  })

  it("同 seed + 同状态 + 同命令序列 ⇒ 完全相同的 state 与 events（确定性）", () => {
    const commands = [
      { type: "time.advance", amount: 2 },
      { type: "cultivation.breakthrough", },
      { type: "time.advance", amount: 1 },
      { type: "cultivation.breakthrough", },
      { type: "cultivation.breakthrough", },
    ] as const

    const runA = new GameEngine(
      stateAtCultivation(20260901, "凡人", null, 100),
      [],
      { config: configWithMajorRate(0.5) },
    )
    const runB = new GameEngine(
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
    const engine = new GameEngine(frozen, [], { config: configWithMajorRate(0.5) })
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
