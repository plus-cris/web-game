import type { LifeConfig } from "../systems/life/life.types.ts"
import { describe, expect, it } from "vitest"
import { createHash } from "node:crypto"
import { GameEngine } from "./GameEngine.ts"
import { createInitialState } from "./GameState.ts"
import { createNewGame } from "../systems/genesis/createNewGame.ts"
import { runLifeSimulation } from "../simulator/scenarios/life/runLifeSimulation.ts"
import { runFullLifeSimulation } from "../simulator/cli.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import type { ResourcesConfig } from "./resources/resource.types.ts"
import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"
import type { DomainEvent } from "./DomainEvent.ts"

/** 锁定寿元的测试 LifeConfig：偏移与体质系数归零，寿元恒等于 n */
function fixedLife(n: number): LifeConfig {
  return { baseLifespan: n, randomOffsetMin: 0, randomOffsetMax: 0, constitutionFactor: 0 }
}

/** 单事件池：每年必触发（chance 1 + 单候选抽取） */
function singleEventPool(poolId: string, order: number, event: {
  id: string
  conditions?: never
  weight: number
  effects: DomainEventEffectShorthand
}): LifeEventPoolDefinition {
  return {
    id: poolId,
    order,
    conditions: [],
    selection: { draws: 1, triggerChance: 1, replacement: false },
    events: [
      { id: event.id, conditions: [], weight: event.weight, effects: event.effects },
    ],
  } as LifeEventPoolDefinition
}

type DomainEventEffectShorthand = ReadonlyArray<{ type: "resource.change"; resource: "气血" | "灵石" | "声望" | "真气"; amount: number } | { type: "cultivation.add"; amount: number }>

