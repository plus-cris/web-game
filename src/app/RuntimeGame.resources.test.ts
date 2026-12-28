import { TICKS_PER_YEAR, TICKS_PER_SEASON } from "../core/index.ts"
import { describe, expect, it } from "vitest"
import { RuntimeGame } from "./RuntimeGame.ts"
import { createInitialState } from "../testing/createInitialState.ts"
import { createNewGame } from "./createNewGame.ts"
import { runLifeSimulation } from "../simulator/scenarios/life/runLifeSimulation.ts"
import { runFullLifeSimulation } from "../simulator/cli.ts"
import { NO_TECHNIQUE_KEY } from "../simulator/scenarios/full-life/FullLifeTypes.ts"
import { createTestGameState } from "../testing/gameStateFixtures.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import { createNeutralModifiers } from "../testing/modifierFixtures.ts"
import { fixedLife } from "../testing/lifeFixtures.ts"
import { testEvent, testPool } from "../testing/lifeEventFixtures.ts"
import { CULTIVATION_CONFIG } from "../data/module/cultivation/index.ts"
import { ELEMENTS } from "../data/module/rebirth/index.ts"
import { TECHNIQUE_TABLE } from "../data/module/techniques/index.ts"
import type { ResourcesConfig } from "../modules/resources/index.ts"
import type { LifeEventPoolDefinition } from "../modules/life-events/index.ts"
import type { DomainEvent } from "./GameEvent.ts"
import { createTestWorld } from "../testing/worldFixtures.ts"

describe("RuntimeGame 资源注入（v0.9）", () => {
  it("非法资源配置 ⇒ 构造期抛错", () => {
    const bad: ResourcesConfig = {
      气血: { initial: 100, min: 50, max: 40 }, // min > max
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 0, min: 0, max: null },
    }
    expect(
      () =>
        new RuntimeGame(createTestGameState(), [], undefined, bad),
    ).toThrow(/资源配置非法/)
  })

  it("截断边界随引擎注入的配置走（运行时注入契约，resolver 不硬编码）", () => {
    // 同一池（每年 气血 +50）、同 seed；只有注入配置不同
    const pools: readonly LifeEventPoolDefinition[] = [
      testPool("养气", 10, [
        testEvent("吐纳", { effects: [{ type: "resource.change", resource: "气血", amount: 50 }] }),
      ]),
    ]
    const wide: ResourcesConfig = {
      气血: { initial: 90, min: 0, max: 200 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 0, min: 0, max: null },
    }
    const runWith = (config: ResourcesConfig) => {
      const state = createInitialState({ world: createTestWorld(),
        naturalLifespan: 80,
        seed: 7,
        innate: createTestInnateProfile(),
        resources: config,
      })
      const engine = new RuntimeGame(state, pools, undefined, config)
      return engine.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON })
    }

    const wideRun = runWith(wide)
    // 生产表 max=100：90 + 50 截断为 100
    const defaultRun = (() => {
      const state = createTestGameState({ seed: 7, player: { resources: { 气血: 90 } } })
      const engine = new RuntimeGame(state, pools)
      return engine.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON })
    })()

    expect(defaultRun.state.player.acquired.resources["气血"]).toBe(100)
    expect(wideRun.state.player.acquired.resources["气血"]).toBe(140)
    // 事件流如实记录 requested 与 applied 的差
    const wideChange = wideRun.events.find(
      (event): event is Extract<DomainEvent, { type: "resource.changed" }> =>
        event.type === "resource.changed",
    )
    expect(wideChange).toMatchObject({
      resource: "气血",
      before: 90,
      requestedDelta: 50,
      appliedDelta: 50,
      after: 140,
    })
  })

  it("resource.changed 事件流自洽：after = before + appliedDelta，且与前一同资源事件衔接", () => {
    const { finalState, events } = runLifeSimulation({
      initialState: createNewGame({ seed: 20260901, life: fixedLife(40) }),
      years: 40,
    })

    const lastAfter: Partial<Record<"气血" | "灵石" | "声望" | "真气", number>> = {}
    let changedCount = 0
    for (const event of events) {
      if (event.type !== "resource.changed") {
        continue
      }
      changedCount++
      expect(event.after).toBe(event.before + event.appliedDelta)
      // 前一事件的 after 就是本事件的 before（无旁路写入）
      const previous = lastAfter[event.resource]
      if (previous !== undefined) {
        expect(event.before).toBe(previous)
      }
      lastAfter[event.resource] = event.after
    }
    // v0.9 内容下资源变化必然发生（杂役磨砺在 40 年人生中反复触发）
    expect(changedCount).toBeGreaterThan(0)
    // 事件流终值与状态一致
    for (const id of ["气血", "灵石", "声望"] as const) {
      const value = lastAfter[id]
      if (value !== undefined) {
        expect(finalState.player.acquired.resources[id]).toBe(value)
      }
    }
  })
})

