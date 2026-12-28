import { describe, expect, it } from "vitest"
import { CoreBus, issueCommand, runQuery } from "../../core/index.ts"
import { createGameRuntime } from "../../app/createGameRuntime.ts"
import { battleContinue } from "../../app/BattleRuntime.ts"
import { toGameState, toRuntimeRestore } from "../../app/gameStateProjection.ts"
import { battleReveal, simulateBattle } from "../battle/index.ts"
import { BASE_BATTLE_STATS } from "../../data/module/battle/index.ts"
import { BusRandomSource, RngModule, createRngState } from "../rng/index.ts"
import { EXPLORATION_CONFIG } from "../../data/module/exploration/index.ts"
import {
  EXPLORATION_PHASES,
  EXPLORATION_STAGES,
  explorationChallenge,
  explorationInitialize,
  ExplorationModule,
  explorationSettlePending,
  explorationStateQuery,
  validateExplorationConfig,
} from "./index.ts"
import type { ExplorationConfig } from "./index.ts"

const ORIGINAL_MONSTER_IDS = [
  "青风妖狼", "铁甲黑熊", "赤睛妖蟒", "玄煞虎王",
  "碧眼蟾妖", "紫电雕王", "寒渊冰蛟", "赤焰夔牛",
  "金甲尸王", "九幽冥凤", "吞天玄龟", "血煞魔蛟",
  "裂天古犼", "幽冥鬼尊", "天罡雷鹏", "九霄真魔影",
] as const

