import { TICKS_PER_YEAR, TICKS_PER_SEASON, calendarFromTicks } from "../../core/index.ts"
import { createOwnerHarness } from "../../testing/ownerHarness.ts"
import { RuntimeGame } from "../../app/RuntimeGame.ts"
import { describe, expect, it } from "vitest"
import { emitEvent, issueCommand, runQuery, seasonAdvanced } from "../../core/index.ts"
import { LIFE_EVENT_POOLS } from "../../data/module/life-events/index.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { testEvent, testPool } from "../../testing/lifeEventFixtures.ts"
import { SeededRandom } from "../rng/index.ts"
import { RESOURCE_CONFIG } from "../../data/module/resources/index.ts"
import { resourcesSynchronize } from "../resources/index.ts"
import { sectAdvanceSeason } from "../sect/index.ts"
import { sanctuaryAdvanceSeason } from "../sanctuary/index.ts"
import { resolveTick } from "../../testing/lifeEventHarness.ts"
import type { DomainEvent } from "../../app/GameEvent.ts"
import {
  lifeEventsResolveTick, lifeEventsStateQuery, lifeEventTriggered,
} from "./index.ts"
import type { LifeEventPoolDefinition } from "./index.ts"

/** 真实 Owner 桥：LifeEvents 只持有历史，其他状态经生产命令结算。 */
function setup(pools: readonly LifeEventPoolDefinition[], initial = createTestGameState({ year: 10 })) {
  const game = createOwnerHarness({ ...initial, rng: { state: 314159 } }, { pools, subscribeToTicks: true })
  const events: DomainEvent[] = []
  game.bus.subscribeAll((type, payload) => {
    if (!type.startsWith("core.") && !type.startsWith("time.")) events.push({ type, ...payload as Record<string, unknown> } as DomainEvent)
  })
  return {
    ...game, module: game.lifeEvents, events,
    tick: () => game.bus.dispatchCommand(issueCommand(lifeEventsResolveTick, undefined)),
    state: game.read,
    // 仅推进测试时钟，恢复年龄由 Character 自身校验；同步宗门与洞府季推进，实际订阅时序另有测试覆盖。
    advance: () => {
      game.clock.restore({ ticks: game.clock.getState().ticks + TICKS_PER_SEASON })
      const character = game.character.getState()!
      game.character.restore({ ...character, age: calendarFromTicks(game.clock.getState().ticks).year })
      game.bus.dispatchCommand(issueCommand(sectAdvanceSeason, undefined))
      game.bus.dispatchCommand(issueCommand(sanctuaryAdvanceSeason, undefined))
      game.bus.dispatchCommand(issueCommand(resourcesSynchronize, undefined))
    },
  }
}

