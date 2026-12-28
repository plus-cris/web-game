import { describe, expect, it } from "vitest"
import {
  CoreBus,
  defineCommand,
  defineQuery,
  issueCommand,
  runQuery,
} from "../../core/index.ts"
import { queryInventoryTable } from "../inventory/index.ts"
import { SANCTUARY_CONFIG } from "../../data/module/sanctuary/index.ts"
import {
  BATTLE_ELEMENT_LIST,
  computeBeastLoadout,
  computeNatalLoadout,
  createEmptySanctuaryState,
  FORGING_CURRENCY_IDS,
  isolateSanctuaryState,
  NATAL_TREASURE_FORMS,
  NATAL_TREASURE_MAX_RANK,
  NATAL_TREASURE_RANK_LABELS,
  querySanctuaryConfig,
  SANCTUARY_FACILITY_IDS,
  SANCTUARY_FACILITY_MAX_LEVEL,
  sanctuaryAdvanceSeason,
  sanctuaryCondenseNatal,
  sanctuaryDeployBeast,
  sanctuaryFeedBeast,
  sanctuaryInitialize,
  sanctuaryLoadoutQuery,
  SanctuaryModule,
  sanctuaryStateQuery,
  sanctuaryTemperNatal,
  sanctuaryUnlockBeast,
  sanctuaryUpgradeFacility,
  SPIRIT_BEAST_IDS,
  SPIRIT_BEAST_MAX_LEVEL,
  SPIRIT_BEAST_STAGE_LABELS,
  validateSanctuaryConfig,
} from "./index.ts"
import type { SanctuaryCurrencyId, SanctuaryState } from "./index.ts"

interface TestHarness {
  readonly bus: CoreBus
  readonly module: SanctuaryModule
  readonly ledger: {
    realmIndex: number
    stones: number
    items: Record<string, number>
    currencies: Record<string, number>
    expAdded: number
    blockedReason: string | null
    changedCount: number
  }
  readonly events: { readonly type: string; readonly payload: unknown }[]
}

function createHarness(init?: {
  realmIndex?: number
  stones?: number
  items?: Record<string, number>
  restore?: SanctuaryState
}): TestHarness {
  const ledger = {
    realmIndex: init?.realmIndex ?? 0,
    stones: init?.stones ?? 0,
    items: { ...(init?.items ?? {}) },
    currencies: {} as Record<string, number>,
    expAdded: 0,
    blockedReason: null as string | null,
    changedCount: 0,
  }

  const blockerQuery = defineQuery<"test.blocker", void, { readonly reason: string } | null>(
    "test.blocker",
  )
  const realmQuery = defineQuery<"test.realm", void, number>("test.realm")
  const stonesQuery = defineQuery<"test.stones", void, number>("test.stones")
  const itemCountQuery = defineQuery<"test.item_count", string, number>("test.item_count")
  const spendStonesCmd = defineCommand<"test.spend_stones", number, void>("test.spend_stones")
  const consumeItemCmd = defineCommand<
    "test.consume_item",
    { readonly itemId: string; readonly amount: number },
    void
  >("test.consume_item")
  const addItemCmd = defineCommand<
    "test.add_item",
    { readonly itemId: string; readonly amount: number },
    void
  >("test.add_item")
  const addCurrencyCmd = defineCommand<
    "test.add_currency",
    { readonly currency: SanctuaryCurrencyId; readonly amount: number },
    void
  >("test.add_currency")
  const addExpCmd = defineCommand<
    "test.add_exp",
    number,
    readonly { readonly type: string; readonly amount: number }[]
  >("test.add_exp")
  const changedCmd = defineCommand<"test.changed", void, void>("test.changed")

  const bus = new CoreBus()
  bus.registerQuery(blockerQuery, () =>
    ledger.blockedReason ? { reason: ledger.blockedReason } : null,
  )
  bus.registerQuery(realmQuery, () => ledger.realmIndex)
  bus.registerQuery(stonesQuery, () => ledger.stones)
  bus.registerQuery(itemCountQuery, (itemId) => ledger.items[itemId] ?? 0)
  bus.registerCommand(spendStonesCmd, (amount) => {
    if (ledger.stones < amount) throw new RangeError("测试灵石不足")
    ledger.stones -= amount
  })
  bus.registerCommand(consumeItemCmd, ({ itemId, amount }) => {
    const owned = ledger.items[itemId] ?? 0
    if (owned < amount) throw new RangeError(`测试材料不足：${itemId}`)
    ledger.items[itemId] = owned - amount
  })
  bus.registerCommand(addItemCmd, ({ itemId, amount }) => {
    ledger.items[itemId] = (ledger.items[itemId] ?? 0) + amount
  })
  bus.registerCommand(addCurrencyCmd, ({ currency, amount }) => {
    ledger.currencies[currency] = (ledger.currencies[currency] ?? 0) + amount
  })
  bus.registerCommand(addExpCmd, (amount) => {
    ledger.expAdded += amount
    return [{ type: "cultivation.gained", amount }]
  })
  bus.registerCommand(changedCmd, () => {
    ledger.changedCount += 1
  })

  const module = new SanctuaryModule({
    blocker: runQuery(blockerQuery, undefined),
    getRealmIndex: runQuery(realmQuery, undefined),
    getStones: runQuery(stonesQuery, undefined),
    getItemCount: (itemId) => runQuery(itemCountQuery, itemId),
    spendStones: (amount) => issueCommand(spendStonesCmd, amount),
    consumeItem: (itemId, amount) => issueCommand(consumeItemCmd, { itemId, amount }),
    addItem: (itemId, amount) => issueCommand(addItemCmd, { itemId, amount }),
    addCurrency: (currency, amount) => issueCommand(addCurrencyCmd, { currency, amount }),
    addExp: (amount) => issueCommand(addExpCmd, amount),
    changed: issueCommand(changedCmd, undefined),
  })
  module.register(bus)

  if (init?.restore) {
    module.restore(init.restore)
  } else {
    bus.dispatchCommand(issueCommand(sanctuaryInitialize, undefined))
  }

  const events: { readonly type: string; readonly payload: unknown }[] = []
  bus.subscribeAll((type, payload) => {
    events.push({ type, payload })
  })

  return { bus, module, ledger, events }
}