describe("确定性（同 seed + 同命令序列 ⇒ 完全相同局面，v0.9）", () => {
  const commands = { life: fixedLife(40) } as const

  it("生产池下两次完整人生：状态与事件流逐字节一致", () => {
    const runA = runLifeSimulation({
      initialState: createNewGame({ seed: 987654, ...commands }),
      years: 40,
    })
    const runB = runLifeSimulation({
      initialState: createNewGame({ seed: 987654, ...commands }),
      years: 40,
    })

    expect(JSON.stringify(runA.finalState)).toBe(JSON.stringify(runB.finalState))
    expect(JSON.stringify(runA.events)).toBe(JSON.stringify(runB.events))
    // 资源终值参与确定性闭环
    expect(runA.finalState.player.acquired.resources).toEqual(
      runB.finalState.player.acquired.resources,
    )
  })

  it("不同 seed ⇒ 事件流不同（资源路径参与分流）", () => {
    const runA = runLifeSimulation({
      initialState: createNewGame({ seed: 111, life: fixedLife(40) }),
      years: 40,
    })
    const runB = runLifeSimulation({
      initialState: createNewGame({ seed: 222, life: fixedLife(40) }),
      years: 40,
    })

    expect(JSON.stringify(runA.events)).not.toBe(JSON.stringify(runB.events))
  })
})