describe("ExplorationModule 主动历练与掉落", () => {
  it("生产配置涵盖 8 大秘境 × 64 只怪物（32 普通 / 16 精英 / 16 领主），机制、通货、定向掉落与掉率区间全面合规", () => {
    expect(validateExplorationConfig(EXPLORATION_CONFIG)).toEqual([])
    expect(EXPLORATION_CONFIG.zones).toHaveLength(8)
    expect(EXPLORATION_CONFIG.monsters).toHaveLength(64)

    for (const zone of EXPLORATION_CONFIG.zones) {
      const inZone = EXPLORATION_CONFIG.monsters.filter((m) => m.zoneId === zone.id)
      expect(inZone, `秘境 ${zone.id} 应含 8 只怪物`).toHaveLength(8)
      expect(inZone.filter((m) => (m.tier ?? "normal") === "normal")).toHaveLength(4)
      expect(inZone.filter((m) => m.tier === "elite")).toHaveLength(2)
      expect(inZone.filter((m) => m.tier === "mythic_boss")).toHaveLength(2)
    }

    for (const stage of EXPLORATION_STAGES) {
      expect(EXPLORATION_CONFIG.zones.filter((z) => z.stage === stage)).toHaveLength(2)
      for (const phase of EXPLORATION_PHASES) {
        const expectedLabel = `${stage}${phase === "初期" ? "前期" : phase}`
        const match = EXPLORATION_CONFIG.monsters.find((m) => m.stage === stage && m.phase === phase)
        expect(match?.realmLabel).toBe(expectedLabel)
      }
    }

    // 兼容硬约束：保留原有 16 只怪物且零 currencyDrops
    for (const oldId of ORIGINAL_MONSTER_IDS) {
      const found = EXPLORATION_CONFIG.monsters.find((m) => m.id === oldId)
      expect(found, `原有怪物 ${oldId} 必须保留`).toBeDefined()
      expect(found?.currencyDrops, `原有怪物 ${oldId} 不得添加 currencyDrops`).toBeUndefined()
    }

    const normals = EXPLORATION_CONFIG.monsters.filter((m) => (m.tier ?? "normal") === "normal")
    const elites = EXPLORATION_CONFIG.monsters.filter((m) => m.tier === "elite")
    const bosses = EXPLORATION_CONFIG.monsters.filter((m) => m.tier === "mythic_boss")
    expect(normals).toHaveLength(32)
    expect(elites).toHaveLength(16)
    expect(bosses).toHaveLength(16)

    for (const monster of EXPLORATION_CONFIG.monsters) {
      expect(monster.originTag?.trim().length, `${monster.id} 缺少 originTag`).toBeGreaterThan(0)
      expect(monster.mechanicTag?.trim().length, `${monster.id} 缺少 mechanicTag`).toBeGreaterThan(0)
      expect(monster.techniqueDrops.chance).toBeGreaterThan(0)
      expect(monster.techniqueDrops.chance).toBeLessThanOrEqual(0.05)
    }

    for (const elite of elites) {
      expect(elite.equipmentDrops.chance).toBeGreaterThanOrEqual(0.38)
      expect(elite.equipmentDrops.chance).toBeLessThanOrEqual(0.45)
      expect(elite.techniqueDrops.chance).toBeGreaterThanOrEqual(0.028)
      expect(elite.techniqueDrops.chance).toBeLessThanOrEqual(0.035)
      expect((elite.fighter.passives?.length ?? 0), `精英 ${elite.id} 缺少被动机制`).toBeGreaterThanOrEqual(1)
      expect((elite.currencyDrops?.length ?? 0), `精英 ${elite.id} 缺少通货掉落`).toBeGreaterThanOrEqual(1)
      expect((elite.signatureDrops?.length ?? 0)).toBeGreaterThanOrEqual(2)
      expect((elite.signatureDrops?.length ?? 0)).toBeLessThanOrEqual(4)
      for (const sigId of elite.signatureDrops ?? []) {
        const ew = elite.equipmentDrops.pool.find((p) => p.itemId === sigId)?.weight ?? 0
        const tw = elite.techniqueDrops.pool.find((p) => p.id === sigId)?.weight ?? 0
        expect(Math.max(ew, tw), `精英 ${elite.id} 定向掉落 ${sigId} 权重应 >= 8`).toBeGreaterThanOrEqual(8)
      }
    }

    for (const boss of bosses) {
      expect(boss.equipmentDrops.chance).toBeGreaterThanOrEqual(0.58)
      expect(boss.equipmentDrops.chance).toBeLessThanOrEqual(0.72)
      expect(boss.techniqueDrops.chance).toBeGreaterThanOrEqual(0.042)
      expect(boss.techniqueDrops.chance).toBeLessThanOrEqual(0.05)
      expect((boss.fighter.passives?.length ?? 0), `领主 ${boss.id} 缺少被动机制`).toBeGreaterThanOrEqual(1)
      expect((boss.currencyDrops?.length ?? 0), `领主 ${boss.id} 缺少通货掉落`).toBeGreaterThanOrEqual(1)
      expect((boss.signatureDrops?.length ?? 0)).toBeGreaterThanOrEqual(2)
      expect((boss.signatureDrops?.length ?? 0)).toBeLessThanOrEqual(4)
      for (const sigId of boss.signatureDrops ?? []) {
        const ew = boss.equipmentDrops.pool.find((p) => p.itemId === sigId)?.weight ?? 0
        const tw = boss.techniqueDrops.pool.find((p) => p.id === sigId)?.weight ?? 0
        expect(Math.max(ew, tw), `领主 ${boss.id} 定向掉落 ${sigId} 权重应 >= 8`).toBeGreaterThanOrEqual(8)
      }
    }

    // 全部 64 只怪物均能合法通过战斗引擎校验与模拟
    const bus = new CoreBus()
    new RngModule(createRngState(2026)).register(bus)
    const rng = new BusRandomSource(bus)
    const probe = {
      id: "probe",
      name: "校验修士",
      element: "木" as const,
      stats: { ...BASE_BATTLE_STATS, maxHp: 32000, maxQi: 12000, physicalAttack: 4200, magicalAttack: 5200, physicalDefense: 2200, magicalDefense: 2200, physicalPenetration: 1400, magicalPenetration: 1600, speed: 210, hit: 280, evasion: 130, critical: 190, criticalDamage: 2.0, qiRecovery: 350, woodBoost: 180, woodResist: 90, waterResist: 90, fireResist: 85, earthResist: 85, metalResist: 85 },
      hp: 32000,
      qi: 10000,
      moves: [{ id: "探针木咒", name: "探针木咒", element: "木" as const, weight: 4, qiCost: 40, cooldown: 1, charge: 0, segments: [{ type: "magical" as const, multiplier: 2.2 }], selfEffects: [], enemyEffects: [] }],
    }
    for (const monster of EXPLORATION_CONFIG.monsters) {
      const report = simulateBattle(probe, monster.fighter, rng)
      expect(["victory", "defeat", "draw"]).toContain(report.outcome)
      if (monster.stage === "元婴" && monster.tier === "mythic_boss") {
        expect(monster.fighter.stats.maxHp).toBeGreaterThanOrEqual(24000)
        expect(monster.fighter.stats.maxHp).toBeLessThanOrEqual(48000)
        expect(monster.fighter.stats.physicalDefense).toBeGreaterThanOrEqual(1800)
        expect(monster.fighter.stats.physicalDefense).toBeLessThanOrEqual(2500)
        expect(monster.fighter.stats.magicalDefense).toBeGreaterThanOrEqual(1800)
        expect(monster.fighter.stats.magicalDefense).toBeLessThanOrEqual(2500)
        expect(report.actions, `元婴领主 ${monster.id} 节奏应清爽`).toBeLessThanOrEqual(80)
      }
    }
  })

  it("缺少境界覆盖、功法掉率过高、非法层级/通货或越界定向掉落均被校验拒绝", () => {
    const missingOne: ExplorationConfig = {
      ...EXPLORATION_CONFIG,
      monsters: EXPLORATION_CONFIG.monsters.filter((m) => !(m.stage === "炼气" && m.phase === "初期")),
    }
    expect(validateExplorationConfig(missingOne).some((e) => e.includes("缺少境界覆盖"))).toBe(true)

    const tooHighTechRate: ExplorationConfig = {
      ...EXPLORATION_CONFIG,
      monsters: EXPLORATION_CONFIG.monsters.map((m, idx) =>
        idx === 0 ? { ...m, techniqueDrops: { ...m.techniqueDrops, chance: 0.2 } } : m,
      ),
    }
    expect(validateExplorationConfig(tooHighTechRate).some((e) => e.includes("极低概率"))).toBe(true)

    const badTier: ExplorationConfig = {
      ...EXPLORATION_CONFIG,
      monsters: EXPLORATION_CONFIG.monsters.map((m, idx) =>
        idx === 0 ? { ...m, tier: "god" as never } : m,
      ),
    }
    expect(validateExplorationConfig(badTier).some((e) => e.includes("层级非法"))).toBe(true)

    const badSignature: ExplorationConfig = {
      ...EXPLORATION_CONFIG,
      monsters: EXPLORATION_CONFIG.monsters.map((m, idx) =>
        idx === 0 ? { ...m, signatureDrops: ["不存在的神兵"] } : m,
      ),
    }
    expect(validateExplorationConfig(badSignature).some((e) => e.includes("定向追梦掉落未出现在自身掉落池"))).toBe(true)

    const badCurrency: ExplorationConfig = {
      ...EXPLORATION_CONFIG,
      monsters: EXPLORATION_CONFIG.monsters.map((m, idx) =>
        idx === 0 ? { ...m, currencyDrops: [{ currencyId: "假灵玉", chance: 1, min: 1, max: 1 }] } : m,
      ),
    }
    expect(validateExplorationConfig(badCurrency).some((e) => e.includes("通货掉落引用非法"))).toBe(true)
  })

  it("端到端挑战青风妖狼：战报期间封锁奖励，继续后结算少量修为与材料/装备掉落", () => {
    const runtime = createGameRuntime({ seed: 42, pools: [] })
    const initial = runtime.getSnapshot()
    const strongRestore = toRuntimeRestore(toGameState({
      ...initial,
      cultivation: { stage: "炼气", phase: "中期", exp: 300 },
      resources: { ...initial.resources, 气血: 210, 真气: 90 },
    }))
    runtime.dispose()

    const game = createGameRuntime({ restore: strongRestore, pools: [] })
    game.dispatch(issueCommand(explorationChallenge, { monsterId: "青风妖狼" }))
    // 战报未关闭时奖励尚未发放，存档可完整记录 pending
    expect(game.getSnapshot().battle?.report?.outcome).toBe("victory")
    expect(game.getSnapshot().exploration?.pending).toEqual({ monsterId: "青风妖狼", outcome: "victory" })
    expect(game.getSnapshot().cultivation.exp).toBe(300)

    game.dispatch(issueCommand(battleReveal, { all: true }))
    const settled = game.dispatch(issueCommand(battleContinue, undefined))
    const completed = settled.events.find((e) => e.type === "exploration.completed")
    expect(completed).toBeDefined()
    expect(game.getSnapshot().exploration?.pending).toBeNull()
    expect(game.getSnapshot().exploration?.totalBattles).toBe(1)
    expect(game.getSnapshot().exploration?.victories).toBe(1)
    expect(game.getSnapshot().cultivation.exp).toBe(312)
  })

  it("战报中途存档并恢复后，续接结算的修为、行囊掉落与 RNG 与直跑完全一致", () => {
    const base = createGameRuntime({ seed: 99, pools: [] })
    const snap = base.getSnapshot()
    const restore = toRuntimeRestore(toGameState({
      ...snap,
      cultivation: { stage: "筑基", phase: "初期", exp: 4200 },
      resources: { ...snap.resources, 气血: 620, 真气: 300 },
    }))
    base.dispose()

    const direct = createGameRuntime({ restore, pools: [] })
    direct.dispatch(issueCommand(explorationChallenge, { monsterId: "青风妖狼" }))
    direct.dispatch(issueCommand(battleReveal, { all: true }))
    direct.dispatch(issueCommand(battleContinue, undefined))

    const interrupted = createGameRuntime({ restore, pools: [] })
    interrupted.dispatch(issueCommand(explorationChallenge, { monsterId: "青风妖狼" }))
    const midSave = JSON.parse(JSON.stringify(toRuntimeRestore(toGameState(interrupted.getSnapshot()))))
    interrupted.dispose()

    const resumed = createGameRuntime({ restore: midSave, pools: [] })
    resumed.dispatch(issueCommand(battleReveal, { all: true }))
    resumed.dispatch(issueCommand(battleContinue, undefined))

    expect(resumed.getSnapshot()).toEqual(direct.getSnapshot())
  })

  it("战败气血归零时立即死亡，不掉落修为、物品或功法", () => {
    const game = createGameRuntime({ seed: 7, pools: [] })
    game.dispatch(issueCommand(explorationChallenge, { monsterId: "九霄真魔影" }))
    expect(game.getSnapshot().player.character?.life.status).toBe("dead")
    expect(game.getSnapshot().player.character?.life.death?.cause).toBe("战败")
    expect(game.getSnapshot().exploration?.pending).toBeNull()
    expect(game.getSnapshot().exploration?.lastResult).toEqual({
      monsterId: "九霄真魔影",
      monsterName: "九霄真魔影",
      realmLabel: "元婴大圆满",
      outcome: "defeat",
      expGained: 0,
      items: [],
      technique: null,
    })
    expect(game.getSnapshot().cultivation.exp).toBe(0)
    expect(game.getSnapshot().inventory?.counts).toEqual({})
    expect(game.getSnapshot().techniques.knownTechniqueIds).toEqual([])
  })

  it("极低概率功法掉落命中时正确调用学习端口并支持已掌握幂等", () => {
    const bus = new CoreBus()
    const rng = new RngModule(createRngState(1))
    rng.register(bus)

    const learned: string[] = []
    const learnCmd = { type: "test.learn_tech" } as const
    const known = new Set<string>()
    bus.registerCommand(learnCmd as never, ({ id }: { id: string }) => {
      const alreadyKnown = known.has(id)
      known.add(id)
      learned.push(id)
      return { alreadyKnown }
    })

    const module = new ExplorationModule({
      config: {
        zones: [{ id: "测试谷", name: "测试谷", stage: "炼气", description: "测试" }],
        monsters: [{
          ...EXPLORATION_CONFIG.monsters[0]!,
          zoneId: "测试谷",
          signatureDrops: ["青木引气诀"],
          materialDrops: [],
          equipmentDrops: { chance: 0, pool: [] },
          techniqueDrops: { chance: 0.05, pool: [{ kind: "technique", id: "青木引气诀", weight: 1 }] },
        }],
      },
      enforceFullCoverage: false,
      learnTechnique: (id) => ({ type: "test.learn_tech", payload: { id } }) as never,
    })
    module.register(bus)
    bus.dispatchCommand(issueCommand(explorationInitialize, undefined))

    let hits = 0
    for (let i = 0; i < 400; i++) {
      module.restore({
        totalBattles: i + 1,
        victories: i,
        pending: { monsterId: "青风妖狼", outcome: "victory" },
        lastResult: null,
      })
      const settled = bus.dispatchCommand(issueCommand(explorationSettlePending, undefined))
      if (settled?.technique) {
        hits++
        expect(settled.technique.id).toBe("青木引气诀")
        expect(settled.technique.alreadyKnown).toBe(hits > 1)
      }
    }
    expect(hits).toBeGreaterThanOrEqual(2)
    expect(hits).toBeLessThan(60)
    expect(learned.length).toBe(hits)
    expect(bus.executeQuery(runQuery(explorationStateQuery, undefined)).victories).toBe(400)
  })

  it("端到端击败炼气神话领主离火毕方妖雏：触发被动领域并直接掉落炼器通货入 forging 状态", () => {
    const base = createGameRuntime({ seed: 2026, pools: [] })
    const initial = base.getSnapshot()
    const restore = toRuntimeRestore(toGameState({
      ...initial,
      cultivation: { stage: "筑基", phase: "中期", exp: 6000 },
      resources: { ...initial.resources, 气血: 950, 真气: 420 },
    }))
    base.dispose()

    const game = createGameRuntime({ restore, pools: [] })
    const beforeStone = game.getSnapshot().forging?.currencies.点灵石 ?? 0
    game.dispatch(issueCommand(explorationChallenge, { monsterId: "离火毕方妖雏" }))
    const report = game.getSnapshot().battle?.report
    expect(report?.outcome).toBe("victory")
    expect(report?.facts.some((f) => f.type === "passive_damage" && f.passive === "离火燎原")).toBe(true)

    game.dispatch(issueCommand(battleReveal, { all: true }))
    game.dispatch(issueCommand(battleContinue, undefined))
    const lastResult = game.getSnapshot().exploration?.lastResult
    expect(lastResult?.outcome).toBe("victory")
    expect(lastResult?.currencies?.点灵石).toBeGreaterThanOrEqual(2)
    expect(game.getSnapshot().forging?.currencies.点灵石).toBe(
      beforeStone + (lastResult?.currencies?.点灵石 ?? 0),
    )
  })
})