function richMaterials(count = 200): Record<string, number> {
  const table = queryInventoryTable()
  const items: Record<string, number> = {}
  for (const item of table.items) {
    if (item.category === "material") items[item.id] = count
  }
  return items
}

describe("SanctuaryModule 洞府 / 灵兽 / 本命法宝系统", () => {
  it("生产配置通过完整校验，且所有消耗与产出材料均存在于行囊表", () => {
    const config = querySanctuaryConfig()
    expect(config).toBe(SANCTUARY_CONFIG)
    expect(validateSanctuaryConfig(config)).toEqual([])

    const realMaterials = new Set(
      queryInventoryTable()
        .items.filter((item) => item.category === "material")
        .map((item) => item.id),
    )

    expect(config.facilities).toHaveLength(4)
    expect(config.facilities.map((f) => f.id)).toEqual([...SANCTUARY_FACILITY_IDS])
    for (const facility of config.facilities) {
      expect(facility.levels).toHaveLength(SANCTUARY_FACILITY_MAX_LEVEL)
      for (const lvl of facility.levels) {
        for (const mat of lvl.cost.materials) {
          expect(realMaterials.has(mat.itemId)).toBe(true)
        }
        for (const yieldItem of lvl.annualItems) {
          expect(realMaterials.has(yieldItem.itemId)).toBe(true)
        }
        for (const yieldCurr of lvl.annualCurrencies) {
          expect((FORGING_CURRENCY_IDS as readonly string[]).includes(yieldCurr.currency)).toBe(true)
        }
      }
    }

    expect(config.beasts).toHaveLength(15)
    expect(config.beasts.map((b) => b.id)).toEqual([...SPIRIT_BEAST_IDS])
    const moveIds = new Set<string>()
    for (const el of BATTLE_ELEMENT_LIST) {
      const sameEl = config.beasts.filter((b) => b.element === el)
      expect(sameEl).toHaveLength(3)
      // 同系三只灵兽不得数值同质化（基础修饰首键组合必须各不相同）
      const profiles = sameEl.map((b) =>
        b.baseModifiers.map((m) => `${m.stat}:${m.value}`).join("|"),
      )
      expect(new Set(profiles).size).toBe(3)
    }
    for (const beast of config.beasts) {
      expect(beast.move.artKind).toBe("attributed")
      expect(beast.move.element).toBe(beast.element)
      expect(moveIds.has(beast.move.id)).toBe(false)
      moveIds.add(beast.move.id)
      for (const mat of beast.tameCost.materials) {
        expect(realMaterials.has(mat.itemId)).toBe(true)
      }
      for (const feedCost of beast.feedCosts) {
        for (const mat of feedCost.materials) {
          expect(realMaterials.has(mat.itemId)).toBe(true)
        }
      }
    }

    expect(config.natalForms).toHaveLength(8)
    expect(config.natalForms.map((f) => f.form)).toEqual([...NATAL_TREASURE_FORMS])
    const ultimateIds = new Set<string>()
    for (const form of config.natalForms) {
      expect(ultimateIds.has(form.ultimateMove.id)).toBe(false)
      ultimateIds.add(form.ultimateMove.id)
      expect(form.ultimateMove.artKind).toBe("attributed")
    }
    for (const mat of config.natalCondenseCost.materials) {
      expect(realMaterials.has(mat.itemId)).toBe(true)
    }
    for (const temperCost of config.natalTemperCosts) {
      for (const mat of temperCost.materials) {
        expect(realMaterials.has(mat.itemId)).toBe(true)
      }
    }
  })

  it("未初始化与重复初始化会被严格拒绝", () => {
    const bus = new CoreBus()
    const mod = new SanctuaryModule()
    mod.register(bus)

    expect(() => bus.executeQuery(runQuery(sanctuaryStateQuery, undefined))).toThrow(RangeError)
    bus.dispatchCommand(issueCommand(sanctuaryInitialize, undefined))
    expect(() => bus.dispatchCommand(issueCommand(sanctuaryInitialize, undefined))).toThrow(RangeError)
  })

  it("校验器能捕获非法材料引用与重复招式 ID", () => {
    const badMaterial = {
      ...SANCTUARY_CONFIG,
      facilities: SANCTUARY_CONFIG.facilities.map((facility, fi) =>
        fi === 0
          ? {
              ...facility,
              levels: facility.levels.map((level, li) =>
                li === 0
                  ? {
                      ...level,
                      cost: {
                        ...level.cost,
                        materials: [{ itemId: "不存在的仙草", count: 1 }],
                      },
                    }
                  : level,
              ),
            }
          : facility,
      ),
    }
    expect(validateSanctuaryConfig(badMaterial).some((e) => e.includes("不存在的仙草"))).toBe(true)

    const dupMove = {
      ...SANCTUARY_CONFIG,
      beasts: SANCTUARY_CONFIG.beasts.map((beast, bi) =>
        bi === 1
          ? {
              ...beast,
              move: {
                ...beast.move,
                id: SANCTUARY_CONFIG.beasts[0]!.move.id,
              },
            }
          : beast,
      ),
    }
    expect(validateSanctuaryConfig(dupMove).some((e) => e.includes("招式 id 重复"))).toBe(true)
  })

  it("四大设施可从 0 级逐级升至 5 级，扣费准确且拒绝越界与资源不足", () => {
    const h = createHarness({ stones: 50, items: richMaterials(50) })
    // 聚灵阵 1 级需要 60 灵石，当前只有 50
    expect(() =>
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "聚灵阵" })),
    ).toThrow(/灵石不足/)
    // 材料与灵石均未被扣除
    expect(h.ledger.stones).toBe(50)
    expect(h.ledger.items["下品妖核"]).toBe(50)

    h.ledger.stones = 100000
    for (const facilityId of SANCTUARY_FACILITY_IDS) {
      for (let expected = 1; expected <= 5; expected++) {
        const res = h.bus.dispatchCommand(
          issueCommand(sanctuaryUpgradeFacility, { facilityId }),
        )
        expect(res).toEqual({
          facilityId,
          previousLevel: expected - 1,
          level: expected,
        })
      }
      expect(() =>
        h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId })),
      ).toThrow(/最高等级/)
    }

    const loadout = h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
    expect(loadout.modifiers.length).toBeGreaterThan(10)
    expect(loadout.shields.map((s) => s.id)).toEqual(["护山结界·五重"])
    expect(h.ledger.changedCount).toBe(20)
    expect(h.events.filter((e) => e.type === "sanctuary.facility_upgraded")).toHaveLength(20)
  })

  it("灵兽支持免费与付费收服、出战切换、喂养升至 12 级并在 4/7/10 级触发进化", () => {
    const h = createHarness({ stones: 50000, items: richMaterials(100) })

    // 免费收服不扣除任何资源
    const stonesBefore = h.ledger.stones
    const matsBefore = h.ledger.items["妖兽皮毛"]
    const unlockFree = h.bus.dispatchCommand(
      issueCommand(sanctuaryUnlockBeast, { beastId: "青鸾灵雀", free: true }),
    )
    expect(unlockFree).toEqual({ beastId: "青鸾灵雀", free: true })
    expect(h.ledger.stones).toBe(stonesBefore)
    expect(h.ledger.items["妖兽皮毛"]).toBe(matsBefore)

    // 重复收服拒绝
    expect(() =>
      h.bus.dispatchCommand(issueCommand(sanctuaryUnlockBeast, { beastId: "青鸾灵雀", free: true })),
    ).toThrow(/已收服/)

    // 付费收服扣除灵石与材料
    const tigerDef = SANCTUARY_CONFIG.beasts.find((b) => b.id === "庚金白虎")!
    const unlockPaid = h.bus.dispatchCommand(
      issueCommand(sanctuaryUnlockBeast, { beastId: "庚金白虎" }),
    )
    expect(unlockPaid).toEqual({ beastId: "庚金白虎", free: false })
    expect(h.ledger.stones).toBe(stonesBefore - tigerDef.tameCost.stones)
    expect(h.ledger.items["下品妖核"]).toBe(100 - tigerDef.tameCost.materials[0]!.count)

    // 未收服灵兽无法出战
    expect(() =>
      h.bus.dispatchCommand(issueCommand(sanctuaryDeployBeast, { beastId: "九天朱雀" })),
    ).toThrow(/未收服/)

    // 部署青鸾灵雀
    h.bus.dispatchCommand(issueCommand(sanctuaryDeployBeast, { beastId: "青鸾灵雀" }))
    const initialLoadout = h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
    expect(initialLoadout.activeBeastName).toBe("青鸾灵雀")
    expect(initialLoadout.moves.map((m) => m.id)).toEqual(["青羽沐风"])
    const initialSpeed = initialLoadout.modifiers.find((m) => m.stat === "speed")?.value ?? 0

    // 喂养 1 -> 12 级，进化发生在 4 / 7 / 10 级
    const evolvedLevels: { level: number; stageLabel: string }[] = []
    for (let target = 2; target <= SPIRIT_BEAST_MAX_LEVEL; target++) {
      const feedRes = h.bus.dispatchCommand(
        issueCommand(sanctuaryFeedBeast, { beastId: "青鸾灵雀" }),
      )
      expect(feedRes.level).toBe(target)
      if (feedRes.evolved) {
        evolvedLevels.push({
          level: feedRes.level,
          stageLabel: SPIRIT_BEAST_STAGE_LABELS[feedRes.stageIndex]!,
        })
      }
    }
    expect(evolvedLevels).toEqual([
      { level: 4, stageLabel: "成长期" },
      { level: 7, stageLabel: "成熟期" },
      { level: 10, stageLabel: "化神真灵" },
    ])
    expect(h.events.filter((e) => e.type === "sanctuary.beast_evolved")).toHaveLength(3)

    // 满级拒绝继续喂养
    expect(() =>
      h.bus.dispatchCommand(issueCommand(sanctuaryFeedBeast, { beastId: "青鸾灵雀" })),
    ).toThrow(/满级/)

    const maxLoadout = h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
    const maxSpeed = maxLoadout.modifiers.find((m) => m.stat === "speed")?.value ?? 0
    expect(maxSpeed).toBeGreaterThan(initialSpeed * 3)

    // 召回后移除灵兽技能与加成
    h.bus.dispatchCommand(issueCommand(sanctuaryDeployBeast, { beastId: null }))
    const emptyLoadout = h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
    expect(emptyLoadout.activeBeastName).toBeNull()
    expect(emptyLoadout.moves).toEqual([])
    expect(emptyLoadout.shields).toEqual([])
  })

  it("本命法宝受筑基境界门槛约束，5 阶解锁本命神通并动态匹配五行，支持全部 8 种器型", () => {
    const h = createHarness({ realmIndex: 4, stones: 50000, items: richMaterials(100) })

    // 炼气大圆满（index 4）不可凝练
    expect(() =>
      h.bus.dispatchCommand(
        issueCommand(sanctuaryCondenseNatal, { form: "本命飞剑", element: "金" }),
      ),
    ).toThrow(/筑基/)

    // 筑基初期（index 5）成功凝练
    h.ledger.realmIndex = 5
    const condensed = h.bus.dispatchCommand(
      issueCommand(sanctuaryCondenseNatal, { form: "本命飞剑", element: "金" }),
    )
    expect(condensed.natalTreasure).toEqual({
      form: "本命飞剑",
      element: "金",
      name: "太白本命飞剑",
      rank: 1,
    })

    // 重复凝练被拒绝
    expect(() =>
      h.bus.dispatchCommand(
        issueCommand(sanctuaryCondenseNatal, { form: "乾坤宝鼎", element: "火" }),
      ),
    ).toThrow(/已凝练/)

    // 1..4 阶尚无本命神通
    let loadout = h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
    expect(loadout.moves).toHaveLength(0)
    expect(loadout.natalTreasureLabel).toBe("太白本命飞剑（初凝·1阶）")

    for (let rank = 2; rank <= 4; rank++) {
      const tempered = h.bus.dispatchCommand(issueCommand(sanctuaryTemperNatal, undefined))
      expect(tempered.natalTreasure.rank).toBe(rank)
      expect(tempered.unlockedUltimate).toBe(false)
      loadout = h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
      expect(loadout.moves).toHaveLength(0)
    }

    // 升至 5 阶（化神）解锁本命神通，且五行绑定为「金」
    const rank5 = h.bus.dispatchCommand(issueCommand(sanctuaryTemperNatal, undefined))
    expect(rank5.natalTreasure.rank).toBe(5)
    expect(rank5.unlockedUltimate).toBe(true)
    loadout = h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
    expect(loadout.natalTreasureLabel).toBe("太白本命飞剑（化神·5阶）")
    expect(loadout.moves).toHaveLength(1)
    expect(loadout.moves[0]!.element).toBe("金")
    expect(loadout.moves[0]!.name).toBe("本命·万剑归墟")

    // 继续淬炼至 9 阶（先天道宝）并拒绝超阶
    for (let rank = 6; rank <= NATAL_TREASURE_MAX_RANK; rank++) {
      const res = h.bus.dispatchCommand(issueCommand(sanctuaryTemperNatal, undefined))
      expect(res.natalTreasure.rank).toBe(rank)
      expect(res.unlockedUltimate).toBe(false)
    }
    loadout = h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))
    expect(loadout.natalTreasureLabel).toBe(`太白本命飞剑（${NATAL_TREASURE_RANK_LABELS[8]}·9阶）`)
    expect(() => h.bus.dispatchCommand(issueCommand(sanctuaryTemperNatal, undefined))).toThrow(/九阶巅峰/)

    // 验证全部 8 种器型在 5 阶均可计算本命神通与护盾且带动态五行
    for (const form of NATAL_TREASURE_FORMS) {
      const preview = computeNatalLoadout({ form, element: "火", name: `赤霄${form}`, rank: 5 })
      expect(preview.ultimateUnlocked).toBe(true)
      expect(preview.moves).toHaveLength(1)
      expect(preview.moves[0]!.element).toBe("火")
      expect(preview.shields).toHaveLength(1)
    }
  })

  it("周期产出纯确定性推进（无 RNG）：聚灵阵每季产修为，灵田与丹器室每 4 季产材料与锻造货币", () => {
    const h1 = createHarness({ stones: 50000, items: richMaterials(50) })
    const h2 = createHarness({ stones: 50000, items: richMaterials(50) })

    // 全部 0 级推进四季无产出、不派发空产出事件
    for (let s = 1; s <= 4; s++) {
      const r1 = h1.bus.dispatchCommand(issueCommand(sanctuaryAdvanceSeason, undefined))
      const r2 = h2.bus.dispatchCommand(issueCommand(sanctuaryAdvanceSeason, undefined))
      expect(r1).toEqual({ season: s, expGained: 0, items: [], currencies: [] })
      expect(r2).toEqual(r1)
    }
    expect(h1.events.filter((e) => e.type === "sanctuary.periodic_yield")).toHaveLength(0)

    // 分别升级聚灵阵(2级)、百草灵田(2级)、地火丹器室(2级)、护山大阵(1级)
    for (const h of [h1, h2]) {
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "聚灵阵" }))
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "聚灵阵" }))
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "百草灵田" }))
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "百草灵田" }))
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "地火丹器室" }))
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "地火丹器室" }))
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "护山大阵" }))
    }
    // 重置计数方便核对年度收获
    h1.ledger.items = {}
    h2.ledger.items = {}

    const results1 = []
    const results2 = []
    for (let i = 0; i < 4; i++) {
      results1.push(h1.bus.dispatchCommand(issueCommand(sanctuaryAdvanceSeason, undefined)))
      results2.push(h2.bus.dispatchCommand(issueCommand(sanctuaryAdvanceSeason, undefined)))
    }
    expect(results1).toEqual(results2)
    // 第 5、6、7 季仅产聚灵阵 2 级修为(20)
    expect(results1[0]).toEqual({ season: 5, expGained: 20, items: [], currencies: [] })
    expect(results1[1]).toEqual({ season: 6, expGained: 20, items: [], currencies: [] })
    expect(results1[2]).toEqual({ season: 7, expGained: 20, items: [], currencies: [] })
    // 第 8 季（4 的倍数）额外产出百草灵田 2 级材料与地火丹器室 2 级货币
    expect(results1[3]).toEqual({
      season: 8,
      expGained: 20,
      items: [
        { itemId: "下品妖核", count: 2 },
        { itemId: "百年灵芝", count: 1 },
      ],
      currencies: [
        { currency: "洗练砂", count: 6 },
        { currency: "淬灵晶", count: 1 },
      ],
    })
    expect(h1.ledger.expAdded).toBe(80)
    expect(h1.ledger.items).toEqual({ 下品妖核: 2, 百年灵芝: 1 })
    expect(h1.ledger.currencies).toEqual({ 洗练砂: 6, 淬灵晶: 1 })
  })

  it("封锁状态阻止交互操作，但存档恢复与深度冻结隔离完整无损", () => {
    const h = createHarness({ realmIndex: 5, stones: 50000, items: richMaterials(50) })
    h.ledger.blockedReason = "战斗战报播放中"
    expect(() =>
      h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "聚灵阵" })),
    ).toThrow("战斗战报播放中")
    expect(() =>
      h.bus.dispatchCommand(issueCommand(sanctuaryUnlockBeast, { beastId: "青鸾灵雀", free: true })),
    ).toThrow("战斗战报播放中")

    h.ledger.blockedReason = null
    h.bus.dispatchCommand(issueCommand(sanctuaryUpgradeFacility, { facilityId: "护山大阵" }))
    h.bus.dispatchCommand(issueCommand(sanctuaryUnlockBeast, { beastId: "玄岩灵龟", free: true }))
    h.bus.dispatchCommand(issueCommand(sanctuaryFeedBeast, { beastId: "玄岩灵龟" }))
    h.bus.dispatchCommand(issueCommand(sanctuaryDeployBeast, { beastId: "玄岩灵龟" }))
    h.bus.dispatchCommand(
      issueCommand(sanctuaryCondenseNatal, { form: "山河大印", element: "土" }),
    )
    h.bus.dispatchCommand(issueCommand(sanctuaryAdvanceSeason, undefined))

    const originalState = h.module.getState()!
    expect(Object.isFrozen(originalState)).toBe(true)
    expect(Object.isFrozen(originalState.facilities)).toBe(true)
    expect(Object.isFrozen(originalState.beasts)).toBe(true)
    expect(Object.isFrozen(originalState.natalTreasure)).toBe(true)

    const savedJson = JSON.parse(JSON.stringify(originalState)) as SanctuaryState
    const hRestored = createHarness({ restore: savedJson })
    expect(hRestored.bus.executeQuery(runQuery(sanctuaryStateQuery, undefined))).toEqual(originalState)
    expect(hRestored.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined))).toEqual(
      h.bus.executeQuery(runQuery(sanctuaryLoadoutQuery, undefined)),
    )

    // 破坏性篡改校验：阶位与等级不匹配 / 出战未解锁灵兽
    const badStage: SanctuaryState = {
      ...createEmptySanctuaryState(),
      beasts: { 玄岩灵龟: { beastId: "玄岩灵龟", level: 4, stageIndex: 0 } },
    }
    expect(() => isolateSanctuaryState(badStage, SANCTUARY_CONFIG)).toThrow(/阶位与等级不匹配/)

    const badDeploy: SanctuaryState = {
      ...createEmptySanctuaryState(),
      activeBeastId: "玄岩灵龟",
    }
    expect(() => isolateSanctuaryState(badDeploy, SANCTUARY_CONFIG)).toThrow(/未解锁/)

    // computeBeastLoadout 与状态一致
    const turtleDef = SANCTUARY_CONFIG.beasts.find((b) => b.id === "玄岩灵龟")!
    const turtleLoadout = computeBeastLoadout(originalState.beasts["玄岩灵龟"]!, turtleDef)
    expect(turtleLoadout.stageLabel).toBe("幼生期")
    expect(turtleLoadout.moves[0]!.id).toBe("玄龟镇海")
  })
})