describe("自动因果链行为（自定义最小池，v0.9）", () => {
  /**
   * 打工池：每年 灵石 +10（无门槛）。
   * 消费池：灵石 ≥20 才可入池，触发后 灵石 -20、修为 +15，cooldown 3。
   * 断言：购药只发生在「当时灵石 ≥ 20」；触发后灵石回落、
   * 修为只在购药后增长——早期事件改变后续事件资格与结果的完整闭环。
   */
  const WORK: { type: "resource.change"; resource: "灵石"; amount: number } = {
    type: "resource.change",
    resource: "灵石",
    amount: 10,
  }

  function causalPools(threshold: number): LifeEventPoolDefinition[] {
    return [
      testPool("打工", 10, [testEvent("杂役", { effects: [WORK] })]),
      {
        id: "消费",
        order: 20,
        conditions: [],
        selection: { draws: 1, triggerChance: 1, replacement: false },
        events: [
          {
            id: "购药",
            conditions: [{ type: "resource.at_least", resource: "灵石", value: threshold }],
            cooldown: 3,
            weight: 1,
            effects: [
              { type: "resource.change", resource: "灵石", amount: -20 },
              { type: "cultivation.add", amount: 15 },
            ],
          },
        ],
      },
    ]
  }

  function runCausalLife(pools: readonly LifeEventPoolDefinition[], seasons: number) {
    // v0.14：中性 ×1 修正——本组用例聚焦资源因果链，修为保持基础值口径
    const engine = new RuntimeGame(
      createTestGameState({ seed: 42 }),
      pools,
      {
        config: CULTIVATION_CONFIG,
        modifiers: { cultivationGain: createNeutralModifiers().cultivationGain },
      },
    )
    return engine.dispatch({ type: "time.advance", amount: seasons * TICKS_PER_SEASON })
  }

  it("灵石门槛因果链：攒钱 → 购药解锁 → 消耗灵石换修为（资格与结果双重联动）", () => {
    const { state, events } = runCausalLife(causalPools(20), 12)

    const purchases = events.filter(
      (event): event is Extract<DomainEvent, { type: "life_event.triggered" }> =>
        event.type === "life_event.triggered" && event.eventId === "购药",
    )
    expect(purchases.length).toBeGreaterThan(0)

    // 事件流级因果断言：购药事件块内的第一条灵石变化即扣除，
    // before ≥ 20（资格门槛在结算瞬间成立）、after = before - 20
    let deductions = 0
    let afterPurchase = false
    for (const event of events) {
      if (event.type === "life_event.triggered" && event.eventId === "购药") {
        afterPurchase = true
      } else if (
        event.type === "resource.changed" &&
        event.resource === "灵石" &&
        afterPurchase
      ) {
        deductions++
        expect(event.appliedDelta).toBe(-20)
        expect(event.before).toBeGreaterThanOrEqual(20)
        expect(event.after).toBe(event.before - 20)
        afterPurchase = false
      }
    }
    expect(deductions).toBe(purchases.length)
    // 修为只来自购药（打工池不含 cultivation.add）
    expect(state.player.cultivation.exp).toBe(15 * purchases.length)
    // 灵石终值 = 10 × 12 - 20 × 购药次数（打工每季必触发）
    expect(state.player.acquired.resources["灵石"]).toBe(10 * 12 - 20 * purchases.length)
  })

  it("门槛不可达时因果链关闭：购药零触发、修为零增长、灵石单调累积", () => {
    const { state, events } = runCausalLife(causalPools(10_000), 12)

    expect(
      events.some((event) => event.type === "life_event.triggered" && event.eventId === "购药"),
    ).toBe(false)
    expect(state.player.cultivation.exp).toBe(0)
    expect(state.player.acquired.resources["灵石"]).toBe(120)
  })

  it("固定 seed 下因果链结果稳定：两次运行状态与事件流完全一致", () => {
    const runA = runCausalLife(causalPools(20), 12)
    const runB = runCausalLife(causalPools(20), 12)
    expect(JSON.stringify(runA.state)).toBe(JSON.stringify(runB.state))
    expect(JSON.stringify(runA.events)).toBe(JSON.stringify(runB.events))
  })

  it("气血低门槛静养链：耗损 → 自动恢复（at_most 门控 + cooldown）", () => {
    const pools: LifeEventPoolDefinition[] = [
      testPool("劳作", 10, [
        testEvent("重役", { effects: [{ type: "resource.change", resource: "气血", amount: -12 }] }),
      ]),
      {
        id: "休养",
        order: 20,
        conditions: [],
        selection: { draws: 1, triggerChance: 1, replacement: false },
        events: [
          {
            id: "静养",
            conditions: [{ type: "resource.at_most", resource: "气血", value: 60 }],
            cooldown: 2,
            weight: 1,
            effects: [{ type: "resource.change", resource: "气血", amount: 15 }],
          },
        ],
      },
    ]
    const engine = new RuntimeGame(
      createTestGameState({ seed: 42 }),
      pools,
    )
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 10 * TICKS_PER_YEAR })

    const rests = events.filter(
      (event): event is Extract<DomainEvent, { type: "life_event.triggered" }> =>
        event.type === "life_event.triggered" && event.eventId === "静养",
    )
    expect(rests.length).toBeGreaterThan(0)
    // 静养前的气血都 ≤ 60（门控生效），恢复 +15 且不超过 100
    let last = 100
    let expectRestCheck = false
    for (const event of events) {
      if (event.type === "life_event.triggered" && event.eventId === "静养") {
        expectRestCheck = true
      } else if (event.type === "resource.changed" && event.resource === "气血") {
        if (expectRestCheck && event.appliedDelta > 0) {
          expect(event.before).toBeLessThanOrEqual(60)
          expect(event.appliedDelta).toBe(15)
          expectRestCheck = false
        }
        last = event.after
      }
    }
    expect(last).toBe(state.player.acquired.resources["气血"])
    expect(last).toBeGreaterThanOrEqual(0)
    expect(last).toBeLessThanOrEqual(100)
  })
})

describe("真气资源（v0.11）", () => {
  const qiPools: readonly LifeEventPoolDefinition[] = [
    testPool("吐纳", 10, [
      testEvent("炼气吐纳", { effects: [{ type: "resource.change", resource: "真气", amount: 30 }] }),
    ]),
  ]

  // 「默认初值 0（含真气）+ 两次创建引用不共享」由 GameState.test.ts 锁定，此处不再重复。

  it("变化走 resource.changed 全链：注入 max=50 截断，事件流记录 requested ≠ applied", () => {
    const resources: ResourcesConfig = {
      气血: { initial: 100, min: 0, max: 100 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 30, min: 0, max: 50 },
    }
    const engine = new RuntimeGame(
      createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 7, innate: createTestInnateProfile(), resources }),
      qiPools,
      undefined,
      resources,
    )

    const { state, events } = engine.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON })

    expect(state.player.acquired.resources["真气"]).toBe(50)
    const change = events.find(
      (event): event is Extract<DomainEvent, { type: "resource.changed" }> =>
        event.type === "resource.changed" && event.resource === "真气",
    )
    expect(change).toMatchObject({
      before: 30,
      requestedDelta: 30,
      appliedDelta: 20,
      after: 50,
    })
  })

  it("生产表下扣减到负 ⇒ 截断到 min=0（下限截断与 JSON 可序列化）", () => {
    const engine = new RuntimeGame(
      createTestGameState({ seed: 7 }),
      [
        testPool("耗损", 10, [
          testEvent("真气耗损", { effects: [{ type: "resource.change", resource: "真气", amount: -8 }] }),
        ]),
      ],
    )

    const { state } = engine.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON })

    expect(state.player.acquired.resources["真气"]).toBe(0)
    // 存档通道：含真气的完整 GameState 可 JSON 往返
    const restored = JSON.parse(JSON.stringify(state)) as typeof state
    expect(restored.player.acquired.resources).toEqual({
      气血: state.player.acquired.resources["气血"],
      灵石: state.player.acquired.resources["灵石"],
      声望: state.player.acquired.resources["声望"],
      真气: 0,
    })
  })
})