describe("LifeEvents 模块边界与生产兼容", () => {
  it("历史先落地，Outcome 可立即读取本次发生次数，事实键序保持兼容", () => {
    const game = setup([testPool("池", 0, [{
      id: "事件", conditions: [], weight: 1, outcomes: [
        { id: "已发生", conditions: [{ type: "event.occurred", eventId: "事件" }], effects: [] },
        { id: "兜底", conditions: [], effects: [] },
      ],
    }])])
    game.tick()
    expect(game.events.map((event) => JSON.stringify(event))).toEqual([
      '{"type":"life_event.triggered","eventId":"事件"}',
      '{"type":"life_event.outcome_resolved","eventId":"事件","outcomeId":"已发生"}',
    ])
    expect(game.module.getState().occurrences["事件"]).toEqual({ count: 1, lastTriggeredSeason: 40 })
  })

  it("效果即时落地，后续 draw 和后续池读取最新外部状态", () => {
    const game = setup([
      testPool("前池", 0, [testEvent("置标记", { effects: [{ type: "flag.set", key: "已见" }] }), testEvent("后续", {
        conditions: [{ type: "flag.exists", key: "已见" }], effects: [{ type: "cultivation.add", amount: 10 }],
      })], { draws: 2 }),
      { ...testPool("后池", 1, [testEvent("结尾")]), conditions: [{ type: "cultivation.at_least", value: 10 }] },
    ])
    game.tick()
    expect(game.events.filter((event) => event.type === "life_event.triggered").map((event) => event.eventId)).toEqual(["置标记", "后续", "结尾"])
  })

  it("同 seed 的完整人生逐 Tick 事件、局面和 RNG 与纯调度端口一致", () => {
    const pools = LIFE_EVENT_POOLS.filter(p => p.id !== "遭遇").map(p => ({ ...p, events: p.events.filter(e => e.id !== "演武入门" && e.id !== "寿尽渡劫") }))
    const initial = createTestGameState()
    const game = setup(pools, initial)
    let legacy = initial
    const random = new SeededRandom(314159)
    let dead = false
    for (let season = 1; season <= 110 * 4; season++) {
      game.advance()
      const advanceOnly = new RuntimeGame(legacy, [])
      legacy = advanceOnly.dispatch({ type: "time.advance", amount: TICKS_PER_SEASON }).state
      advanceOnly.runtime.dispose()
      const expected = resolveTick(legacy, pools, random, { resources: RESOURCE_CONFIG, modifiers: {} })
      game.events.length = 0
      expect(game.tick().terminated).toBe(expected.terminated)
      expect(JSON.stringify(game.events)).toBe(JSON.stringify(expected.events))
      expect(game.state()).toEqual({ ...expected.state, rng: { state: random.getState() } })
      expect(game.rng.getState().state).toBe(random.getState())
      legacy = expected.state
      if (expected.terminated) { dead = true; break }
    }
    expect(dead).toBe(true)
  })

  it("死亡后截断剩余效果、draw 和池，再次命令保持原状态及 RNG", () => {
    const game = setup([testPool("终局", 0, [testEvent("死亡", { effects: [
      { type: "character.die", cause: "寿尽" }, { type: "flag.set", key: "不应设置" },
    ] })], { draws: 3, replacement: true }), testPool("后池", 1, [testEvent("不应发生")])])
    expect(game.tick()).toEqual({ terminated: true })
    expect(game.state().flags["不应设置"]).toBeUndefined()
    expect(game.events.map((event) => event.type)).toEqual(["life_event.triggered", "character.died"])
    const history = game.module.getState()
    const rng = game.rng.getState()
    expect(game.tick()).toEqual({ terminated: true })
    expect(game.module.getState()).toBe(history)
    expect(game.rng.getState()).toEqual(rng)
  })

  it("restore 与 Query 隔离别名，冷却和次数从恢复历史判定", () => {
    const game = setup([testPool("池", 0, [testEvent("冷却", { cooldown: 3 }), testEvent("限次", { maxOccurrences: 1 })])])
    const source = { occurrences: { 冷却: { count: 1, lastTriggeredSeason: 39 }, 限次: { count: 1, lastTriggeredSeason: 1 } } }
    game.module.restore(source)
    source.occurrences.冷却.count = 0
    source.occurrences.冷却.lastTriggeredSeason = 0
    const snapshot = game.bus.executeQuery(runQuery(lifeEventsStateQuery, undefined))
    expect(Object.isFrozen(snapshot.occurrences["冷却"])).toBe(true)
    game.tick()
    expect(game.events).toEqual([])
    expect(game.module.getState()).toBe(snapshot)
    game.advance(); game.advance(); game.tick()
    expect(game.module.getState().occurrences["冷却"]?.count).toBe(2)
  })

  it("非法恢复不替换已有历史", () => {
    const game = setup([])
    const before = game.module.getState()
    expect(() => game.module.restore({ occurrences: { 错误: { count: -1, lastTriggeredSeason: 0 } } })).toThrow(RangeError)
    expect(game.module.getState()).toBe(before)
  })

  it("复制构造期内容，调用方后续修改不会影响调度", () => {
    const pools = [testPool("池", 0, [testEvent("原事件")])]
    const game = setup(pools)
    pools.length = 0
    game.tick()
    expect(game.module.getState().occurrences["原事件"]?.count).toBe(1)
  })

  it("非法 Outcome 配置在注册前被拒绝", () => {
    expect(() => setup([testPool("池", 0, [{ id: "错误", conditions: [], weight: 1, outcomes: [] }])])).toThrow(RangeError)
  })

  it("订阅时钟事件结算当前 Tick，嵌套事实交付时历史已可查询", () => {
    const game = setup([testPool("池", 0, [testEvent("事件")])])
    game.bus.subscribe(lifeEventTriggered, () => {
      expect(game.bus.executeQuery(runQuery(lifeEventsStateQuery, undefined)).occurrences["事件"]?.count).toBe(1)
    })
    game.clock.restore({ ticks: 11 * TICKS_PER_YEAR })
    game.bus.publishEvent(emitEvent(seasonAdvanced, { from: 43, to: 44 }))
    expect(game.module.getState().occurrences["事件"]?.lastTriggeredSeason).toBe(44)
  })

  it("事件监听器重入命令被拒绝，异常退出后可以继续结算", () => {
    const game = setup([testPool("池", 0, [testEvent("事件")])])
    const unsubscribe = game.bus.subscribe(lifeEventTriggered, () => game.tick())
    expect(() => game.tick()).toThrow("不允许重入")
    unsubscribe()
    expect(game.tick()).toEqual({ terminated: false })
  })
})
