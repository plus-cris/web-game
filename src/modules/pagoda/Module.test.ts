import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import {
  CoreBus,
  defineCommand,
  defineQuery,
  issueCommand,
  runQuery,
} from "../../core/index.ts"
import { inspectSourceText } from "../../tooling/architectureRules.ts"
import { BASE_BATTLE_STATS, REALM_BATTLE_STATS } from "../../data/module/battle/index.ts"
import { INVENTORY_TABLE } from "../../data/module/inventory/index.ts"
import {
  PAGODA_BOSS_PROTOTYPE_COUNT,
  PAGODA_FINALE_PROTOTYPE_COUNT,
  PAGODA_NORMAL_PROTOTYPE_COUNT,
  PAGODA_TOTAL_PROTOTYPE_COUNT,
} from "../../data/module/pagoda/index.ts"
import { MARTIAL_ARTS, TECHNIQUE_TABLE } from "../../data/module/techniques/index.ts"
import { deriveBattleStats, simulateBattle } from "../battle/index.ts"
import type {
  BattleElement,
  BattleMove,
  BattleOutcome,
  BattleReport,
  FighterInput,
  ShieldSource,
  StatModifier,
} from "../battle/index.ts"
import { queryInventoryTable } from "../inventory/index.ts"
import { SeededRandom } from "../rng/index.ts"
import {
  FORGING_CURRENCIES,
  PAGODA_BOSS_BEAST_UNLOCKS,
  PAGODA_DAO_TITLE_FLOORS,
  pagodaChallenge,
  pagodaChallengeFailed,
  pagodaChallengeStarted,
  pagodaFloorCleared,
  pagodaInitialize,
  pagodaLoadoutQuery,
  PagodaModule,
  pagodaSettlePending,
  pagodaStateQuery,
  pagodaSweep,
  pagodaSwept,
  queryPagodaConfig,
  queryPagodaFloor,
  queryPagodaGuardians,
  queryPagodaLoadout,
  resolvePagodaBossTier,
  validatePagodaConfig,
} from "./index.ts"
import type { PagodaConfig, PagodaEvent, PagodaFloorDefinition, PagodaState } from "./index.ts"

const BATTLE_STAT_KEYS = Object.keys(BASE_BATTLE_STATS) as (keyof typeof BASE_BATTLE_STATS)[]

const primaryAtk = (floor: PagodaFloorDefinition): number =>
  Math.max(floor.guardian.stats.physicalAttack, floor.guardian.stats.magicalAttack)
const primaryDef = (floor: PagodaFloorDefinition): number =>
  Math.max(floor.guardian.stats.physicalDefense, floor.guardian.stats.magicalDefense)

function buildRealPlayer(opts: {
  readonly realm: string
  readonly element: BattleElement
  readonly techId: string
  readonly artIds: readonly string[]
  readonly equipIds: readonly string[]
  readonly titleFloor?: number
  readonly extraMods?: readonly StatModifier[]
  readonly extraShields?: readonly ShieldSource[]
}): FighterInput {
  const base = REALM_BATTLE_STATS[opts.realm]!
  const tech = TECHNIQUE_TABLE.techniques.find((entry) => entry.id === opts.techId)!
  const mods: StatModifier[] = [...(tech.battleModifiers ?? [])]
  const shields: ShieldSource[] = [...(opts.extraShields ?? [])]
  for (const itemId of opts.equipIds) {
    const item = INVENTORY_TABLE.items.find((entry) => entry.id === itemId)!
    if (item.category !== "equipment") throw new Error(`非装备物品：${itemId}`)
    mods.push(...(item.modifiers ?? []), ...(item.implicitModifiers ?? []))
    if (item.implicitShields) shields.push(...item.implicitShields)
  }
  if (opts.titleFloor !== undefined) {
    mods.push(...queryPagodaLoadout(opts.titleFloor).modifiers)
  }
  if (opts.extraMods) mods.push(...opts.extraMods)
  const derived = deriveBattleStats(base, mods)
  const moves: BattleMove[] = opts.artIds.map((id) => MARTIAL_ARTS.find((entry) => entry.id === id)!)
  return {
    id: "player",
    name: "试炼修士",
    element: opts.element,
    stats: derived,
    hp: derived.maxHp,
    qi: derived.maxQi,
    moves,
    shields,
  }
}

function createFakeReport(outcome: BattleOutcome): BattleReport {
  return {
    participants: { player: "修士", enemy: "塔守" },
    outcome,
    actions: 4,
    elapsed: 100,
    player: { hp: outcome === "defeat" ? 0 : 100, qi: 20, shield: 0 },
    enemy: { hp: outcome === "victory" ? 0 : 100, qi: 20, shield: 0 },
    facts: [],
  }
}

interface HarnessOptions {
  readonly initialSeason?: number
  readonly outcome?: BattleOutcome
  readonly blocker?: { readonly reason: string } | null
  readonly restore?: PagodaState
  readonly config?: PagodaConfig
}

