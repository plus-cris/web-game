import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { CoreBus, defineCommand, defineQuery, issueCommand, runQuery } from "../../core/index.ts"
import type { BattleOutcome, BattleReport } from "../battle/index.ts"
import { queryInventoryTable } from "../inventory/index.ts"
import { queryMartialArts, queryTechniqueTable } from "../techniques/index.ts"
import { inspectSourceLayout, inspectSourceText } from "../../tooling/architectureRules.ts"
import { SECT_CONFIG } from "../../data/module/sect/index.ts"
import {
  SECT_IDS,
  SECT_RANKS,
  SectModule,
  createEmptySectState,
  isolateSectState,
  querySectConfig,
  querySectGuardianFighters,
  sectAddContribution,
  sectAdvanceSeason,
  sectBuyTreasury,
  sectExecuteMission,
  sectInitialize,
  sectJoin,
  sectLearnScripture,
  sectLeave,
  sectLoadoutQuery,
  sectPromote,
  sectSettlePending,
  sectStateQuery,
  validateSectConfig,
} from "./index.ts"
import type { SectContext, SectState } from "./index.ts"

interface HarnessOptions {
  readonly context?: SectContext
  readonly season?: number
  readonly stones?: number
  readonly items?: Record<string, number>
  readonly battleOutcome?: BattleOutcome
  readonly blockedReason?: string | null
  readonly knownTechniques?: readonly string[]
  readonly knownArts?: readonly string[]
}

