import { describe, expect, it } from "vitest"
import { CoreBus, defineQuery, issueCommand, runQuery } from "../../core/index.ts"
import { RngModule, createRngState } from "../rng/index.ts"
import { SeededRandom } from "../rng/index.ts"
import { createTestGameState } from "../../testing/gameStateFixtures.ts"
import { CULTIVATION_CONFIG } from "../../data/module/cultivation/index.ts"
import { TECHNIQUE_TABLE } from "../../data/module/techniques/index.ts"
import {
  CultivationModule, cultivationAdd, cultivationAdvancePhase, cultivationBreakthrough,
  cultivationInitialize, cultivationSettleTribulation,
  cultivationStateQuery, cultivationModifiersQuery, cultivationGained,
  cultivationBreakthroughAttempted, deriveGlobalModifiers,
} from "./index.ts"
import { defineCommand } from "../../core/index.ts"
import type { BattleReport } from "../battle/index.ts"
import type { CultivationExternalContext, CultivationModuleOptions } from "./index.ts"

const contextQuery = defineQuery<"测试.修炼上下文", void, CultivationExternalContext>("测试.修炼上下文")
function setup(options: Partial<CultivationModuleOptions> = {}, seed = 314159) {
  const source = createTestGameState()
  let context: CultivationExternalContext = { ...source, characterId: source.player.id, blocker: null }
  const bus = new CoreBus()
  const rng = new RngModule(createRngState(seed))
  rng.register(bus)
  bus.registerQuery(contextQuery, () => context)
  const module = new CultivationModule({ ...options, context: runQuery(contextQuery, undefined) })
  module.register(bus)
  bus.dispatchCommand(issueCommand(cultivationInitialize, undefined))
  return {
    bus, module, rng, source,
    setContext(value: CultivationExternalContext) { context = value },
    read: () => bus.executeQuery(runQuery(cultivationStateQuery, undefined)),
    add: (baseAmount: number) => bus.dispatchCommand(issueCommand(cultivationAdd, { baseAmount })),
    advance: () => bus.dispatchCommand(issueCommand(cultivationBreakthrough, undefined)),
  }
}