describe("v0.15 正式功法与修为速度端到端不变式", () => {
  it("单局：传功前后倍率分段、主灵根映射与寿终闭环成立", () => {
    const { finalState, events } = runLifeSimulation({
      initialState: createNewGame({ seed: 2 }),
      years: 300,
    })

    const learned = events.find(
      (event): event is Extract<DomainEvent, { type: "technique.learned" }> =>
        event.type === "technique.learned",
    )
    const expectedTechnique =
      TECHNIQUE_TABLE.mainRootTechniqueByElement[finalState.player.innate.mainRootElement]
    expect(learned?.techniqueId).toBe(expectedTechnique)
    expect(learned?.becameActive).toBe(true)
    expect(finalState.player.acquired.techniques.activeTechniqueId).toBe(expectedTechnique)

    const learnedIndex = events.findIndex((event) => event.type === "technique.learned")
    const gained = events.filter(
      (event): event is Extract<DomainEvent, { type: "cultivation.gained" }> =>
        event.type === "cultivation.gained",
    )
    const beforeLearning = gained.filter((event) => events.indexOf(event) < learnedIndex)
    const afterLearning = gained.filter((event) => events.indexOf(event) > learnedIndex)
    expect(beforeLearning.length).toBeGreaterThan(0)
    expect(beforeLearning.every((event) => event.multiplierBps === 10000)).toBe(true)
    expect(afterLearning.length).toBeGreaterThan(0)
    expect(new Set(afterLearning.map((event) => event.multiplierBps)).size).toBe(1)
    expect(afterLearning[0]?.multiplierBps).toBeGreaterThan(10000)

    const deathEvents = events.filter((event) => event.type === "character.died")
    expect(deathEvents).toHaveLength(1)
    expect(finalState.player.life.status).toBe("dead")
    expect(finalState.player.life.death?.age).toBe(finalState.player.life.lifespanLimit)
  })

  it("50 局聚合：样本守恒、功法映射零错位、传法结果与学会数量一致", () => {
    const runs = 50
    const result = runFullLifeSimulation({ runs, seed: "engine-integration-v015" }).result

    expect(result.total).toBe(runs)
    expect(result.naturalLifespan.count).toBe(runs)
    expect(result.finalExp.count).toBe(runs)
    expect(Object.values(result.deathCause).reduce((sum, entry) => sum + entry.count, 0)).toBe(runs)
    for (const summary of Object.values(result.resources)) {
      expect(summary.count).toBe(runs)
    }

    const techniqueTotal = Object.values(result.finalTechnique).reduce(
      (sum, entry) => sum + entry.count,
      0,
    )
    expect(techniqueTotal).toBe(runs)
    const noTechniqueRuns = result.finalTechnique[NO_TECHNIQUE_KEY]?.count ?? 0
    let learnedRuns = 0
    for (const element of ELEMENTS) {
      const expectedTechnique = TECHNIQUE_TABLE.mainRootTechniqueByElement[element]
      const entries = result.techniqueByMainRoot[element]
      for (const [techniqueId, count] of Object.entries(entries)) {
        if (techniqueId !== NO_TECHNIQUE_KEY) {
          expect(techniqueId).toBe(expectedTechnique)
          learnedRuns += count
        }
      }
    }
    expect(learnedRuns).toBe(runs - noTechniqueRuns)

    const transmissionOutcomes = Object.entries(result.outcomeTotals)
      .filter(([key]) => key.startsWith("老道传法:"))
      .reduce((sum, [, count]) => sum + count, 0)
    expect(transmissionOutcomes).toBe(learnedRuns)
  })
})
