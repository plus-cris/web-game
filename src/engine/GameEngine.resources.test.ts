import type { LifeConfig } from "../systems/life/life.types.ts"
import { describe, expect, it } from "vitest"
import { createHash } from "node:crypto"
import { GameEngine } from "./GameEngine.ts"
import { createInitialState } from "./GameState.ts"
import { createNewGame } from "../systems/genesis/createNewGame.ts"
import { runLifeSimulation } from "../simulator/scenarios/life/runLifeSimulation.ts"
import { runFullLifeSimulation } from "../simulator/cli.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import { createNeutralModifiers } from "../testing/modifierFixtures.ts"
import { CULTIVATION_CONFIG } from "../data/cultivation.ts"
import type { ResourcesConfig } from "./resources/resource.types.ts"
import type { LifeEventPoolDefinition } from "../systems/life-events/LifeEventPoolDefinition.ts"
import type { DomainEvent } from "./DomainEvent.ts"
import { createTestWorld } from "../testing/worldFixtures.ts"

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
        new GameEngine(createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() }), [], undefined, bad),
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
      const state = createInitialState({ world: createTestWorld(),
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
      const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 7, innate: createTestInnateProfile() })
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
    // v0.14：中性 ×1 修正——本组用例聚焦资源因果链，修为保持基础值口径
    const engine = new GameEngine(
      createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 42, innate: createTestInnateProfile() }),
      pools,
      {
        config: CULTIVATION_CONFIG,
        modifiers: { cultivationGain: createNeutralModifiers().cultivationGain },
      },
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
      createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 42, innate: createTestInnateProfile() }),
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
    const a = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    const b = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })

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
      createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 7, innate: createTestInnateProfile(), resources }),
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
      createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 7, innate: createTestInnateProfile() }),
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