function createSectHarness(opts: HarnessOptions = {}) {
  const bus = new CoreBus()
  let context: SectContext = opts.context ?? {
    realmIndex: 16,
    reputation: 15,
    affinity: { wood: 260, fire: 260, earth: 260, metal: 260, water: 260 },
  }
  let season = opts.season ?? 0
  let stones = opts.stones ?? 5000
  const items = new Map<string, number>(Object.entries(opts.items ?? {}))
  const currencies = new Map<string, number>()
  const beasts = new Set<string>()
  const knownTechniques = new Set<string>(opts.knownTechniques ?? [])
  const knownArts = new Set<string>(opts.knownArts ?? [])
  const battlesStarted: string[] = []
  let battleOutcome: BattleOutcome = opts.battleOutcome ?? "victory"
  let blockedReason: string | null = opts.blockedReason ?? null
  let totalExp = 0
  let changedCount = 0
  const events: { readonly type: string; readonly payload: unknown }[] = []

  bus.subscribeAll((type, payload) => {
    if (type.startsWith("sect.")) {
      events.push({ type, payload })
    }
  })

  const blockerQuery = defineQuery<"test.blocker", void, { readonly reason: string } | null>("test.blocker")
  const contextQuery = defineQuery<"test.context", void, SectContext>("test.context")
  const seasonQuery = defineQuery<"test.season", void, number>("test.season")
  const spendStonesCmd = defineCommand<"test.spend_stones", number, boolean>("test.spend_stones")
  const addStonesCmd = defineCommand<"test.add_stones", number, void>("test.add_stones")
  const addExpCmd = defineCommand<"test.add_exp", number, readonly { readonly type: string; readonly amount?: number }[]>("test.add_exp")
  const addItemCmd = defineCommand<"test.add_item", { readonly itemId: string; readonly amount: number }, void>("test.add_item")
  const consumeItemCmd = defineCommand<"test.consume_item", { readonly itemId: string; readonly amount: number }, boolean>("test.consume_item")
  const addCurrencyCmd = defineCommand<"test.add_currency", { readonly currencyId: string; readonly amount: number }, void>("test.add_currency")
  const learnTechCmd = defineCommand<"test.learn_tech", string, { readonly alreadyKnown: boolean }>("test.learn_tech")
  const learnArtCmd = defineCommand<"test.learn_art", string, { readonly alreadyKnown: boolean }>("test.learn_art")
  const unlockBeastCmd = defineCommand<"test.unlock_beast", string, void>("test.unlock_beast")
  const startBattleCmd = defineCommand<"test.start_battle", string, BattleReport>("test.start_battle")

  bus.registerQuery(blockerQuery, () => (blockedReason ? { reason: blockedReason } : null))
  bus.registerQuery(contextQuery, () => context)
  bus.registerQuery(seasonQuery, () => season)
  bus.registerCommand(spendStonesCmd, (amount) => {
    if (stones < amount) return false
    stones -= amount
    return true
  })
  bus.registerCommand(addStonesCmd, (amount) => {
    stones += amount
  })
  bus.registerCommand(addExpCmd, (amount) => {
    totalExp += amount
    return [{ type: "cultivation.gained", amount }]
  })
  bus.registerCommand(addItemCmd, ({ itemId, amount }) => {
    items.set(itemId, (items.get(itemId) ?? 0) + amount)
  })
  bus.registerCommand(consumeItemCmd, ({ itemId, amount }) => {
    const cur = items.get(itemId) ?? 0
    if (cur < amount) return false
    if (cur === amount) items.delete(itemId)
    else items.set(itemId, cur - amount)
    return true
  })
  bus.registerCommand(addCurrencyCmd, ({ currencyId, amount }) => {
    currencies.set(currencyId, (currencies.get(currencyId) ?? 0) + amount)
  })
  bus.registerCommand(learnTechCmd, (id) => {
    const alreadyKnown = knownTechniques.has(id)
    knownTechniques.add(id)
    return { alreadyKnown }
  })
  bus.registerCommand(learnArtCmd, (id) => {
    const alreadyKnown = knownArts.has(id)
    knownArts.add(id)
    return { alreadyKnown }
  })
  bus.registerCommand(unlockBeastCmd, (id) => {
    beasts.add(id)
  })
  bus.registerCommand(startBattleCmd, (enemyId) => {
    battlesStarted.push(enemyId)
    return {
      participants: { player: "玩家", enemy: enemyId },
      outcome: battleOutcome,
      actions: 5,
      elapsed: 100,
      player: { hp: battleOutcome === "victory" ? 100 : 0, qi: 50, shield: 0 },
      enemy: { hp: battleOutcome === "victory" ? 0 : 100, qi: 50, shield: 0 },
      facts: [],
    }
  })

  const module = new SectModule({
    blocker: runQuery(blockerQuery, undefined),
    getContext: runQuery(contextQuery, undefined),
    getCurrentSeason: runQuery(seasonQuery, undefined),
    spendStones: (amount) => issueCommand(spendStonesCmd, amount),
    addStones: (amount) => issueCommand(addStonesCmd, amount),
    addExp: (amount) => issueCommand(addExpCmd, amount),
    addItem: (itemId, amount) => issueCommand(addItemCmd, { itemId, amount }),
    consumeItem: (itemId, amount) => issueCommand(consumeItemCmd, { itemId, amount }),
    addCurrency: (currencyId, amount) => issueCommand(addCurrencyCmd, { currencyId, amount }),
    learnTechnique: (id) => issueCommand(learnTechCmd, id),
    learnArt: (id) => issueCommand(learnArtCmd, id),
    unlockBeast: (id) => issueCommand(unlockBeastCmd, id),
    startBattle: (id) => issueCommand(startBattleCmd, id),
    changed: () => {
      changedCount += 1
    },
  })
  module.register(bus)
  bus.dispatchCommand(issueCommand(sectInitialize, undefined))

  return {
    bus,
    module,
    events,
    items,
    currencies,
    beasts,
    knownTechniques,
    knownArts,
    battlesStarted,
    getState: () => bus.executeQuery(runQuery(sectStateQuery, undefined)),
    getLoadout: () => bus.executeQuery(runQuery(sectLoadoutQuery, undefined)),
    getStones: () => stones,
    getTotalExp: () => totalExp,
    getChangedCount: () => changedCount,
    setContext: (next: SectContext) => {
      context = next
    },
    setSeason: (next: number) => {
      season = next
    },
    setBattleOutcome: (next: BattleOutcome) => {
      battleOutcome = next
    },
    setBlockedReason: (next: string | null) => {
      blockedReason = next
    },
    setStones: (next: number) => {
      stones = next
    },
  }
}