describe("Cultivation Owner", () => {
  it("按配置入口初始化，重复初始化不改状态、不消耗随机", () => {
    const s = setup()
    const state = s.read()
    expect(state).toEqual({ stage: "凡人", phase: null, exp: 0 })
    expect(() => s.bus.dispatchCommand(issueCommand(cultivationInitialize, undefined))).toThrow("重复")
    expect(s.read()).toBe(state)
    expect(s.rng.getState()).toEqual(createRngState(314159))
  })

  it("不足拒绝保留原引用，事件字段键序与旧协议一致", () => {
    const s = setup()
    const before = s.read()
    expect(JSON.stringify(s.advance())).toBe('[{"type":"command.rejected","command":{"type":"cultivation.breakthrough"},"code":"CULTIVATION_EXP_INSUFFICIENT","reason":"突破需要累计修为 100，当前 0"}]')
    expect(s.read()).toBe(before)
    expect(s.rng.getState()).toEqual(createRngState(314159))
  })

  it("大境界恰好消耗一次随机、累计修为保留；小阶段手动突破被拒，事件推进零随机且只推进一阶", () => {
    const s = setup()
    s.add(1000)
    const expectedRng = new SeededRandom(314159)
    const success = expectedRng.chance(0.9)
    const events = s.advance()
    expect(events.map(e => e.type)).toEqual(["cultivation.breakthrough_attempted", success ? "cultivation.stage_advanced" : "cultivation.breakthrough_failed"])
    expect(s.rng.getState().state).toBe(expectedRng.getState())
    s.module.restore({ stage: "炼气", phase: "初期", exp: 1000 })
    const rejected = s.advance()
    expect(rejected[0]).toMatchObject({ type: "command.rejected", code: "CULTIVATION_PHASE_EVENT_ONLY" })
    expect(s.read()).toEqual({ stage: "炼气", phase: "初期", exp: 1000 })
    expect(s.rng.getState().state).toBe(expectedRng.getState())
    expect(s.bus.dispatchCommand(issueCommand(cultivationAdvancePhase, undefined)).map(e => e.type)).toEqual([
      "cultivation.breakthrough_attempted",
      "cultivation.phase_advanced",
    ])
    expect(s.read()).toEqual({ stage: "炼气", phase: "中期", exp: 1000 })
    expect(s.rng.getState().state).toBe(expectedRng.getState())
  })

  it("大境界雷劫战斗模式：胜利关闭战报后晋升，战败直接结算失败", () => {
    let outcome: BattleReport["outcome"] = "victory"
    let alive = true
    const mockBattle = defineCommand<"测试.雷劫战斗", string, BattleReport>("测试.雷劫战斗")
    const isAlive = defineQuery<"测试.存活", void, boolean>("测试.存活")
    const s = setup({
      startTribulationBattle: (enemyId) => issueCommand(mockBattle, enemyId),
      isAlive: runQuery(isAlive, undefined),
    })
    s.bus.registerCommand(mockBattle, () => ({
      participants: { player: "玩家", enemy: "炼气雷劫化形" },
      outcome,
      actions: 1,
      elapsed: 100,
      player: { hp: outcome === "defeat" ? 0 : 80, qi: 30, shield: 0 },
      enemy: { hp: outcome === "victory" ? 0 : 40, qi: 0, shield: 0 },
      facts: [],
    }))
    s.bus.registerQuery(isAlive, () => alive)
    s.add(1000)

    const attempted = s.advance()
    expect(attempted.map(e => e.type)).toEqual(["cultivation.breakthrough_attempted"])
    expect(s.read().pendingTribulation?.enemyId).toBe("炼气雷劫化形")
    expect(s.read().stage).toBe("凡人")
    const settled = s.bus.dispatchCommand(issueCommand(cultivationSettleTribulation, undefined))
    expect(settled.map(e => e.type)).toEqual(["cultivation.stage_advanced"])
    expect(s.read()).toEqual({ stage: "炼气", phase: "初期", exp: 1000 })

    // 战败分支直接结算失败，不保留 pendingTribulation
    s.module.restore({ stage: "炼气", phase: "大圆满", exp: 5000 })
    outcome = "defeat"
    alive = false
    const failed = s.advance()
    expect(failed.map(e => e.type)).toEqual(["cultivation.breakthrough_attempted", "cultivation.breakthrough_failed"])
    expect(s.read().pendingTribulation).toBeUndefined()
    expect(s.read().stage).toBe("炼气")
  })

  it("失败仍消耗随机，顶点拒绝不改引用", () => {
    const s = setup({ strategy: { decide: ({ rng }) => { rng.next(); return false } } })
    s.add(100)
    const before = s.read()
    expect(s.advance()[1]?.type).toBe("cultivation.breakthrough_failed")
    expect(s.read()).toBe(before)
    expect(s.rng.getState()).not.toEqual(createRngState(314159))
    s.module.restore({ stage: "元婴", phase: "大圆满", exp: 1000 })
    const apex = s.read()
    const rng = s.rng.getState().state
    expect(s.advance()[0]).toMatchObject({ code: "CULTIVATION_APEX_REACHED" })
    expect(s.read()).toBe(apex)
    expect(s.rng.getState().state).toBe(rng)
  })

  it("restore 复制冻结并校验，非法恢复不覆盖旧状态", () => {
    const s = setup()
    const input = { stage: "凡人", phase: null, exp: 12 }
    s.module.restore(input)
    input.exp = 999
    expect(s.read().exp).toBe(12)
    expect(Object.isFrozen(s.read())).toBe(true)
    for (const exp of [-1, NaN, Infinity, 0.5]) expect(() => s.module.restore({ ...input, exp })).toThrow()
    expect(() => s.module.restore({ ...input, stage: "不存在" })).toThrow()
    expect(s.read().exp).toBe(12)
  })

  it("构造配置复制隔离；无效节点链在注册前失败", () => {
    const config = structuredClone(CULTIVATION_CONFIG)
    const s = setup({ config })
    config.nodes[0]!.stage = "篡改"
    s.add(1000)
    expect(s.advance()[0]?.type).toBe("cultivation.breakthrough_attempted")
    expect(() => setup({ config: { ...config, entryNodeId: "不存在" } })).toThrow("配置非法")
  })

  it("每次增益查询最新主修，结算恰好一次，事件订阅可读取已落地修为", () => {
    const s = setup()
    const seen: number[] = []
    s.bus.subscribe(cultivationGained, () => seen.push(s.read().exp))
    expect(JSON.stringify(s.add(10))).toBe('[{"type":"cultivation.gained","characterId":"player","baseAmount":10,"multiplierBps":10000,"amount":10}]')
    const technique = TECHNIQUE_TABLE.techniques[0]!
    const source = { ...s.source, player: { ...s.source.player, acquired: { ...s.source.player.acquired, techniques: { knownTechniqueIds: [technique.id], activeTechniqueId: technique.id } } } }
    s.setContext({ ...source, characterId: source.player.id, blocker: null })
    const modifiers = deriveGlobalModifiers(source)
    expect(s.bus.executeQuery(runQuery(cultivationModifiersQuery, undefined))).toEqual(modifiers)
    const amount = Math.max(1, Math.round(10 * modifiers.cultivationGain.multiplierBps / 10000))
    s.add(10)
    expect(seen).toEqual([10, 10 + amount])
    expect(s.source.player.cultivation.exp).toBe(0)
    expect(s.rng.getState()).toEqual(createRngState(314159))
  })

  it("终局优先封锁：突破拒绝，效果忽略，均不消耗随机", () => {
    const s = setup()
    const before = s.read()
    s.setContext({ ...s.source, characterId: "player", blocker: { code: "GAME_ALREADY_ENDED", reason: "角色已死亡" } })
    expect(s.advance()[0]).toMatchObject({ code: "GAME_ALREADY_ENDED" })
    expect(s.add(NaN)).toEqual([])
    expect(s.read()).toBe(before)
    expect(s.rng.getState()).toEqual(createRngState(314159))
  })

  it("非法收益与累计溢出在落地前失败", () => {
    const s = setup()
    const before = s.read()
    for (const amount of [0, -1, NaN, Infinity, 0.5]) expect(() => s.add(amount)).toThrow()
    expect(s.read()).toBe(before)
    s.module.restore({ stage: "凡人", phase: null, exp: Number.MAX_SAFE_INTEGER })
    expect(() => s.add(1)).toThrow("累计修为")
    expect(s.read().exp).toBe(Number.MAX_SAFE_INTEGER)
  })

  it("事件订阅不能重入突破、增益或恢复存档", () => {
    const s = setup()
    s.add(1000)
    s.bus.subscribe(cultivationBreakthroughAttempted, () => {
      expect(() => s.advance()).toThrow("重入")
      expect(() => s.add(10)).toThrow("重入")
      expect(() => s.module.restore(s.read())).toThrow("恢复")
    })
    s.advance()
    expect(s.read().exp).toBe(1000)
  })

  it("注入倍率查询不能泄漏可写配置，策略不能修改节点配置", () => {
    const s = setup({
      modifiers: { cultivationGain: { techniqueId: null, techniqueElement: null, techniqueGrade: null, techniqueSpeedBonusBps: 0, multiplierBps: 20000, speedCapBps: 20000 } },
      strategy: { decide: ({ node }) => {
        expect(() => { node.requiredExp = 0 }).toThrow()
        return true
      } },
    })
    const result = s.bus.executeQuery(runQuery(cultivationModifiersQuery, undefined))
    expect(Object.isFrozen(result.cultivationGain)).toBe(true)
    s.add(100)
    s.advance()
    expect(s.read()).toEqual({ stage: "炼气", phase: "初期", exp: 200 })
  })
})