describe("v0.15 基线迁移：正式功法与修为速度修正闭环", () => {
  /**
   * 金标史：
   * - v0.12 → v0.13：投胎链新增两次世界抽取，事件流漂移。
   * - v0.13 → v0.14：cultivation.add 统一乘全局倍率（主灵根假想功法口径）。
   * - v0.14 → v0.15（本次）：
   *   ① 老道传法效果从 flag.set(掌握基础修炼法)+修为 改为五路 Outcome
   *      （innate.main_root_is 确定性判定，水灵根作末位 fallback）——
   *      事件流新增 life_event.outcome_resolved 与 technique.learned，
   *      移除 flag.set；功法解锁条件（潜心修炼/偶有所悟/坊市购药）从
   *      flag.exists 改为 technique.active，候选资格语义等价、零 RNG；
   *   ② 无功法期倍率从「主灵根派生」改为中性 10000（无五行可依，
   *      不读亲和/世界）；学功法后 +1000 BPS（凡品）受 cap 截断。
   *   修为数值变化 → 突破 RNG 消耗年份漂移 → 事件流整体漂移，属规格内
   *   预期，不做随机补齐。重新采集金标：
   * - 单局 seed=314159（主灵根火）：学功法前 gained 一律 10000（首三条
   *   mult=10000 即中性证据），老道传授 赤炎吐纳法 自动主修，其后倍率
   *   12060 = 10000 + 火亲和 2060 + 灵气稀薄 -1000 + 凡品功法 1000；
   *   exp 1376 → 1528；终局资源逐项与 v0.14 一致（resource.change 不经
   *   倍率，资源路径不受修为漂移影响）；flags 只剩 遇见云游老道。
   * - full-life 200 局 seed=v011-baseline：寿元统计逐键不变（15894/65/
   *   91/79.47，功法在投胎后生效）；大圆满 108 → 129、finalExp avg
   *   1278.925 → 1373.235、phase 突破 496 → 518；outcomeTotals 新增
   *   老道传法五路键（36/37/42/47/38 = 200，主灵根映射零错位）。
   */
  it("单局事件流金标（sha256）与终局状态", () => {
    const { finalState, events } = runLifeSimulation({
      initialState: createNewGame({ seed: 314159 }),
      years: 80,
    })

    const hash = createHash("sha256").update(JSON.stringify(events)).digest("hex")
    expect(hash).toBe("408895da86aa1b8e6b515f659d5ffa4d3b1fea72a2d23f5577878dbe61cbf98d")
    // 寿元 76 < 80：角色在第 76 年寿终，终局封锁截断剩余循环（历代一致）
    expect(finalState.player.life.naturalLifespan).toBe(76)
    expect(finalState.player.life.lifespanLimit).toBe(76)
    expect(finalState.player.life.death).toEqual({ cause: "寿尽", age: 76, atYear: 76 })
    // v0.15：主灵根火 ⇒ 云游老道传授 赤炎吐纳法，首本功法自动主修
    const learned = events.find(
      (event): event is Extract<DomainEvent, { type: "technique.learned" }> =>
        event.type === "technique.learned",
    )
    expect(learned).toEqual({
      type: "technique.learned",
      characterId: "player",
      techniqueId: "赤炎吐纳法",
      becameActive: true,
    })
    expect(finalState.player.acquired.techniques).toEqual({
      knownTechniqueIds: ["赤炎吐纳法"],
      activeTechniqueId: "赤炎吐纳法",
    })
    // 倍率分段：学功法前中性 10000（不读主灵根），学功法后 12060（+1000 功法加成）
    const learnedIndex = events.findIndex((event) => event.type === "technique.learned")
    const gained = events.filter(
      (event): event is Extract<DomainEvent, { type: "cultivation.gained" }> =>
        event.type === "cultivation.gained",
    )
    expect(
      gained.filter((event) => events.indexOf(event) < learnedIndex).every(
        (event) => event.multiplierBps === 10000,
      ),
    ).toBe(true)
    expect(
      gained.filter((event) => events.indexOf(event) > learnedIndex).every(
        (event) => event.multiplierBps === 12060,
      ),
    ).toBe(true)
    expect(finalState.player.cultivation).toMatchObject({ stage: "凡人", phase: null, exp: 1528 })
    expect(finalState.player.acquired.resources["气血"]).toBe(49)
    expect(finalState.player.acquired.resources["灵石"]).toBe(12)
    expect(finalState.player.acquired.resources["声望"]).toBe(100)
    expect(finalState.player.acquired.resources["真气"]).toBe(0)
    // v0.13 起世界事实入局；v0.15 起「掌握基础修炼法」flag 移除（功法状态单一真相）
    expect(finalState.world).toEqual({ qiConcentrationId: "灵气稀薄", backgroundId: "百宗并立" })
    expect(finalState.flags).toEqual({ 遇见云游老道: true })
  })

  it("full-life 200 局聚合金标（境界 / 突破 / 修为 / 资源 / 事件 / 寿元 / 功法）", () => {
    const result = runFullLifeSimulation({ runs: 200, seed: "v011-baseline" }).result

    expect(result.total).toBe(200)
    expect(result.finalRealm).toEqual({
      "炼气:大圆满": { count: 129, rate: 0.645 },
      "炼气:后期": { count: 61, rate: 0.305 },
      "炼气:中期": { count: 9, rate: 0.045 },
      "炼气:初期": { count: 1, rate: 0.005 },
    })
    expect(result.stageBreakthroughs).toEqual({ count: 200, sum: 200, min: 1, max: 1, average: 1 })
    expect(result.phaseBreakthroughs).toMatchObject({ count: 200, sum: 518, min: 0, max: 3, average: 2.59 })
    expect(result.finalExp).toEqual({ count: 200, sum: 274647, min: 180, max: 2847, average: 1373.235 })
    expect(result.resources["气血"]).toEqual({ count: 200, sum: 12686, min: 28, max: 75, average: 63.43 })
    expect(result.resources["灵石"]).toEqual({ count: 200, sum: 2254, min: 0, max: 86, average: 11.27 })
    expect(result.resources["声望"]).toEqual({ count: 200, sum: 14235, min: 15, max: 100, average: 71.175 })
    expect(result.resources["真气"]).toEqual({ count: 200, sum: 0, min: 0, max: 0, average: 0 })
    // 寿元统计与 v0.14 基线逐键一致：功法在投胎之后生效，先天结算不受漂移影响
    expect(result.naturalLifespan).toEqual({ count: 200, sum: 15894, min: 65, max: 91, average: 79.47 })
    expect(result.eventTotals).toEqual({
      平淡的一天: 9949,
      杂役磨砺: 4276,
      萍水相逢: 1385,
      云游老道: 200,
      老道传法: 200,
      潜心修炼: 10212,
      坊市购药: 521,
      偶有所悟: 748,
      古迹奇遇: 1504,
      静养生息: 948,
      寿终正寝: 200,
      同道指点: 767,
    })
    expect(result.outcomeTotals).toEqual({
      "杂役磨砺:坚持磨炼": 2061,
      "萍水相逢:擦肩而过": 749,
      "潜心修炼:心神不宁": 4797,
      "古迹奇遇:只得残篇": 733,
      "古迹奇遇:获得传承": 771,
      "杂役磨砺:勉强完成": 2215,
      "萍水相逢:得到指点": 636,
      "潜心修炼:心无旁骛": 5415,
      // v0.15：老道传法五路 Outcome = 主灵根分布（36+37+42+47+38 = 200）
      "老道传法:得授白帝纳气诀": 36,
      "老道传法:得授赤炎吐纳法": 37,
      "老道传法:得授厚土培元功": 42,
      "老道传法:得授青木引气诀": 47,
      "老道传法:得授玄水周天法": 38,
    })
    // v0.15：最终主修功法分布——200 局全部学到功法（无「无功法」结局行）
    expect(result.finalTechnique).toEqual({
      白帝纳气诀: { count: 36, rate: 0.18 },
      赤炎吐纳法: { count: 37, rate: 0.185 },
      厚土培元功: { count: 42, rate: 0.21 },
      青木引气诀: { count: 47, rate: 0.235 },
      玄水周天法: { count: 38, rate: 0.19 },
    })
    // 主灵根 → 功法映射零错位（生产内容始终按五行传授）
    expect(result.techniqueByMainRoot).toEqual({
      木: { 青木引气诀: 47 },
      火: { 赤炎吐纳法: 37 },
      土: { 厚土培元功: 42 },
      金: { 白帝纳气诀: 36 },
      水: { 玄水周天法: 38 },
    })
  })
})