describe("SectModule 八大宗门系统", () => {
  it("生产配置完整性：8 宗、6 职阶、24 守关者、24 任务、32 宝库与 32 典籍全部真实有效", () => {
    expect(validateSectConfig(SECT_CONFIG)).toEqual([])
    const cfg = querySectConfig()
    expect(cfg.sects.map((s) => s.id)).toEqual([...SECT_IDS])
    expect(cfg.sects).toHaveLength(8)
    expect(SECT_RANKS).toHaveLength(6)
    expect(Object.keys(querySectGuardianFighters())).toHaveLength(24)
    expect(cfg.missions).toHaveLength(24)
    expect(cfg.treasury).toHaveLength(32)
    expect(cfg.scriptures).toHaveLength(32)

    // 每位守关者均具有鲜明五行属强、属抗与弱点（负抗性）
    for (const fighter of Object.values(cfg.guardians)) {
      const s = fighter.stats
      const boosts = [s.woodBoost, s.fireBoost, s.earthBoost, s.metalBoost, s.waterBoost]
      const resists = [s.woodResist, s.fireResist, s.earthResist, s.metalResist, s.waterResist]
      expect(boosts.some((v) => v > 0)).toBe(true)
      expect(resists.some((v) => v > 0)).toBe(true)
      expect(resists.some((v) => v < 0)).toBe(true)
    }

    // 显式核对所有典籍 ID 与背包物品 ID
    const inventoryMap = new Map(queryInventoryTable().items.map((item) => [item.id, item]))
    const techIds = new Set(queryTechniqueTable().techniques.map((t) => t.id))
    const artIds = new Set(queryMartialArts().map((a) => a.id))

    for (const scripture of cfg.scriptures) {
      if (scripture.kind === "technique") {
        expect(techIds.has(scripture.targetId)).toBe(true)
      } else {
        expect(artIds.has(scripture.targetId)).toBe(true)
      }
    }
    for (const listing of cfg.treasury) {
      if (listing.category === "material" || listing.category === "consumable" || listing.category === "equipment") {
        expect(inventoryMap.get(listing.targetId)?.category).toBe(listing.category)
      }
    }
    for (const mission of cfg.missions) {
      if (mission.kind === "alchemy") {
        expect(inventoryMap.has(mission.requiredItemId!)).toBe(true)
      }
    }
  })

  it("架构与导入方向门禁检查通过", () => {
    const repoRoot = resolve(import.meta.dirname, "../../..")
    const files = [
      "src/modules/sect/StateSchema.ts",
      "src/modules/sect/Command.ts",
      "src/modules/sect/Events.ts",
      "src/modules/sect/Query.ts",
      "src/modules/sect/Module.ts",
      "src/modules/sect/validateSectConfig.ts",
      "src/modules/sect/index.ts",
      "src/data/module/sect/index.ts",
      "src/ui/components/SectPanel.tsx",
    ]
    const layoutViolations = inspectSourceLayout(files.filter((f) => f.startsWith("src/modules/sect/")))
    expect(layoutViolations).toEqual([])
    for (const file of files) {
      const content = readFileSync(resolve(repoRoot, file), "utf8")
      expect(inspectSourceText(file, content)).toEqual([])
    }
  })

  it("八大宗门拜入门槛：境界、声望（紫霄≥20 / 血煞≤10）与五行亲和校验正确", () => {
    // 凡人无法拜入任何宗门
    const mortal = createSectHarness({ context: { realmIndex: 0, reputation: 25, affinity: { wood: 300, fire: 300, earth: 300, metal: 300, water: 300 } } })
    for (const sectId of SECT_IDS) {
      expect(() => mortal.bus.dispatchCommand(issueCommand(sectJoin, { sectId }))).toThrow()
    }

    // 紫霄天机观：声望 19 被拒，声望 20 通过
    const zixiao = createSectHarness({ context: { realmIndex: 3, reputation: 19 } })
    expect(() => zixiao.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "紫霄天机观" }))).toThrow(/声望/)
    zixiao.setContext({ realmIndex: 3, reputation: 20 })
    zixiao.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "紫霄天机观" }))
    expect(zixiao.getState().currentSectId).toBe("紫霄天机观")

    // 血煞修罗殿：声望 11 被拒，声望 10 通过
    const xuesha = createSectHarness({ context: { realmIndex: 2, reputation: 11 } })
    expect(() => xuesha.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "血煞修罗殿" }))).toThrow(/声望/)
    xuesha.setContext({ realmIndex: 2, reputation: 10 })
    xuesha.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "血煞修罗殿" }))
    expect(xuesha.getState().currentSectId).toBe("血煞修罗殿")

    // 亲和门派检查与万象天工宗无亲和限制
    const lowAffinity = createSectHarness({ context: { realmIndex: 2, reputation: 0, affinity: { metal: 120, wood: 120, fire: 120, water: 120, earth: 120 } } })
    expect(() => lowAffinity.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "太虚剑宗" }))).toThrow(/金行亲和/)
    expect(() => lowAffinity.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "青木长生谷" }))).toThrow(/木行亲和/)
    expect(() => lowAffinity.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "离火焚天宫" }))).toThrow(/火行亲和/)
    expect(() => lowAffinity.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "玄冥北溟阁" }))).toThrow(/水行亲和/)
    expect(() => lowAffinity.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "厚土镇岳门" }))).toThrow(/土行亲和/)
    lowAffinity.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "万象天工宗" }))
    expect(lowAffinity.getState().currentSectId).toBe("万象天工宗")

    // 全八宗均可顺利拜入并退出
    for (const sectId of SECT_IDS) {
      const h = createSectHarness({ context: { realmIndex: 16, reputation: sectId === "紫霄天机观" ? 30 : 0, affinity: { wood: 250, fire: 250, earth: 250, metal: 250, water: 250 } } })
      h.bus.dispatchCommand(issueCommand(sectJoin, { sectId }))
      expect(h.getState().currentSectId).toBe(sectId)
      expect(h.getLoadout().sectName).toBe(sectId)
      expect(h.getLoadout().rankName).toBe("外门弟子")
    }
  })

  it("退出与改投重置职阶/贡献/冷却，但保留已兑换的唯一珍宝记录", () => {
    const h = createSectHarness({ season: 2 })
    h.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "太虚剑宗" }))
    h.bus.dispatchCommand(issueCommand(sectAddContribution, { amount: 2500 }))
    // 升到执事长老所需职阶测试直接走 restore 快捷设置高职阶
    h.module.restore({
      ...h.getState(),
      rankIndex: 3,
      contribution: 2000,
    })
    h.bus.dispatchCommand(issueCommand(sectExecuteMission, { missionId: "巡护山门" }))
    h.bus.dispatchCommand(issueCommand(sectBuyTreasury, { listingId: "太虚·太虚古剑" }))
    expect(h.getState().purchasedOnceIds).toEqual(["太虚·太虚古剑"])
    expect(h.getState().missionCooldowns["巡护山门"]).toBe(3)

    // 未退出前禁止再拜他宗
    expect(() => h.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "青木长生谷" }))).toThrow(/退出/)

    h.bus.dispatchCommand(issueCommand(sectLeave, undefined))
    const left = h.getState()
    expect(left.currentSectId).toBeNull()
    expect(left.rankIndex).toBe(0)
    expect(left.contribution).toBe(0)
    expect(left.totalEarnedContribution).toBe(0)
    expect(left.joinedSeason).toBeNull()
    expect(left.missionCooldowns).toEqual({})
    expect(left.purchasedOnceIds).toEqual(["太虚·太虚古剑"])

    // 重入太虚剑宗仍不能再次兑换一次性镇派至宝
    h.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "太虚剑宗" }))
    h.module.restore({ ...h.getState(), rankIndex: 3, contribution: 2000 })
    expect(() => h.bus.dispatchCommand(issueCommand(sectBuyTreasury, { listingId: "太虚·太虚古剑" }))).toThrow(/唯一珍宝/)
  })

  it("完整覆盖 6 大职阶晋升与 3 场守关试炼（胜利晋升扣贡献、战败/平局不晋升不扣贡献）", () => {
    const h = createSectHarness()
    h.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "太虚剑宗" }))
    h.bus.dispatchCommand(issueCommand(sectAddContribution, { amount: 10000 }))

    // 0 -> 1 直接晋升
    const p1 = h.bus.dispatchCommand(issueCommand(sectPromote, undefined))
    expect(p1).toEqual({ status: "promoted", targetRankIndex: 1, targetRankName: "内门弟子" })
    expect(h.getState().rankIndex).toBe(1)
    expect(h.getState().contribution).toBe(9880)

    // 1 -> 2 守关试炼：先测战败不扣贡献也不晋升，且战报未结算时禁止退宗/兑换
    h.setBattleOutcome("defeat")
    const p2FailStart = h.bus.dispatchCommand(issueCommand(sectPromote, undefined))
    expect(p2FailStart.status).toBe("battle_started")
    expect(p2FailStart.guardianId).toBe("太虚剑宗·试剑执事")
    expect(() => h.bus.dispatchCommand(issueCommand(sectLeave, undefined))).toThrow(/未结算/)
    expect(() => h.bus.dispatchCommand(issueCommand(sectBuyTreasury, { listingId: "宝库·点灵石" }))).toThrow(/未结算/)
    const p2FailSettle = h.bus.dispatchCommand(issueCommand(sectSettlePending, undefined))
    expect(p2FailSettle?.succeeded).toBe(false)
    expect(h.getState().rankIndex).toBe(1)
    expect(h.getState().contribution).toBe(9880)

    // 1 -> 2 平局同样不晋升
    h.setBattleOutcome("draw")
    h.bus.dispatchCommand(issueCommand(sectPromote, undefined))
    expect(h.bus.dispatchCommand(issueCommand(sectSettlePending, undefined))?.succeeded).toBe(false)
    expect(h.getState().rankIndex).toBe(1)

    // 1 -> 2 胜利晋升真传弟子
    h.setBattleOutcome("victory")
    h.bus.dispatchCommand(issueCommand(sectPromote, undefined))
    const p2Win = h.bus.dispatchCommand(issueCommand(sectSettlePending, undefined))
    expect(p2Win?.succeeded).toBe(true)
    expect(h.getState().rankIndex).toBe(2)
    expect(h.getLoadout().rankName).toBe("真传弟子")
    expect(h.getLoadout().shields.length).toBeGreaterThan(0)
    expect(h.getState().contribution).toBe(9530)

    // 2 -> 3 直接晋升执事长老
    expect(h.bus.dispatchCommand(issueCommand(sectPromote, undefined)).status).toBe("promoted")
    expect(h.getState().rankIndex).toBe(3)
    expect(h.getState().contribution).toBe(8730)

    // 3 -> 4 试炼晋升护法峰主
    const p4 = h.bus.dispatchCommand(issueCommand(sectPromote, undefined))
    expect(p4.guardianId).toBe("太虚剑宗·断虹峰主")
    h.bus.dispatchCommand(issueCommand(sectSettlePending, undefined))
    expect(h.getState().rankIndex).toBe(4)
    expect(h.getState().contribution).toBe(6930)

    // 4 -> 5 试炼晋升太上长老
    const p5 = h.bus.dispatchCommand(issueCommand(sectPromote, undefined))
    expect(p5.guardianId).toBe("太虚剑宗·太虚老祖")
    h.bus.dispatchCommand(issueCommand(sectSettlePending, undefined))
    expect(h.getState().rankIndex).toBe(5)
    expect(h.getLoadout().rankName).toBe("太上长老")
    expect(h.getState().contribution).toBe(3330)

    // 已至最高职阶拒绝再升
    expect(() => h.bus.dispatchCommand(issueCommand(sectPromote, undefined))).toThrow(/太上长老/)
  })

  it("全部 24 项宗门任务可执行并正确处理消耗、悬赏战果与季节冷却", () => {
    const cfg = querySectConfig()
    const baseItems: Record<string, number> = {
      妖兽皮毛: 10,
      下品妖核: 10,
      百年灵芝: 10,
      筑基妖丹: 10,
      千年雪莲: 10,
      金丹妖髓: 10,
      万年龙血草: 10,
      元婴妖魄: 10,
    }

    for (const mission of cfg.missions) {
      const targetSect = mission.sectId ?? "太虚剑宗"
      const h = createSectHarness({
        context: { realmIndex: 16, reputation: targetSect === "紫霄天机观" ? 30 : 0, affinity: { wood: 260, fire: 260, earth: 260, metal: 260, water: 260 } },
        stones: 2000,
        items: baseItems,
      })
      h.bus.dispatchCommand(issueCommand(sectJoin, { sectId: targetSect }))
      h.module.restore({ ...h.getState(), rankIndex: mission.minRankIndex })

      const res = h.bus.dispatchCommand(issueCommand(sectExecuteMission, { missionId: mission.id }))
      if (mission.kind === "bounty") {
        expect(res.status).toBe("battle_started")
        expect(h.battlesStarted).toEqual([mission.enemyId])
        const settled = h.bus.dispatchCommand(issueCommand(sectSettlePending, undefined))
        expect(settled?.succeeded).toBe(true)
      } else {
        expect(res.status).toBe("completed")
      }
      expect(h.getState().contribution).toBe(mission.contributionReward)
      expect(h.getTotalExp()).toBe(mission.expReward)

      // 冷却生效
      if (mission.cooldownSeasons > 0) {
        expect(() => h.bus.dispatchCommand(issueCommand(sectExecuteMission, { missionId: mission.id }))).toThrow(/冷却/)
        h.setSeason(mission.cooldownSeasons)
        if (mission.kind !== "bounty") {
          expect(h.bus.dispatchCommand(issueCommand(sectExecuteMission, { missionId: mission.id })).status).toBe("completed")
        }
      }
    }

    // 材料与灵石不足拒绝执行，且悬赏战败不进冷却不给奖励
    const lack = createSectHarness({ stones: 10, items: {} })
    lack.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "太虚剑宗" }))
    expect(() => lack.bus.dispatchCommand(issueCommand(sectExecuteMission, { missionId: "上交妖兽皮毛" }))).toThrow(/材料不足/)
    expect(() => lack.bus.dispatchCommand(issueCommand(sectExecuteMission, { missionId: "捐献外门灵石" }))).toThrow(/灵石不足/)
    lack.module.restore({ ...lack.getState(), rankIndex: 1 })
    lack.setBattleOutcome("defeat")
    lack.bus.dispatchCommand(issueCommand(sectExecuteMission, { missionId: "太虚·问剑试锋" }))
    expect(lack.bus.dispatchCommand(issueCommand(sectSettlePending, undefined))?.succeeded).toBe(false)
    expect(lack.getState().contribution).toBe(0)
    expect(lack.getState().missionCooldowns["太虚·问剑试锋"]).toBeUndefined()
  })

  it("全部 32 件宗门宝库物资与 32 卷藏经阁典籍兑换与幂等校验", () => {
    const cfg = querySectConfig()
    for (const listing of cfg.treasury) {
      const targetSect = listing.sectId ?? "万象天工宗"
      const h = createSectHarness({
        context: { realmIndex: 16, reputation: targetSect === "紫霄天机观" ? 30 : 0, affinity: { wood: 260, fire: 260, earth: 260, metal: 260, water: 260 } },
      })
      h.bus.dispatchCommand(issueCommand(sectJoin, { sectId: targetSect }))
      h.module.restore({ ...h.getState(), rankIndex: 5, contribution: 5000 })

      const purchased = h.bus.dispatchCommand(issueCommand(sectBuyTreasury, { listingId: listing.id }))
      expect(purchased.contributionSpent).toBe(listing.costContribution)
      expect(h.getState().contribution).toBe(5000 - listing.costContribution)

      if (listing.category === "currency") {
        expect(h.currencies.get(listing.targetId)).toBe(listing.amount)
      } else if (listing.category === "beast_token") {
        expect(h.beasts.has(listing.targetId)).toBe(true)
      } else {
        expect(h.items.get(listing.targetId)).toBe(listing.amount)
      }

      if (listing.once) {
        expect(() => h.bus.dispatchCommand(issueCommand(sectBuyTreasury, { listingId: listing.id }))).toThrow(/唯一珍宝/)
      }
    }

    for (const scripture of cfg.scriptures) {
      const h = createSectHarness({
        context: { realmIndex: 16, reputation: scripture.sectId === "紫霄天机观" ? 30 : 0, affinity: { wood: 260, fire: 260, earth: 260, metal: 260, water: 260 } },
      })
      h.bus.dispatchCommand(issueCommand(sectJoin, { sectId: scripture.sectId }))
      h.module.restore({ ...h.getState(), rankIndex: 5, contribution: 5000 })

      const first = h.bus.dispatchCommand(issueCommand(sectLearnScripture, { listingId: scripture.id }))
      expect(first.alreadyKnown).toBe(false)
      expect(first.contributionSpent).toBe(scripture.costContribution)
      if (scripture.kind === "technique") expect(h.knownTechniques.has(scripture.targetId)).toBe(true)
      else expect(h.knownArts.has(scripture.targetId)).toBe(true)

      // 已掌握重复参悟幂等且不扣贡献
      const second = h.bus.dispatchCommand(issueCommand(sectLearnScripture, { listingId: scripture.id }))
      expect(second.alreadyKnown).toBe(true)
      expect(second.contributionSpent).toBe(0)
      expect(h.getState().contribution).toBe(5000 - scripture.costContribution)
    }

    // 跨宗门藏经阁拒绝
    const cross = createSectHarness()
    cross.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "太虚剑宗" }))
    cross.module.restore({ ...cross.getState(), rankIndex: 5, contribution: 5000 })
    expect(() => cross.bus.dispatchCommand(issueCommand(sectLearnScripture, { listingId: "藏经·百草长生经" }))).toThrow(/青木长生谷/)
  })

  it("季俸发放（零 RNG）、状态深冻结隔离与存档恢复一致性", () => {
    const h = createSectHarness({ stones: 100 })
    // 未入宗不发放
    expect(h.bus.dispatchCommand(issueCommand(sectAdvanceSeason, undefined))).toEqual({
      paid: false,
      stonesGained: 0,
      contributionGained: 0,
    })

    h.bus.dispatchCommand(issueCommand(sectJoin, { sectId: "万象天工宗" }))
    const stipend = h.bus.dispatchCommand(issueCommand(sectAdvanceSeason, undefined))
    expect(stipend).toEqual({ paid: true, stonesGained: 27, contributionGained: 17 })
    expect(h.getStones()).toBe(127)
    expect(h.getState().contribution).toBe(17)
    expect(h.getChangedCount()).toBeGreaterThanOrEqual(3)

    // 深冻结与恢复隔离
    const snapshot = h.getState()
    expect(Object.isFrozen(snapshot)).toBe(true)
    expect(Object.isFrozen(snapshot.missionCooldowns)).toBe(true)
    expect(Object.isFrozen(snapshot.purchasedOnceIds)).toBe(true)

    const cloned: SectState = structuredClone(snapshot)
    const isolated = isolateSectState(cloned)
    expect(isolated).toEqual(snapshot)
    expect(Object.isFrozen(isolated)).toBe(true)
    expect(() => isolateSectState({ ...createEmptySectState(), currentSectId: null, rankIndex: 2 })).toThrow()
    expect(() => isolateSectState({ ...createEmptySectState(), contribution: -1 })).toThrow()
  })
})
