import { describe, it, expect } from "vitest"
import { createGameRuntime } from "./createGameRuntime.ts"
import type { GameRuntime, PublicGameEvent } from "./createGameRuntime.ts"
import { battleContinue, playerBattleStatsQuery, resourceBattleContext, resolveEncounter } from "./BattleRuntime.ts"
import { issueCommand, runQuery, advanceTicksCommand } from "../core/index.ts"
import { battleReveal } from "../modules/battle/index.ts"
import { techniquesActivate, techniquesUseActive, techniquesLearn } from "../modules/techniques/index.ts"
import { inventoryAddItem, inventoryEquip } from "../modules/inventory/index.ts"
import { resourcesApplyChange } from "../modules/resources/index.ts"
import { queryMartialArts, techniquesLearnArt, techniquesEquipArts } from "../modules/techniques/index.ts"
import { toGameState, toRuntimeRestore } from "./gameStateProjection.ts"
import { BASE_BATTLE_STATS, BATTLE_CONFIG } from "../data/module/battle/index.ts"
import type { LifeEventPoolDefinition } from "../modules/life-events/index.ts"
const pools: readonly LifeEventPoolDefinition[] = [
 { id: "战", order: 1, conditions: [], selection: { draws: 1 }, events: [{ id: "双战", weight: 1, conditions: [], effects: [
  { type: "battle.encounter", enemyId: "敌", victory: [{ type: "resource.change", resource: "灵石", amount: 3 }] },
  { type: "battle.encounter", enemyId: "敌", victory: [{ type: "resource.change", resource: "灵石", amount: 3 }] },
 ] }] },
 { id: "恢复", order: 2, conditions: [], selection: { draws: 1 }, events: [{ id: "恢复", weight: 1, conditions: [], effects: [{ type: "resource.restore_percent", resource: "气血", ratio: .1 }] }] },
]
const battle = { enemies: { 敌: { id: "enemy", name: "敌", stats: { ...BASE_BATTLE_STATS, speed: 1 }, hp: 1, qi: 0, moves: [] } } }
function finish(game: GameRuntime, events: PublicGameEvent[]) {
 let count = 0
 while (game.getSnapshot().battle?.report) {
  if (++count > 30) throw new Error("重复续接")
  game.dispatch(issueCommand(battleReveal, { all: true }))
  events.push(...game.dispatch(issueCommand(battleContinue, undefined)).events)
 }
 return { state: game.getSnapshot(), events }
}
describe("主目录Runtime战斗接线", () => {
 it("开局前检查实际敌人表，包括胜利奖励中的嵌套遭遇", () => {
  const nested: LifeEventPoolDefinition[] = [{ id: "历练", order: 1, conditions: [], selection: { draws: 1 },
    events: [{ id: "拦路", weight: 1, conditions: [], effects: [{ type: "battle.encounter", enemyId: "敌",
      victory: [{ type: "battle.encounter", enemyId: "缺失", victory: [] }] }] }] }]
  expect(() => createGameRuntime({ seed: 1, pools: nested, battle })).toThrow(/历练.*拦路.*缺失/)
 })
 it("武技表深冻结，本局装备与战斗使用隔离的同一套定义", () => {
  expect(Reflect.set(queryMartialArts()[0]!.segments[0]!, "multiplier", 999)).toBe(false)
  const arts = [{ ...queryMartialArts()[0]!, id: "自定义" }]
  const game = createGameRuntime({ seed: 1, pools: [], battle: { ...battle, arts } })
  arts[0]!.id = "局外改名"
  game.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId: "青木引气诀" }))
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 1 }))
  game.dispatch(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))
  game.dispatch(issueCommand(techniquesLearnArt, { id: "自定义" }))
  game.dispatch(issueCommand(techniquesEquipArts, { ids: ["自定义"] }))
  expect(game.dispatch(issueCommand(resolveEncounter, { enemyId: "敌" })).snapshot.battle?.report).toBeTruthy()
 })
 it("战外护盾合法存档可往返，损坏的盾量和冷却记录拒绝恢复", () => {
  const game = createGameRuntime({ seed: 1 })
  game.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId: "青木引气诀" }))
  const state = toRuntimeRestore(toGameState(game.getSnapshot()))
  expect(createGameRuntime({ restore: state }).getSnapshot()).toEqual(game.getSnapshot())
  const brokenStates: readonly { base: number; sources: Record<string, { waiting: boolean; readyAt: number; cooldown: number }> }[] = [
    { base: -10, sources: {} },
    { base: 0, sources: { 盾: { waiting: true, readyAt: 2, cooldown: 3 } } },
    { base: 0, sources: { 盾: { waiting: false, readyAt: -1, cooldown: 0 } } },
  ]
  for (const worldProtection of brokenStates) expect(() => createGameRuntime({ restore: { ...state, worldProtection } })).toThrow(/护盾/)
 })
 it("12Tick六场战斗，每次暂停读档与连续运行的奖励、状态、RNG一致", () => {
  const direct = createGameRuntime({ seed: 123, pools, battle })
  const expected = finish(direct, [...direct.advanceTicks(12).events])
  let game = createGameRuntime({ seed: 123, pools, battle }); const events = [...game.advanceTicks(12).events]; let pauses = 0
  while (game.getSnapshot().battle?.report) {
   pauses++; game.dispatch(issueCommand(battleReveal, {}))
   const saved = JSON.parse(JSON.stringify(game.getSnapshot())) as ReturnType<GameRuntime["getSnapshot"]>
   game.dispose(); game = createGameRuntime({ pools, battle, restore: { ...saved, ticks: saved.time.ticks, character: saved.player.character!, world: saved.world! } })
   game.dispatch(issueCommand(battleReveal, { all: true })); events.push(...game.dispatch(issueCommand(battleContinue, undefined)).events)
  }
  expect(pauses).toBe(6); expect(game.getSnapshot().time.ticks).toBe(12)
  expect(game.getSnapshot().resources.灵石).toBe(18)
  expect({ state: game.getSnapshot(), events }).toEqual(expected)
 })
 it.each(["快捷入口", "通用命令"])("%s 在通知前保存剩余步数，监听异常后仍完整续接", entry => {
  const game = createGameRuntime({ seed: 123, pools, battle })
  const reference = createGameRuntime({ seed: 123, pools, battle })
  const expected = finish(reference, [...reference.advanceTicks(12).events])
  const snapshots: number[] = []
  const events: PublicGameEvent[] = []
  game.subscribe(event => events.push(event))
  const off = game.subscribeSnapshot(snapshot => {
    snapshots.push(snapshot.eventHistory.pending!.remainingTicks)
    throw new Error("测试监听失败")
  })
  expect(() => entry === "快捷入口" ? game.advanceTicks(12)
    : game.dispatch(issueCommand(advanceTicksCommand, { amount: 12 }))).toThrow(AggregateError)
  off()
  expect(snapshots).toEqual([8])
  expect(finish(game, []).state).toEqual(expected.state)
  expect(events).toEqual(expected.events)
 })
 it("独立遭遇关闭只结束战报，世界时间和月度结算保持一致", () => {
  const game = createGameRuntime({ seed: 123, pools, battle })
  game.dispatch(issueCommand(resolveEncounter, { enemyId: "敌" }))
  const before = game.getSnapshot()
  const after = finish(game, []).state
  expect(after.eventHistory).toEqual(before.eventHistory)
  expect(after.rng).toEqual(before.rng)
  expect(after.time).toEqual(before.time)
  expect(after.resources).toEqual(before.resources)
 })
 it("公开时间命令也完整保留暂停后的剩余月份", () => {
  const direct = createGameRuntime({ seed: 123, pools, battle })
  const expected = finish(direct, [...direct.advanceTicks(12).events])
  const game = createGameRuntime({ seed: 123, pools, battle })
  const actual = finish(game, [...game.dispatch(issueCommand(advanceTicksCommand, { amount: 12 })).events])
  expect(actual).toEqual(expected)
  expect(actual.state.time.ticks).toBe(12)
  expect(actual.state.resources.灵石).toBe(18)
 })
 it("播放不推进、不重抽；战斗先于恢复并封锁月份", () => {
  const game = createGameRuntime({ seed: 123, pools, battle }); game.advanceTicks(12)
  const before = game.getSnapshot(); expect(before.eventHistory.occurrences.恢复).toBeUndefined()
  expect(game.advanceTicks(1).executedTicks).toBe(0)
  game.dispatch(issueCommand(battleReveal, { all: true }))
  expect(game.getSnapshot().rng).toEqual(before.rng); expect(game.getSnapshot().time).toEqual(before.time)
 })
 it("战败仍可播放关闭，后续恢复与剩余Tick全部停止", () => {
  const lethal = { enemies: { 敌: { ...battle.enemies.敌, hp: 100, stats: { ...BASE_BATTLE_STATS, speed: 1000, physicalAttack: 10000 } } } }
  const game = createGameRuntime({ seed: 1, pools, battle: lethal }); const result = finish(game, [...game.advanceTicks(12).events])
  expect(result.state.player.character?.life.death?.cause).toBe("战败")
  expect(result.state.time.ticks).toBe(4); expect(result.state.resources.灵石).toBe(0)
  expect(result.state.eventHistory.occurrences.恢复).toBeUndefined()
 })
 it("平局无奖励，仍保留消耗并继续恢复", () => {
  const game = createGameRuntime({ seed: 1, pools, battle: { ...battle, config: { ...BATTLE_CONFIG, actionLimit: 1 }, enemies: { 敌: { ...battle.enemies.敌, hp: 100 } } } })
  const result = finish(game, [...game.advanceTicks(4).events])
  expect(result.state.resources.灵石).toBe(0); expect(result.state.eventHistory.occurrences.恢复?.count).toBe(1)
 })
 it("保留切主修命令，主动另用命令；战外气血归零同步死亡", () => {
  const game = createGameRuntime({ seed: 1, pools: [] })
  game.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId: "青木引气诀" }))
  game.dispatch(issueCommand(techniquesActivate, { techniqueId: "青木引气诀" }))
  expect(game.getSnapshot().techniques.worldBuff).toBeUndefined()
  game.dispatch(issueCommand(techniquesUseActive, undefined))
  expect(game.getSnapshot().techniques.worldBuff?.expiresAt).toBe(8)
  game.dispatch(issueCommand(resourcesApplyChange, { characterId: "player", resource: "气血", requestedDelta: -100 }))
  expect(game.getSnapshot().player.character?.life.death?.cause).toBe("气血耗尽")
  expect(game.advanceTicks(1).executedTicks).toBe(0)
 })
 it("心法无境界限制：凡人可直接习修天阶心法并激活主动增益", () => {
  const game = createGameRuntime({ seed: 1, pools: [] })
  expect(game.getSnapshot().cultivation.stage).toBe("凡人")
  game.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId: "紫霄神雷诀" }))
  expect(game.getSnapshot().techniques.activeTechniqueId).toBe("紫霄神雷诀")
  game.dispatch(issueCommand(techniquesUseActive, undefined))
  expect(game.getSnapshot().techniques.worldBuff?.techniqueId).toBe("紫霄神雷诀")
  expect(game.getSnapshot().resourceCaps?.真气.max ?? 0).toBeGreaterThan(250)
 })
 it("兵器与武技全链路联动：换兵器自动卸下不兼容武技，且战报绝不释放异兵器招式", () => {
  const game = createGameRuntime({ seed: 1, pools: [], battle })
  game.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId: "太白斩天剑典" }))
  game.dispatch(issueCommand(techniquesLearnArt, { id: "断金劈" }))
  game.dispatch(issueCommand(techniquesLearnArt, { id: "青锋三叠" }))
  expect(() => game.dispatch(issueCommand(techniquesEquipArts, { ids: ["断金劈"] }))).toThrow(/需要装备【刀】/)
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "百炼环首刀", amount: 1 }))
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 1 }))
  game.dispatch(issueCommand(inventoryEquip, { itemId: "百炼环首刀" }))
  game.dispatch(issueCommand(techniquesEquipArts, { ids: ["断金劈"] }))
  expect(game.getSnapshot().techniques.equippedArtIds).toEqual(["断金劈"])
  // 换装剑：自动卸下刀法，改为装备剑法
  game.dispatch(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))
  expect(game.getSnapshot().techniques.equippedArtIds).toEqual([])
  expect(() => game.dispatch(issueCommand(techniquesEquipArts, { ids: ["断金劈"] }))).toThrow(/仅限【刀】/)
  game.dispatch(issueCommand(techniquesEquipArts, { ids: ["青锋三叠"] }))
  const report = game.dispatch(issueCommand(resolveEncounter, { enemyId: "敌" })).snapshot.battle?.report
  expect(report).toBeTruthy()
  const usedMoves = report!.facts.flatMap(f => (f.type === "move" && f.actor === "player" ? [f.move] : []))
  expect(usedMoves).not.toContain("断金劈")
 })
 it("装备底材穿戴无境界限制：凡人可直接穿戴元婴阶防具与饰品并立即生效固有词条与固有护盾", () => {
  const game = createGameRuntime({ seed: 1, pools: [], battle })
  expect(game.getSnapshot().cultivation.stage).toBe("凡人")
  const baseStats = game.query(runQuery(playerBattleStatsQuery, undefined))

  game.dispatch(issueCommand(inventoryAddItem, { itemId: "太古星辰重铠", amount: 1 }))
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "太虚无相道衣", amount: 1 }))
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "赤血珊瑚坠", amount: 1 }))

  // 凡人直接穿戴太古星辰重铠 + 赤血珊瑚坠：验证百分比固有属性（maxHp +10%+6%=+16%, physicalDefense +12%）
  game.dispatch(issueCommand(inventoryEquip, { itemId: "太古星辰重铠" }))
  game.dispatch(issueCommand(inventoryEquip, { itemId: "赤血珊瑚坠" }))
  const heavyStats = game.query(runQuery(playerBattleStatsQuery, undefined))
  expect(heavyStats.maxHp).toBeCloseTo((baseStats.maxHp + 2900 + 160) * 1.16, 6)
  expect(heavyStats.physicalDefense).toBeCloseTo((baseStats.physicalDefense + 420 + 16) * 1.12, 6)
  expect(game.getSnapshot().resourceCaps?.气血.max).toBe(heavyStats.maxHp)

  // 切换为太虚无相道衣：验证固有修炼速度、回气比例与固有护盾「无相虚盾」生效
  game.dispatch(issueCommand(inventoryEquip, { itemId: "太虚无相道衣" }))
  const robeStats = game.query(runQuery(playerBattleStatsQuery, undefined))
  const ctx = game.query(runQuery(resourceBattleContext, undefined))
  expect(robeStats.cultivationSpeed).toBeCloseTo(baseStats.cultivationSpeed + 0.18, 6)
  expect(robeStats.qiRecoveryPercent).toBeCloseTo(baseStats.qiRecoveryPercent + 0.03, 6)
  expect(robeStats.magicalPenetration).toBeCloseTo(baseStats.magicalPenetration + 45, 6)
  expect(ctx.shields.map(s => s.id)).toContain("无相虚盾")
 })
 it("端到端五行联动：木心法持剑放「万剑归宗」打木属性物理伤害；持木系异质武器放「树界降临」打木属性法术伤害", () => {
  const toughEnemy = {
    enemies: {
      木弱靶: { id: "enemy", name: "木弱靶", stats: { ...BASE_BATTLE_STATS, maxHp: 5000, physicalDefense: 0, magicalDefense: 0, speed: 1, woodResist: -44 }, hp: 5000, qi: 0, moves: [] },
    },
  }
  const game = createGameRuntime({ seed: 1, pools: [], battle: toughEnemy })
  game.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId: "万古长青道典" }))
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 1 }))
  game.dispatch(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))
  game.dispatch(issueCommand(techniquesLearnArt, { id: "万剑归宗" }))
  game.dispatch(issueCommand(techniquesEquipArts, { ids: ["万剑归宗"] }))
  const swordReport = game.dispatch(issueCommand(resolveEncounter, { enemyId: "木弱靶" })).snapshot.battle?.report
  expect(swordReport).toBeTruthy()
  const swordDmgs = swordReport!.facts.filter(f => f.type === "damage" && f.actor === "player")
  expect(swordDmgs.length).toBeGreaterThanOrEqual(4)
  expect(swordDmgs.every(d => d.type === "damage" && d.damageType === "physical" && d.element === "木")).toBe(true)

  // 关闭第一场战报，换木系异质武器「仙根·建木太初枝」+ 装配有属性武技「树界降临」
  finish(game, [])
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "仙根·建木太初枝", amount: 1 }))
  game.dispatch(issueCommand(inventoryEquip, { itemId: "仙根·建木太初枝" }))
  expect(game.getSnapshot().techniques.equippedArtIds).toEqual([])
  game.dispatch(issueCommand(techniquesLearnArt, { id: "树界降临" }))
  game.dispatch(issueCommand(techniquesEquipArts, { ids: ["树界降临"] }))
  const heteroStats = game.query(runQuery(playerBattleStatsQuery, undefined))
  expect(heteroStats.woodBoost).toBeGreaterThan(120)
  const treeReport = game.dispatch(issueCommand(resolveEncounter, { enemyId: "木弱靶" })).snapshot.battle?.report
  const treeDmgs = treeReport!.facts.filter(f => f.type === "damage" && f.actor === "player")
  expect(treeDmgs.length).toBeGreaterThanOrEqual(3)
  expect(treeDmgs.every(d => d.type === "damage" && d.damageType === "magical" && d.element === "木")).toBe(true)
 })
})