describe("GameEngine 资源注入（v0.9）", () => {
  it("非法资源配置 ⇒ 构造期抛错", () => {
    const bad: ResourcesConfig = {
      气血: { initial: 100, min: 50, max: 40 }, // min > max
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 0, min: 0, max: null },
    }
    expect(
      () =>
        new GameEngine(createInitialState({ naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), [], undefined, bad),
    ).toThrow(/资源配置非法/)
  })

  it("截断边界随引擎注入的配置走（运行时注入契约，resolver 不硬编码）", () => {
    // 同一池（每年 气血 +50）、同 seed；只有注入配置不同
    const pools: readonly LifeEventPoolDefinition[] = [
      singleEventPool("养气", 10, {
        id: "吐纳",
        weight: 1,
        effects: [{ type: "resource.change", resource: "气血", amount: 50 }],
      }),
    ]
    const wide: ResourcesConfig = {
      气血: { initial: 90, min: 0, max: 200 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 0, min: 0, max: null },
    }
    const runWith = (config: ResourcesConfig) => {
      const state = createInitialState({
        naturalLifespan: 80,
        seed: 7,
        innate: createTestInnateProfile(),
        resources: config,
      })
      const engine = new GameEngine(state, pools, undefined, config)
      return engine.dispatch({ type: "time.advance", amount: 1 })
    }

    const wideRun = runWith(wide)
    // 生产表 max=100：90 + 50 截断为 100
    const defaultRun = (() => {
      const state = createInitialState({ naturalLifespan: 80, seed: 7, innate: createTestInnateProfile() })
      state.player.acquired.resources["气血"] = 90
      const engine = new GameEngine(state, pools)
      return engine.dispatch({ type: "time.advance", amount: 1 })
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
      singleEventPool("打工", 10, { id: "杂役", weight: 1, effects: [WORK] }),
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

  function runCausalLife(pools: readonly LifeEventPoolDefinition[], years: number) {
    const engine = new GameEngine(
      createInitialState({ naturalLifespan: 80, seed: 42, innate: createTestInnateProfile() }),
      pools,
    )
    return engine.dispatch({ type: "time.advance", amount: years })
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
    // 灵石终值 = 10 × 12 - 20 × 购药次数（打工每年必触发）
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
      singleEventPool("劳作", 10, {
        id: "重役",
        weight: 1,
        effects: [{ type: "resource.change", resource: "气血", amount: -12 }],
      }),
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
    const engine = new GameEngine(
      createInitialState({ naturalLifespan: 80, seed: 42, innate: createTestInnateProfile() }),
      pools,
    )
    const { state, events } = engine.dispatch({ type: "time.advance", amount: 10 })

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
    singleEventPool("吐纳", 10, {
      id: "炼气吐纳",
      weight: 1,
      effects: [{ type: "resource.change", resource: "真气", amount: 30 }],
    }),
  ]

  it("正确初始化：默认生产表初值 0，且两次开局资源对象互不共享引用", () => {
    const a = createInitialState({ naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    const b = createInitialState({ naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })

    expect(a.player.acquired.resources["真气"]).toBe(0)
    a.player.acquired.resources["真气"] = 99
    expect(b.player.acquired.resources["真气"]).toBe(0)
  })

  it("变化走 resource.changed 全链：注入 max=50 截断，事件流记录 requested ≠ applied", () => {
    const resources: ResourcesConfig = {
      气血: { initial: 100, min: 0, max: 100 },
      灵石: { initial: 0, min: 0, max: null },
      声望: { initial: 0, min: -100, max: 100 },
      真气: { initial: 30, min: 0, max: 50 },
    }
    const engine = new GameEngine(
      createInitialState({ naturalLifespan: 80, seed: 7, innate: createTestInnateProfile(), resources }),
      qiPools,
      undefined,
      resources,
    )

    const { state, events } = engine.dispatch({ type: "time.advance", amount: 1 })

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
    const engine = new GameEngine(
      createInitialState({ naturalLifespan: 80, seed: 7, innate: createTestInnateProfile() }),
      [
        singleEventPool("耗损", 10, {
          id: "真气耗损",
          weight: 1,
          effects: [{ type: "resource.change", resource: "真气", amount: -8 }],
        }),
      ],
    )

    const { state } = engine.dispatch({ type: "time.advance", amount: 1 })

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

describe("v0.12 基线迁移：寿元抽取消耗 RNG，事件流整体移动", () => {
  /**
   * 金标史：
   * - v0.10 → v0.11：新增真气资源键零 RNG 消耗，基线逐字节不变。
   * - v0.11 → v0.12（本次）：投胎链在 reincarnate 之后新增一次
   *   rng.int(-5, 5) 寿元抽取（calculateInitialLifespan），同一 RNG 流的
   *   后续人生事件序列整体移动；且寿元由固定 80 变为体质结算值
   *   （约 62～98），死亡年龄随之漂移。属于 v0.12 规格内的预期变化，
   *   故重新采集金标：
   * - 单局 seed=314159：naturalLifespan=76（<80，寿终截断 80 年循环），
   *   完整事件流 JSON 的 sha256；
   * - full-life 200 局 seed=v011-baseline：境界分布 / 突破 / 修为 /
   *   资源 / 事件计数 / 寿元统计。
   */
  it("单局事件流金标（sha256）与终局状态", () => {
    const { finalState, events } = runLifeSimulation({
      initialState: createNewGame({ seed: 314159 }),
      years: 80,
    })

    const hash = createHash("sha256").update(JSON.stringify(events)).digest("hex")
    expect(hash).toBe("241d64525d9429921a8765e630fec5e7f13f3cad3b6c7c6bbe5c129f6e4c276f")
    // 寿元 76 < 80：角色在第 76 年寿终，终局封锁截断剩余循环
    expect(finalState.player.life.naturalLifespan).toBe(76)
    expect(finalState.player.life.lifespanLimit).toBe(76)
    expect(finalState.player.life.death).toEqual({ cause: "寿尽", age: 76, atYear: 76 })
    expect(finalState.player.cultivation).toMatchObject({ stage: "凡人", phase: null, exp: 1255 })
    expect(finalState.player.acquired.resources["气血"]).toBe(70)
    expect(finalState.player.acquired.resources["灵石"]).toBe(10)
    expect(finalState.player.acquired.resources["声望"]).toBe(100)
    // 真气作为新增键存在且为初值（全程无真气事件）
    expect(finalState.player.acquired.resources["真气"]).toBe(0)
  })

  it("full-life 200 局聚合金标（境界 / 突破 / 修为 / 资源 / 事件 / 寿元）", () => {
    const result = runFullLifeSimulation({ runs: 200, seed: "v011-baseline" }).result

    expect(result.total).toBe(200)
    expect(result.finalRealm).toEqual({
      "炼气:后期": { count: 111, rate: 0.555 },
      "炼气:大圆满": { count: 58, rate: 0.29 },
      "炼气:中期": { count: 30, rate: 0.15 },
      "炼气:初期": { count: 1, rate: 0.005 },
    })
    expect(result.stageBreakthroughs).toEqual({ count: 200, sum: 200, min: 1, max: 1, average: 1 })
    expect(result.phaseBreakthroughs).toMatchObject({ count: 200, sum: 426, min: 0, max: 3, average: 2.13 })
    expect(result.finalExp).toEqual({ count: 200, sum: 203850, min: 294, max: 1777, average: 1019.25 })
    expect(result.resources["气血"]).toEqual({ count: 200, sum: 12784, min: 13, max: 75, average: 63.92 })
    expect(result.resources["灵石"]).toEqual({ count: 200, sum: 2558, min: 0, max: 42, average: 12.79 })
    expect(result.resources["声望"]).toEqual({ count: 200, sum: 14040, min: 10, max: 100, average: 70.2 })
    // 新增键：真气统计行存在且全零（内容表尚无真气事件）
    expect(result.resources["真气"]).toEqual({ count: 200, sum: 0, min: 0, max: 0, average: 0 })
    // v0.12 新增统计：动态寿元（理论 62～98，均值接近 80）
    expect(result.naturalLifespan).toEqual({ count: 200, sum: 15894, min: 65, max: 91, average: 79.47 })
    expect(result.eventTotals).toEqual({
      平淡的一天: 9917,
      杂役磨砺: 4303,
      萍水相逢: 1426,
      云游老道: 200,
      老道传法: 200,
      潜心修炼: 10180,
      坊市购药: 508,
      偶有所悟: 759,
      古迹奇遇: 1573,
      静养生息: 966,
      寿终正寝: 200,
      同道指点: 790,
    })
    expect(result.outcomeTotals).toEqual({
      "杂役磨砺:坚持磨炼": 2056,
      "萍水相逢:擦肩而过": 783,
      "潜心修炼:心神不宁": 4840,
      "古迹奇遇:只得残篇": 738,
      "古迹奇遇:获得传承": 835,
      "杂役磨砺:勉强完成": 2247,
      "萍水相逢:得到指点": 643,
      "潜心修炼:心无旁骛": 5340,
    })
  })
})