function createHarness(options: HarnessOptions = {}) {
  const bus = new CoreBus()
  let season = options.initialSeason ?? 0
  let outcome: BattleOutcome = options.outcome ?? "victory"
  let blocker: { readonly reason: string } | null = options.blocker ?? null

  const battles: string[] = []
  const stonesLog: number[] = []
  const expLog: number[] = []
  const currencyLog: { currencyId: string; amount: number }[] = []
  const itemLog: { itemId: string; amount: number }[] = []
  const beastLog: string[] = []
  let changedCalls = 0
  const events: PagodaEvent[] = []

  const seasonQuery = defineQuery<"test.season", void, number>("test.season")
  const blockerQuery = defineQuery<"test.blocker", void, { readonly reason: string } | null>("test.blocker")
  const battleCmd = defineCommand<"test.battle", { readonly guardianId: string }, BattleReport>("test.battle")
  const stonesCmd = defineCommand<"test.stones", { readonly amount: number }, void>("test.stones")
  const expCmd = defineCommand<"test.exp", { readonly amount: number }, readonly { readonly type: string; readonly amount: number }[]>("test.exp")
  const currencyCmd = defineCommand<"test.currency", { readonly currencyId: string; readonly amount: number }, void>("test.currency")
  const itemCmd = defineCommand<"test.item", { readonly itemId: string; readonly amount: number }, void>("test.item")
  const beastCmd = defineCommand<"test.beast", { readonly beastId: string }, void>("test.beast")
  const changedCmd = defineCommand<"test.changed", void, void>("test.changed")

  bus.registerQuery(seasonQuery, () => season)
  bus.registerQuery(blockerQuery, () => blocker)
  bus.registerCommand(battleCmd, ({ guardianId }) => {
    battles.push(guardianId)
    return createFakeReport(outcome)
  })
  bus.registerCommand(stonesCmd, ({ amount }) => {
    stonesLog.push(amount)
  })
  bus.registerCommand(expCmd, ({ amount }) => {
    expLog.push(amount)
    return [{ type: "cultivation.gained", amount: amount * 2 }]
  })
  bus.registerCommand(currencyCmd, (payload) => {
    currencyLog.push(payload)
  })
  bus.registerCommand(itemCmd, (payload) => {
    itemLog.push(payload)
  })
  bus.registerCommand(beastCmd, ({ beastId }) => {
    beastLog.push(beastId)
  })
  bus.registerCommand(changedCmd, () => {
    changedCalls++
  })

  bus.subscribe(pagodaChallengeStarted, (payload) => {
    events.push({ type: "pagoda.challenge_started", ...payload })
  })
  bus.subscribe(pagodaFloorCleared, (payload) => {
    events.push({ type: "pagoda.floor_cleared", ...payload })
  })
  bus.subscribe(pagodaChallengeFailed, (payload) => {
    events.push({ type: "pagoda.challenge_failed", ...payload })
  })
  bus.subscribe(pagodaSwept, (payload) => {
    events.push({ type: "pagoda.swept", ...payload })
  })

  const module = new PagodaModule({
    ...(options.config ? { config: options.config, enforceFullStructure: false } : {}),
    blocker: runQuery(blockerQuery, undefined),
    getCurrentSeason: runQuery(seasonQuery, undefined),
    startIllusionBattle: (guardianId) => issueCommand(battleCmd, { guardianId }),
    addStones: (amount) => issueCommand(stonesCmd, { amount }),
    addExp: (amount) => issueCommand(expCmd, { amount }),
    addCurrency: (currencyId, amount) => issueCommand(currencyCmd, { currencyId, amount }),
    addItem: (itemId, amount) => issueCommand(itemCmd, { itemId, amount }),
    unlockBeast: (beastId) => issueCommand(beastCmd, { beastId }),
    changed: issueCommand(changedCmd, undefined),
  })
  module.register(bus)

  if (options.restore) {
    module.restore(options.restore)
  } else {
    bus.dispatchCommand(issueCommand(pagodaInitialize, undefined))
  }

  return {
    bus,
    module,
    battles,
    stonesLog,
    expLog,
    currencyLog,
    itemLog,
    beastLog,
    events,
    get changedCalls() {
      return changedCalls
    },
    setSeason(next: number) {
      season = next
    },
    setOutcome(next: BattleOutcome) {
      outcome = next
    },
    setBlocker(next: { readonly reason: string } | null) {
      blocker = next
    },
  }
}

describe("PagodaModule 三百重试炼塔线性平台式演进与二十五道号", () => {
  it("正式配置包含 300 个唯一守卫、四级首领分布、25 枚递增道号、全局唯一被动与真实物品 ID", () => {
    const config = queryPagodaConfig()
    expect(validatePagodaConfig(config)).toEqual([])
    expect(config.totalFloors).toBe(300)
    expect(config.sweepCooldownSeasons).toBe(4)
    expect(config.floors).toHaveLength(300)
    expect(config.titles).toHaveLength(25)

    const guardians = queryPagodaGuardians(config)
    expect(guardians).toHaveLength(300)
    expect(new Set(guardians.map((g) => g.id)).size).toBe(300)
    expect(new Set(guardians.map((g) => g.name)).size).toBe(300)
    expect(guardians[0]!.id).toBe("塔守·01·青锋傀儡")
    expect(guardians[99]!.id).toMatch(/^塔守·100·/)

    const inventoryIds = new Set(queryInventoryTable().items.map((item) => item.id))
    const validCurrencies = new Set<string>(FORGING_CURRENCIES)
    const elementsSeen = new Set<string>()
    const passiveIds = new Set<string>()
    const tierCounts = { normal: 0, mini_boss: 0, major_boss: 0, finale_boss: 0 }

    for (const floor of config.floors) {
      expect(floor.bossTier).toBe(resolvePagodaBossTier(floor.floor))
      tierCounts[floor.bossTier]++
      expect(floor.isBoss).toBe(floor.bossTier !== "normal")

      for (const key of BATTLE_STAT_KEYS) {
        expect(Number.isFinite(floor.guardian.stats[key])).toBe(true)
      }
      if (floor.guardian.element) elementsSeen.add(floor.guardian.element)

      const resists = [
        floor.guardian.stats.woodResist,
        floor.guardian.stats.fireResist,
        floor.guardian.stats.earthResist,
        floor.guardian.stats.metalResist,
        floor.guardian.stats.waterResist,
      ]
      expect(resists.some((r) => r <= -20)).toBe(true)

      for (const passive of floor.guardian.passives ?? []) {
        expect(passiveIds.has(passive.id)).toBe(false)
        passiveIds.add(passive.id)
      }

      if (floor.bossTier === "major_boss" || floor.bossTier === "finale_boss") {
        expect(floor.mechanicTitle?.length).toBeGreaterThan(0)
        expect(floor.tacticalHint?.length).toBeGreaterThan(0)
      }

      for (const item of floor.firstClearRewards.items) {
        expect(inventoryIds.has(item.itemId)).toBe(true)
      }
      for (const currencyId of Object.keys(floor.firstClearRewards.currencies)) {
        expect(validCurrencies.has(currencyId)).toBe(true)
      }
      for (const currencyId of Object.keys(floor.sweepYield.currencies)) {
        expect(validCurrencies.has(currencyId)).toBe(true)
      }

      expect(floor.firstClearRewards.unlockBeastId).toBe(PAGODA_BOSS_BEAST_UNLOCKS[floor.floor])
    }

    expect(tierCounts).toEqual({
      normal: 240,
      mini_boss: 45,
      major_boss: 12,
      finale_boss: 3,
    })
    expect(elementsSeen).toEqual(new Set(["金", "木", "水", "火", "土"]))

    // 验证 25 枚道号解锁层位及主属性严格递增
    let prevHp = 0
    let prevPatk = 0
    let prevMatk = 0
    for (const [index, title] of config.titles.entries()) {
      expect(title.requiredFloor).toBe(PAGODA_DAO_TITLE_FLOORS[index])
      const hp = title.modifiers.find((m) => m.stat === "maxHp")?.value ?? 0
      const patk = title.modifiers.find((m) => m.stat === "physicalAttack")?.value ?? 0
      const matk = title.modifiers.find((m) => m.stat === "magicalAttack")?.value ?? 0
      expect(hp).toBeGreaterThan(prevHp)
      expect(patk).toBeGreaterThan(prevPatk)
      expect(matk).toBeGreaterThan(prevMatk)
      prevHp = hp
      prevPatk = patk
      prevMatk = matk
    }
    expect(config.titles[0]!.name).toBe("破阵新秀")
    expect(config.titles[24]!.name).toBe("三百重万古塔尊")

    // 验证 78 种跨神话与古修原型池规模（48 普通 × 5 轮 + 27 首领 + 3 终局）
    expect(PAGODA_NORMAL_PROTOTYPE_COUNT).toBe(48)
    expect(PAGODA_BOSS_PROTOTYPE_COUNT).toBe(27)
    expect(PAGODA_FINALE_PROTOTYPE_COUNT).toBe(3)
    expect(PAGODA_TOTAL_PROTOTYPE_COUNT).toBe(78)

    // 验证全部 on_opponent_action 被动描述数字与 fixedDamage 完全一致（含 F20 荆棘反刺 8 点回归）
    for (const floor of config.floors) {
      for (const passive of floor.guardian.passives ?? []) {
        if (passive.trigger === "on_opponent_action" && passive.description) {
          const match = passive.description.match(/(\d+)\s*点/)
          expect(match, `第 ${floor.floor} 层 ${passive.name} 描述应含伤害数值`).not.toBeNull()
          expect(Number(match![1])).toBe(passive.fixedDamage)
        }
      }
    }
    const f20Thorn = queryPagodaFloor(20)!.guardian.passives!.find((p) => p.name === "荆棘反刺")!
    expect(f20Thorn.trigger).toBe("on_opponent_action")
    if (f20Thorn.trigger === "on_opponent_action") {
      expect(f20Thorn.fixedDamage).toBe(8)
      expect(f20Thorn.description).toContain("8 点")
    }

    // 验证全部 12 名大首领与 3 名终局首领均奖励历史名器或跨神话追梦装备
    const itemById = new Map(queryInventoryTable().items.map((item) => [item.id, item]))
    const mythicOrigins = new Set(["历史名器", "华夏神话", "东瀛神话", "西方神话"])
    for (const floor of config.floors) {
      if (floor.bossTier !== "major_boss" && floor.bossTier !== "finale_boss") continue
      const hasChaseEquipment = floor.firstClearRewards.items.some((reward) => {
        const def = itemById.get(reward.itemId)
        return def?.category === "equipment" && def.originTag !== undefined && mythicOrigins.has(def.originTag)
      })
      expect(hasChaseEquipment, `第 ${floor.floor} 层 ${floor.guardianName} 应包含名器/神话追梦装备`).toBe(true)
    }
  })

  it("严格满足 60 段线性平台式曲线与奖励梯度（普通 < 小首领 < 大首领 < 百层终局）", () => {
    const floors = queryPagodaConfig().floors
    for (let k = 0; k < 60; k++) {
      const [f1, f2, f3, f4, boss] = floors.slice(k * 5, k * 5 + 5) as [
        PagodaFloorDefinition,
        PagodaFloorDefinition,
        PagodaFloorDefinition,
        PagodaFloorDefinition,
        PagodaFloorDefinition,
      ]

      // 段内 4 层普通怪：核心三维严格等差线性递增且无被动
      for (const normal of [f1, f2, f3, f4]) {
        expect(normal.bossTier).toBe("normal")
        expect(normal.guardian.passives ?? []).toEqual([])
      }
      const dHp1 = f2.guardian.stats.maxHp - f1.guardian.stats.maxHp
      const dHp2 = f3.guardian.stats.maxHp - f2.guardian.stats.maxHp
      const dHp3 = f4.guardian.stats.maxHp - f3.guardian.stats.maxHp
      expect(dHp1).toBeGreaterThan(0)
      expect(dHp2).toBe(dHp1)
      expect(dHp3).toBe(dHp1)

      const dAtk1 = primaryAtk(f2) - primaryAtk(f1)
      const dAtk2 = primaryAtk(f3) - primaryAtk(f2)
      const dAtk3 = primaryAtk(f4) - primaryAtk(f3)
      expect(dAtk1).toBeGreaterThan(0)
      expect(dAtk2).toBe(dAtk1)
      expect(dAtk3).toBe(dAtk1)

      const dDef1 = primaryDef(f2) - primaryDef(f1)
      const dDef2 = primaryDef(f3) - primaryDef(f2)
      const dDef3 = primaryDef(f4) - primaryDef(f3)
      expect(dDef1).toBeGreaterThan(0)
      expect(dDef2).toBe(dDef1)
      expect(dDef3).toBe(dDef1)

      // 首领层尖峰高于本段 pos=4
      expect(boss.guardian.stats.maxHp).toBeGreaterThan(f4.guardian.stats.maxHp)
      expect(primaryAtk(boss)).toBeGreaterThan(primaryAtk(f4))
      expect(primaryDef(boss)).toBeGreaterThan(primaryDef(f4))

      // 首领后下一层普通怪回落至新平台：低于前一层首领，高于前一段 pos=4
      if (k < 59) {
        const next1 = floors[(k + 1) * 5]!
        expect(next1.guardian.stats.maxHp).toBeGreaterThan(f4.guardian.stats.maxHp)
        expect(next1.guardian.stats.maxHp).toBeLessThan(boss.guardian.stats.maxHp)
        expect(primaryAtk(next1)).toBeGreaterThan(primaryAtk(f4))
        expect(primaryAtk(next1)).toBeLessThan(primaryAtk(boss))
        expect(primaryDef(next1)).toBeGreaterThan(primaryDef(f4))
        expect(primaryDef(next1)).toBeLessThan(primaryDef(boss))
      }
    }

    // 校验奖励阶梯（筑基/金丹/元婴终局段内对比）
    for (const [norm, mini, major, finale] of [
      [99, 95, 80, 100],
      [199, 195, 180, 200],
      [299, 295, 280, 300],
    ] as const) {
      const fN = queryPagodaFloor(norm)!
      const fM = queryPagodaFloor(mini)!
      const fB = queryPagodaFloor(major)!
      const fF = queryPagodaFloor(finale)!
      expect(fN.firstClearRewards.stones).toBeLessThan(fM.firstClearRewards.stones)
      expect(fM.firstClearRewards.stones).toBeLessThan(fB.firstClearRewards.stones)
      expect(fB.firstClearRewards.stones).toBeLessThan(fF.firstClearRewards.stones)
      expect(Object.keys(fF.firstClearRewards.currencies).sort()).toEqual([...FORGING_CURRENCIES].sort())
    }
  })

  it("真实 simulateBattle：F20/F40/F100/F200/F300 压制错配 Build，且同境界针对构筑可在 200 行动内破局", () => {
    // F20 大首领（玄甲翠影统领，弱火）
    const f20 = queryPagodaFloor(20)!
    const lqMid = buildRealPlayer({
      realm: "炼气:中期",
      element: "木",
      techId: "青木引气诀",
      artIds: ["缠绕术"],
      equipIds: ["青钢灵剑", "灵蚕法衣", "聚气玉佩"],
    })
    const lqFire = buildRealPlayer({
      realm: "炼气:大圆满",
      element: "火",
      techId: "烈阳焚天诀",
      artIds: ["炎弹连珠", "赤莲爆炎术"],
      equipIds: ["兽火·赤磷妖焰", "灵蚕法衣", "聚气玉佩"],
      titleFloor: 15,
      extraMods: [
        { stat: "fireBoost", kind: "flat", value: 25 },
        { stat: "magicalPenetration", kind: "flat", value: 18 },
      ],
    })
    expect(simulateBattle(lqMid, f20.guardian, new SeededRandom(101)).outcome).toBe("defeat")
    const f20Win = simulateBattle(lqFire, f20.guardian, new SeededRandom(102))
    expect(f20Win.outcome).toBe("victory")
    expect(f20Win.actions).toBeLessThan(200)

    // F40 大首领（离火金猊真影，弱水，焚脉领域）
    const f40 = queryPagodaFloor(40)!
    const lqWrong = buildRealPlayer({
      realm: "炼气:大圆满",
      element: "火",
      techId: "赤炎吐纳法",
      artIds: ["炎弹连珠"],
      equipIds: ["青钢灵剑", "犀皮轻甲", "聚气玉佩"],
    })
    const lqWater = buildRealPlayer({
      realm: "炼气:大圆满",
      element: "水",
      techId: "碧波澄明诀",
      artIds: ["玄冰凝针术", "弱水缠流咒"],
      equipIds: ["寒泉·太阴冰髓滴", "灵蚕法衣", "聚气玉佩"],
      titleFloor: 30,
      extraMods: [
        { stat: "waterBoost", kind: "flat", value: 45 },
        { stat: "fireResist", kind: "flat", value: 36 },
        { stat: "magicalPenetration", kind: "flat", value: 22 },
      ],
    })
    const f40Loss = simulateBattle(lqWrong, f40.guardian, new SeededRandom(201))
    expect(f40Loss.outcome).toBe("defeat")
    expect(f40Loss.facts.some((fact) => fact.type === "passive_damage" && fact.passive === "火脉领域")).toBe(true)
    const f40Win = simulateBattle(lqWater, f40.guardian, new SeededRandom(202))
    expect(f40Win.outcome).toBe("victory")
    expect(f40Win.actions).toBeLessThan(200)

    // F100 筑基绝巅（镇岳麒麟神影，弱木）
    const f100 = queryPagodaFloor(100)!
    const zjWrong = buildRealPlayer({
      realm: "筑基:大圆满",
      element: "火",
      techId: "三昧真火经",
      artIds: ["赤莲爆炎术"],
      equipIds: ["赤铜断岳刀", "犀皮轻甲", "聚气玉佩"],
    })
    const zjWood = buildRealPlayer({
      realm: "筑基:大圆满",
      element: "木",
      techId: "百草长生经",
      artIds: ["万森噬灵阵", "树界降临"],
      equipIds: ["妖植·血蔓蚀骨花", "墨玉法袍", "凝神灵戒"],
      titleFloor: 90,
      extraMods: [
        { stat: "woodBoost", kind: "flat", value: 72 },
        { stat: "earthResist", kind: "flat", value: 65 },
        { stat: "magicalPenetration", kind: "flat", value: 75 },
        { stat: "critical", kind: "flat", value: 45 },
        { stat: "shieldPower", kind: "flat", value: 0.25 },
      ],
      extraShields: [{ id: "护山结界·二重", category: "equipment", amount: 75, maxHpRatio: 0.08, cooldownActions: 4, cooldownSeasons: 2 }],
    })
    expect(simulateBattle(zjWrong, f100.guardian, new SeededRandom(301)).outcome).toBe("defeat")
    const f100Win = simulateBattle(zjWood, f100.guardian, new SeededRandom(42))
    expect(f100Win.outcome).toBe("victory")
    expect(f100Win.actions).toBeLessThan(200)
    expect(f100Win.facts.some((fact) => fact.type === "passive_damage" && fact.passive === "厚土镇界域")).toBe(true)
    expect(f100Win.facts.some((fact) => fact.type === "resource" && fact.reason === "被动回春")).toBe(true)
    expect(f100Win.facts.some((fact) => fact.type === "buff" && fact.actor === f100.guardianId && fact.buff === "地脉叠势")).toBe(true)

    // F200 金丹绝巅（太白剑灵真君，弱火）
    const f200 = queryPagodaFloor(200)!
    const jdWrong = buildRealPlayer({
      realm: "金丹:大圆满",
      element: "木",
      techId: "青藤缠元典",
      artIds: ["寄生灵种术"],
      equipIds: ["寒月偃月刀", "赤蛟龙鳞战袍", "聚气玉佩"],
    })
    const jdFire = buildRealPlayer({
      realm: "金丹:大圆满",
      element: "火",
      techId: "南明离火宝典",
      artIds: ["红莲业火阵", "九阳熔金炮"],
      equipIds: ["骨火·幽冥冷灵火", "紫云宝衣", "太阴寒玉镯"],
      titleFloor: 180,
      extraMods: [
        { stat: "fireBoost", kind: "flat", value: 85 },
        { stat: "metalResist", kind: "flat", value: 85 },
        { stat: "magicalPenetration", kind: "flat", value: 120 },
        { stat: "hit", kind: "flat", value: 85 },
        { stat: "critical", kind: "flat", value: 60 },
        { stat: "shieldPower", kind: "flat", value: 0.25 },
      ],
      extraShields: [{ id: "护山结界·三重", category: "equipment", amount: 190, maxHpRatio: 0.11, cooldownActions: 3, cooldownSeasons: 2 }],
    })
    expect(simulateBattle(jdWrong, f200.guardian, new SeededRandom(401)).outcome).toBe("defeat")
    const f200Win = simulateBattle(jdFire, f200.guardian, new SeededRandom(42))
    expect(f200Win.outcome).toBe("victory")
    expect(f200Win.actions).toBeLessThan(200)
    expect(f200Win.facts.some((fact) => fact.type === "passive_damage" && fact.passive === "太白剑意域")).toBe(true)
    expect(f200Win.facts.some((fact) => fact.type === "resource" && fact.reason === "被动回春")).toBe(true)
    expect(f200Win.facts.some((fact) => fact.type === "buff" && fact.actor === f200.guardianId && fact.buff === "锋芒渐盛")).toBe(true)

    // F300 元婴绝巅（九天朱雀道尊，弱水）
    const f300 = queryPagodaFloor(300)!
    const yyWrong = buildRealPlayer({
      realm: "元婴:大圆满",
      element: "木",
      techId: "百草长生经",
      artIds: ["寄生灵种术"],
      equipIds: ["开天辟地刀", "太古星辰重铠", "赤血珊瑚坠"],
    })
    const yyWater = buildRealPlayer({
      realm: "元婴:大圆满",
      element: "水",
      techId: "北冥吞海真典",
      artIds: ["九幽玄冰狱", "北冥覆海劫", "镜花水月身"],
      equipIds: ["真水·北冥鲲鹏精", "太虚无相道衣", "紫府元神佩"],
      titleFloor: 290,
      extraMods: [
        { stat: "waterBoost", kind: "flat", value: 140 },
        { stat: "fireResist", kind: "flat", value: 120 },
        { stat: "magicalPenetration", kind: "flat", value: 320 },
        { stat: "hit", kind: "flat", value: 130 },
        { stat: "critical", kind: "flat", value: 90 },
        { stat: "criticalDamage", kind: "flat", value: 0.35 },
        { stat: "shieldPower", kind: "flat", value: 0.35 },
      ],
      extraShields: [{ id: "护山结界·五重", category: "equipment", amount: 920, maxHpRatio: 0.18, cooldownActions: 2, cooldownSeasons: 1 }],
    })
    expect(simulateBattle(yyWrong, f300.guardian, new SeededRandom(501)).outcome).toBe("defeat")
    const f300Win = simulateBattle(yyWater, f300.guardian, new SeededRandom(42))
    expect(f300Win.outcome).toBe("victory")
    expect(f300Win.actions).toBeLessThan(200)
    expect(f300Win.facts.some((fact) => fact.type === "passive_damage" && fact.passive === "南明焚界域")).toBe(true)
    expect(f300Win.facts.some((fact) => fact.type === "resource" && fact.reason === "被动回春")).toBe(true)
    expect(f300Win.facts.some((fact) => fact.type === "buff" && fact.actor === f300.guardianId && fact.buff === "焚天狂炎")).toBe(true)
  })

  it("校验器能拦截重复守卫、缺失首领被动/指引、未知物品、未知锻造灵材与错误灵兽解锁", () => {
    const base = queryPagodaConfig()
    const badItem: PagodaConfig = {
      ...base,
      floors: base.floors.map((f) =>
        f.floor === 1
          ? { ...f, firstClearRewards: { ...f.firstClearRewards, items: [{ itemId: "不存在的仙器", amount: 1 }] } }
          : f,
      ),
    }
    expect(validatePagodaConfig(badItem).some((e) => e.includes("不存在的仙器"))).toBe(true)

    const badCurrency: PagodaConfig = {
      ...base,
      floors: base.floors.map((f) =>
        f.floor === 1
          ? { ...f, firstClearRewards: { ...f.firstClearRewards, currencies: { 假灵材: 1 } } }
          : f,
      ),
    }
    expect(validatePagodaConfig(badCurrency).some((e) => e.includes("假灵材"))).toBe(true)

    const missingPassive: PagodaConfig = {
      ...base,
      floors: base.floors.map((f) =>
        f.floor === 5 ? { ...f, guardian: { ...f.guardian, passives: [] } } : f,
      ),
    }
    expect(validatePagodaConfig(missingPassive).some((e) => e.includes("on_opponent_action"))).toBe(true)

    const missingHint: PagodaConfig = {
      ...base,
      floors: base.floors.map((f) =>
        f.floor === 20 ? { ...f, mechanicTitle: "", tacticalHint: "" } : f,
      ),
    }
    expect(validatePagodaConfig(missingHint).some((e) => e.includes("mechanicTitle"))).toBe(true)
    expect(validatePagodaConfig(missingHint).some((e) => e.includes("tacticalHint"))).toBe(true)

    const badBeast: PagodaConfig = {
      ...base,
      floors: base.floors.map((f) =>
        f.floor === 40
          ? { ...f, firstClearRewards: { ...f.firstClearRewards, unlockBeastId: "错配灵兽" } }
          : f,
      ),
    }
    expect(validatePagodaConfig(badBeast).some((e) => e.includes("离火金猊"))).toBe(true)

    const dupGuardian: PagodaConfig = {
      ...base,
      floors: base.floors.map((f) =>
        f.floor === 2 ? { ...f, guardianId: base.floors[0]!.guardianId, guardian: { ...f.guardian, id: base.floors[0]!.guardianId } } : f,
      ),
    }
    expect(validatePagodaConfig(dupGuardian).some((e) => e.includes("guardianId"))).toBe(true)
  })

  it("禁止跳层挑战、阻止外部阻塞状态并拒绝重复初始化", () => {
    const h = createHarness()
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaInitialize, undefined))).toThrow("重复初始化")
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaChallenge, { floor: 2 }))).toThrow("不可跳层")
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaChallenge, { floor: 0 }))).toThrow("非法试炼塔楼层")
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaChallenge, { floor: 301 }))).toThrow("非法试炼塔楼层")

    h.setBlocker({ reason: "战报播放中" })
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaChallenge, {}))).toThrow("战报播放中")
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaSweep, undefined))).toThrow("战报播放中")
  })

  it("非致命战败与平局：记录 pending、结算无奖励不升层、二次结算幂等", () => {
    const h = createHarness({ outcome: "defeat" })
    h.bus.dispatchCommand(issueCommand(pagodaChallenge, {}))
    expect(h.battles).toEqual(["塔守·01·青锋傀儡"])
    expect(h.bus.executeQuery(runQuery(pagodaStateQuery, undefined)).pending).toEqual({
      floor: 1,
      guardianId: "塔守·01·青锋傀儡",
      outcome: "defeat",
    })
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaChallenge, {}))).toThrow("未结算")

    const failed = h.bus.dispatchCommand(issueCommand(pagodaSettlePending, undefined))
    expect(failed?.outcome).toBe("defeat")
    expect(failed?.isFirstClear).toBe(false)
    expect(failed?.stonesGained).toBe(0)
    expect(failed?.items).toEqual([])
    expect(h.stonesLog).toEqual([])
    expect(h.expLog).toEqual([])
    expect(h.itemLog).toEqual([])
    expect(h.bus.executeQuery(runQuery(pagodaStateQuery, undefined)).highestClearedFloor).toBe(0)
    expect(h.events.some((e) => e.type === "pagoda.challenge_failed")).toBe(true)
    expect(h.bus.dispatchCommand(issueCommand(pagodaSettlePending, undefined))).toBeNull()

    // 平局同样不致死不升层
    h.setOutcome("draw")
    h.bus.dispatchCommand(issueCommand(pagodaChallenge, { floor: 1 }))
    const drawn = h.bus.dispatchCommand(issueCommand(pagodaSettlePending, undefined))
    expect(drawn?.outcome).toBe("draw")
    expect(h.bus.executeQuery(runQuery(pagodaStateQuery, undefined)).highestClearedFloor).toBe(0)
  })

  it("首通与重战奖励严格区分：首通发放物品/灵兽/道号并触发 changed，重战仅发扫荡收益", () => {
    const h = createHarness({ outcome: "victory" })
    const floor1 = queryPagodaFloor(1)!
    h.bus.dispatchCommand(issueCommand(pagodaChallenge, {}))
    const first = h.bus.dispatchCommand(issueCommand(pagodaSettlePending, undefined))
    expect(first?.isFirstClear).toBe(true)
    expect(first?.stonesGained).toBe(floor1.firstClearRewards.stones)
    expect(first?.expGained).toBe(floor1.firstClearRewards.exp * 2)
    expect(first?.items).toEqual(floor1.firstClearRewards.items)
    expect(h.itemLog).toEqual(floor1.firstClearRewards.items)
    expect(h.changedCalls).toBe(1)

    // 重战第 1 层
    const itemsBefore = h.itemLog.length
    const changedBefore = h.changedCalls
    h.bus.dispatchCommand(issueCommand(pagodaChallenge, { floor: 1 }))
    const replay = h.bus.dispatchCommand(issueCommand(pagodaSettlePending, undefined))
    expect(replay?.isFirstClear).toBe(false)
    expect(replay?.stonesGained).toBe(floor1.sweepYield.stones)
    expect(replay?.expGained).toBe(floor1.sweepYield.exp * 2)
    expect(replay?.items).toEqual([])
    expect(replay?.unlockedBeastId).toBeNull()
    expect(replay?.unlockedTitleId).toBeNull()
    expect(h.itemLog.length).toBe(itemsBefore)
    expect(h.changedCalls).toBe(changedBefore)
    expect(h.bus.executeQuery(runQuery(pagodaStateQuery, undefined)).highestClearedFloor).toBe(1)
  })

  it("连闯 300 层依次解锁 25 枚道号与 4 只巅峰首领灵兽（40/100/200/300）", () => {
    const h = createHarness({ outcome: "victory" })
    const unlockedTitles: string[] = []
    for (let floor = 1; floor <= 300; floor++) {
      h.bus.dispatchCommand(issueCommand(pagodaChallenge, {}))
      const settled = h.bus.dispatchCommand(issueCommand(pagodaSettlePending, undefined))
      expect(settled?.floor).toBe(floor)
      expect(settled?.isFirstClear).toBe(true)
      if (settled?.unlockedTitleId) unlockedTitles.push(settled.unlockedTitleId)

      if (floor < 5 || floor % 20 === 0 || floor === 5 || floor === 300) {
        const loadout = h.bus.executeQuery(runQuery(pagodaLoadoutQuery, undefined))
        const expectedUnlocked = PAGODA_DAO_TITLE_FLOORS.filter((req) => floor >= req).length
        expect(loadout.highestClearedFloor).toBe(floor)
        expect(loadout.unlockedTitles).toHaveLength(expectedUnlocked)
        if (floor < 5) {
          expect(loadout.activeTitle).toBeNull()
          expect(loadout.modifiers).toEqual([])
        } else {
          expect(loadout.activeTitle?.requiredFloor).toBe(
            PAGODA_DAO_TITLE_FLOORS.filter((req) => floor >= req).at(-1),
          )
          expect(loadout.modifiers).toEqual(loadout.activeTitle?.modifiers)
        }
      }
    }

    expect(h.beastLog).toEqual(["离火金猊", "厚土麒麟", "太白剑灵", "九天朱雀"])
    expect(unlockedTitles).toHaveLength(25)
    expect(unlockedTitles[0]).toBe("破阵新秀")
    expect(unlockedTitles[24]).toBe("三百重万古塔尊")
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaChallenge, {}))).toThrow("全部通关")
  })

  it("扫荡要求至少通关 1 层并严格执行 4 季冷却", () => {
    const h = createHarness({ initialSeason: 10 })
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaSweep, undefined))).toThrow("尚未通关")

    for (let f = 1; f <= 5; f++) {
      h.bus.dispatchCommand(issueCommand(pagodaChallenge, {}))
      h.bus.dispatchCommand(issueCommand(pagodaSettlePending, undefined))
    }
    const expectedStones = [1, 2, 3, 4, 5].reduce((s, f) => s + queryPagodaFloor(f)!.sweepYield.stones, 0)
    const expectedExp = [1, 2, 3, 4, 5].reduce((s, f) => s + queryPagodaFloor(f)!.sweepYield.exp, 0)

    const sweep1 = h.bus.dispatchCommand(issueCommand(pagodaSweep, undefined))
    expect(sweep1.season).toBe(10)
    expect(sweep1.clearedFloors).toBe(5)
    expect(sweep1.stonesGained).toBe(expectedStones)
    expect(sweep1.expGained).toBe(expectedExp * 2)
    expect(sweep1.currencies).toEqual({ 点灵石: 1, 洗练砂: 1 })
    expect(h.events.some((e) => e.type === "pagoda.swept")).toBe(true)

    for (const season of [10, 11, 12, 13]) {
      h.setSeason(season)
      expect(() => h.bus.dispatchCommand(issueCommand(pagodaSweep, undefined))).toThrow("扫荡冷却中")
    }

    h.setSeason(14)
    const sweep2 = h.bus.dispatchCommand(issueCommand(pagodaSweep, undefined))
    expect(sweep2.season).toBe(14)
    expect(sweep2.clearedFloors).toBe(5)

    h.setSeason(20)
    h.bus.dispatchCommand(issueCommand(pagodaChallenge, { floor: 6 }))
    expect(() => h.bus.dispatchCommand(issueCommand(pagodaSweep, undefined))).toThrow("未结算")
  })

  it("存档恢复隔离深冻结状态，并拒绝非法或失配存档", () => {
    const f10 = queryPagodaFloor(10)!
    const f5 = queryPagodaFloor(5)!
    const raw: PagodaState = {
      highestClearedFloor: 9,
      totalChallenges: 11,
      lastSweepSeason: 4,
      pending: { floor: 10, guardianId: f10.guardianId, outcome: "victory" },
      lastResult: null,
    }
    const h = createHarness({ restore: raw })
    const restored = h.bus.executeQuery(runQuery(pagodaStateQuery, undefined))
    expect(Object.isFrozen(restored)).toBe(true)
    expect(Object.isFrozen(restored.pending)).toBe(true)

    ;(raw as { highestClearedFloor: number }).highestClearedFloor = 0
    expect(h.bus.executeQuery(runQuery(pagodaStateQuery, undefined)).highestClearedFloor).toBe(9)

    expect(() =>
      h.module.restore({
        highestClearedFloor: 2,
        totalChallenges: 2,
        lastSweepSeason: null,
        pending: { floor: 5, guardianId: f5.guardianId, outcome: "victory" },
        lastResult: null,
      }),
    ).toThrow(RangeError)

    expect(() =>
      h.module.restore({
        highestClearedFloor: 2,
        totalChallenges: 2,
        lastSweepSeason: null,
        pending: { floor: 3, guardianId: "塔守·01·青锋傀儡", outcome: "victory" },
        lastResult: null,
      }),
    ).toThrow(RangeError)
  })

  it("所有 owned 文件均符合架构 AST 导入方向与确定性规则", () => {
    const root = resolve(process.cwd())
    const files = [
      "src/modules/pagoda/StateSchema.ts",
      "src/modules/pagoda/Command.ts",
      "src/modules/pagoda/Events.ts",
      "src/modules/pagoda/Query.ts",
      "src/modules/pagoda/Module.ts",
      "src/modules/pagoda/validatePagodaConfig.ts",
      "src/modules/pagoda/index.ts",
      "src/data/module/pagoda/index.ts",
      "src/ui/components/PagodaPanel.tsx",
    ]
    const allViolations = files.flatMap((rel) =>
      inspectSourceText(rel, readFileSync(resolve(root, rel), "utf8")),
    )
    expect(allViolations).toEqual([])
  })
})
