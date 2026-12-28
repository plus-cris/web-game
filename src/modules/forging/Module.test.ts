import { describe, expect, it } from "vitest"
import { CoreBus, defineCommand, defineQuery, issueCommand, runQuery } from "../../core/index.ts"
import type { BattleElement, StatName } from "../battle/index.ts"
import {
  createEmptyInventoryState,
  inventoryStateQuery,
} from "../inventory/index.ts"
import type { InventoryState } from "../inventory/index.ts"
import { RngModule, rngStateQuery } from "../rng/index.ts"
import { FORGING_CONFIG } from "../../data/module/forging/index.ts"
import {
  AFFIX_TIERS,
  createEmptyCurrencies,
  currencyChanged,
  equipmentForged,
  equipmentSalvaged,
  FORGING_CURRENCY_IDS,
  forgingAddCurrency,
  forgingCraft,
  forgingInitialize,
  forgingLoadoutQuery,
  ForgingModule,
  forgingSalvageDuplicate,
  forgingStateQuery,
  forgingToggleLock,
  isolateForgingState,
  MAX_TEMPER_LEVEL,
  queryAffixModifiers,
  queryForgingLoadout,
  RARITY_SLOT_LIMITS,
  scaleAffixValue,
  validateForgingConfig,
} from "./index.ts"
import type {
  CurrencyChangedPayload,
  EquipmentForgedPayload,
  EquipmentSalvagedPayload,
  ForgingState,
  RolledAffix,
} from "./index.ts"

const ALL_29_STATS: readonly StatName[] = [
  "maxHp",
  "maxQi",
  "physicalAttack",
  "magicalAttack",
  "physicalDefense",
  "magicalDefense",
  "physicalPenetration",
  "magicalPenetration",
  "speed",
  "hit",
  "evasion",
  "critical",
  "criticalDamage",
  "qiRecovery",
  "qiRecoveryFlat",
  "qiRecoveryEfficiency",
  "qiRecoveryPercent",
  "shieldPower",
  "cultivationSpeed",
  "woodBoost",
  "fireBoost",
  "earthBoost",
  "metalBoost",
  "waterBoost",
  "woodResist",
  "fireResist",
  "earthResist",
  "metalResist",
  "waterResist",
]

function setup(options: {
  seed?: number
  blocked?: boolean
  initialInventory?: InventoryState
  wireInventory?: boolean
  onChanged?: () => void
  onConsume?: (itemId: string, count: number) => void
} = {}) {
  const bus = new CoreBus()
  const rng = new RngModule({ state: options.seed ?? 20261225 })
  rng.register(bus)

  let invState: InventoryState = options.initialInventory ?? {
    counts: {
      青钢灵剑: 2,
      秋水无痕剑: 2,
      赤阳真火剑: 1,
      太虚古剑: 1,
      "兽火·赤磷妖焰": 1,
      灵蚕法衣: 1,
      聚气玉佩: 1,
    },
    equipped: {
      weapon: "青钢灵剑",
      armor: "灵蚕法衣",
      accessory: "聚气玉佩",
    },
  }

  const blockerQuery = defineQuery<"test.blocker", void, { readonly reason: string } | null>("test.blocker")
  bus.registerQuery(blockerQuery, () => (options.blocked ? { reason: "战报播放中" } : null))

  const changedCmd = defineCommand<"test.changed", void, void>("test.changed")
  let changedCalls = 0
  bus.registerCommand(changedCmd, () => {
    changedCalls += 1
    options.onChanged?.()
  })

  const consumeCmd = defineCommand<"test.consume", { readonly itemId: string; readonly count: number }, void>(
    "test.consume",
  )
  bus.registerCommand(consumeCmd, ({ itemId, count }) => {
    const owned = invState.counts[itemId] ?? 0
    if (owned < count) throw new RangeError(`库存不足：${itemId}`)
    const nextCounts = { ...invState.counts }
    const left = owned - count
    if (left > 0) nextCounts[itemId] = left
    else delete nextCounts[itemId]
    invState = { ...invState, counts: nextCounts }
    options.onConsume?.(itemId, count)
  })

  const wireInventory = options.wireInventory ?? true
  if (wireInventory) {
    bus.registerQuery(inventoryStateQuery, () => invState)
  }

  const module = new ForgingModule({
    blocker: runQuery(blockerQuery, undefined),
    getInventoryState: wireInventory ? runQuery(inventoryStateQuery, undefined) : undefined,
    consumeItem: wireInventory ? (itemId, count) => issueCommand(consumeCmd, { itemId, count }) : undefined,
    changed: issueCommand(changedCmd, undefined),
  })
  module.register(bus)
  bus.dispatchCommand(issueCommand(forgingInitialize, undefined))

  const currencyEvents: CurrencyChangedPayload[] = []
  const forgedEvents: EquipmentForgedPayload[] = []
  const salvagedEvents: EquipmentSalvagedPayload[] = []
  bus.subscribe(currencyChanged, (e) => currencyEvents.push(e))
  bus.subscribe(equipmentForged, (e) => forgedEvents.push(e))
  bus.subscribe(equipmentSalvaged, (e) => salvagedEvents.push(e))

  const grantAllCurrencies = (amount = 50) => {
    for (const id of FORGING_CURRENCY_IDS) {
      bus.dispatchCommand(issueCommand(forgingAddCurrency, { currencyId: id, amount }))
    }
  }

  return {
    bus,
    rng,
    module,
    grantAllCurrencies,
    getState: () => bus.executeQuery(runQuery(forgingStateQuery, undefined)),
    getInventoryState: () => invState,
    setInventoryState: (next: InventoryState) => { invState = next },
    getChangedCalls: () => changedCalls,
    currencyEvents,
    forgedEvents,
    salvagedEvents,
  }
}

function makeAffix(overrides: Partial<RolledAffix> & Pick<RolledAffix, "uid" | "groupId" | "position" | "stat">): RolledAffix {
  return {
    name: overrides.groupId,
    tier: 1,
    kind: "flat",
    value: 10,
    min: 5,
    max: 15,
    ...overrides,
  }
}

describe("ForgingModule 锻造与词缀系统", () => {
  it("生产配置通过校验：64 组（32 前 + 32 后）× 4 阶 = 256 条，覆盖全部 29 项属性与 10 组双刃狂暴后缀", () => {
    expect(validateForgingConfig(FORGING_CONFIG)).toEqual([])
    expect(FORGING_CONFIG.affixGroups).toHaveLength(64)
    expect(FORGING_CONFIG.affixGroups.filter((g) => g.position === "prefix")).toHaveLength(32)
    expect(FORGING_CONFIG.affixGroups.filter((g) => g.position === "suffix")).toHaveLength(32)
    expect(FORGING_CONFIG.affixes).toHaveLength(256)

    for (const group of FORGING_CONFIG.affixGroups) {
      expect(group.tiers).toHaveLength(4)
      const tierNumbers = new Set(group.tiers.map((t) => t.tier))
      expect(tierNumbers).toEqual(new Set(AFFIX_TIERS))
    }

    const coveredStats = new Set<StatName>()
    for (const affix of FORGING_CONFIG.affixes) {
      coveredStats.add(affix.stat)
      if (affix.secondaryStat) coveredStats.add(affix.secondaryStat)
    }
    for (const stat of ALL_29_STATS) {
      expect(coveredStats.has(stat), `缺失属性覆盖：${stat}`).toBe(true)
    }

    const frenzyGroups = FORGING_CONFIG.affixGroups.filter(
      (g) => g.position === "suffix" && g.groupId.startsWith("suf_frenzy_"),
    )
    expect(frenzyGroups).toHaveLength(10)
    for (const group of frenzyGroups) {
      for (const tier of group.tiers) {
        expect(tier.min).toBeGreaterThan(0)
        expect(tier.secondaryMax).toBeLessThan(0)
        expect(tier.secondaryMin!).toBeLessThanOrEqual(tier.secondaryMax!)
      }
    }

    expect(FORGING_CONFIG.resonances).toHaveLength(6)
    expect(FORGING_CONFIG.resonances.map((r) => r.name)).toEqual([
      "建木回春共鸣",
      "赤炎焚天共鸣",
      "后土不灭共鸣",
      "太白诛仙共鸣",
      "玄冥镇海共鸣",
      "三才古宝共鸣",
    ])
  })

  it("支持全部 6 种锻造通货入账与事件广播，并拒绝非法数量与未知通货", () => {
    const ctx = setup()
    for (const id of FORGING_CURRENCY_IDS) {
      const res = ctx.bus.dispatchCommand(issueCommand(forgingAddCurrency, { currencyId: id, amount: 7 }))
      expect(res).toEqual({ currencyId: id, amount: 7, total: 7 })
    }
    expect(ctx.currencyEvents).toHaveLength(6)
    expect(ctx.getState().currencies).toEqual({
      点灵石: 7,
      天工玉: 7,
      洗练砂: 7,
      崇高灵粹: 7,
      锁词符: 7,
      淬灵晶: 7,
    })

    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingAddCurrency, { currencyId: "点灵石", amount: 0 })),
    ).toThrow(RangeError)
    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingAddCurrency, { currencyId: "未知石" as never, amount: 1 })),
    ).toThrow(RangeError)
  })

  it("完整覆盖点灵、升华、添词、重铸、神圣洗值与淬炼（0→10 线性缩放 3%/级）", () => {
    const ctx = setup({ seed: 42 })
    ctx.grantAllCurrencies(100)

    // 1. 点灵：凡器 → 灵器（1 前 1 后，耗 1 点灵石）
    const initRes = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "点灵" }))
    expect(initRes.spent).toEqual({ 点灵石: 1 })
    expect(initRes.imprint.rarity).toBe("灵器")
    expect(initRes.imprint.prefixes).toHaveLength(1)
    expect(initRes.imprint.suffixes).toHaveLength(1)
    expect(initRes.imprint.temperLevel).toBe(0)
    expect(ctx.getState().currencies.点灵石).toBe(99)
    expect(ctx.getChangedCalls()).toBe(1)

    // 2. 升华：灵器 → 宝器（耗 1 天工玉，随机增加 1 条开放词缀，总计 3 条）
    const up1 = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "升华" }))
    expect(up1.spent).toEqual({ 天工玉: 1 })
    expect(up1.imprint.rarity).toBe("宝器")
    expect(up1.imprint.prefixes.length + up1.imprint.suffixes.length).toBe(3)
    expect(ctx.getState().currencies.天工玉).toBe(99)

    // 3. 添词：宝器补满第 4 条（耗 1 崇高灵粹）
    const exalt1 = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "添词" }))
    expect(exalt1.spent).toEqual({ 崇高灵粹: 1 })
    expect(exalt1.imprint.prefixes).toHaveLength(RARITY_SLOT_LIMITS.宝器.maxPrefixes)
    expect(exalt1.imprint.suffixes).toHaveLength(RARITY_SLOT_LIMITS.宝器.maxSuffixes)
    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "添词" })),
    ).toThrow(RangeError)

    // 4. 升华：宝器 → 古宝（耗 2 天工玉，总计 5 条）
    const up2 = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "升华" }))
    expect(up2.spent).toEqual({ 天工玉: 2 })
    expect(up2.imprint.rarity).toBe("古宝")
    expect(up2.imprint.prefixes.length + up2.imprint.suffixes.length).toBe(5)
    expect(ctx.getState().currencies.天工玉).toBe(97)
    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "升华" })),
    ).toThrow(RangeError)

    // 5. 添词：古宝补满第 6 条（3 前 3 后）
    const exalt2 = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "添词" }))
    expect(exalt2.imprint.prefixes).toHaveLength(3)
    expect(exalt2.imprint.suffixes).toHaveLength(3)
    const groupIds = [...exalt2.imprint.prefixes, ...exalt2.imprint.suffixes].map((a) => a.groupId)
    expect(new Set(groupIds).size).toBe(6)

    // 6. 重铸：耗 1 洗练砂，保留品质与词条数量，替换全部未锁词缀 UID
    const beforeUids = new Set([...exalt2.imprint.prefixes, ...exalt2.imprint.suffixes].map((a) => a.uid))
    const reforge = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "重铸" }))
    expect(reforge.spent).toEqual({ 洗练砂: 1 })
    expect(reforge.imprint.rarity).toBe("古宝")
    expect(reforge.imprint.prefixes).toHaveLength(3)
    expect(reforge.imprint.suffixes).toHaveLength(3)
    for (const a of [...reforge.imprint.prefixes, ...reforge.imprint.suffixes]) {
      expect(beforeUids.has(a.uid)).toBe(false)
    }

    // 7. 神圣洗值：耗 1 崇高灵粹，保留 UID/groupId/tier，数值仍在 [min, max]
    const divine = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "神圣洗值" }))
    expect(divine.spent).toEqual({ 崇高灵粹: 1 })
    const reforgeAll = [...reforge.imprint.prefixes, ...reforge.imprint.suffixes]
    const divineAll = [...divine.imprint.prefixes, ...divine.imprint.suffixes]
    expect(divineAll.map((a) => a.uid)).toEqual(reforgeAll.map((a) => a.uid))
    expect(divineAll.map((a) => a.groupId)).toEqual(reforgeAll.map((a) => a.groupId))
    for (const a of divineAll) {
      expect(a.value).toBeGreaterThanOrEqual(a.min)
      expect(a.value).toBeLessThanOrEqual(a.max)
      if (a.secondaryValue !== undefined) {
        expect(a.secondaryValue).toBeGreaterThanOrEqual(a.secondaryMin!)
        expect(a.secondaryValue).toBeLessThanOrEqual(a.secondaryMax!)
      }
    }

    // 8. 淬炼：0 → 10，消耗 1+2+...+10 = 55 淬灵晶，缩放系数 1.30
    let totalCrystalSpent = 0
    for (let level = 0; level < MAX_TEMPER_LEVEL; level++) {
      const temper = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "淬炼" }))
      expect(temper.spent).toEqual({ 淬灵晶: level + 1 })
      expect(temper.imprint.temperLevel).toBe(level + 1)
      totalCrystalSpent += level + 1
    }
    expect(totalCrystalSpent).toBe(55)
    expect(ctx.getState().currencies.淬灵晶).toBe(45)
    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "淬炼" })),
    ).toThrow(RangeError)

    const sampleAffix = divineAll[0]!
    expect(scaleAffixValue(sampleAffix.value, 10)).toBeCloseTo(sampleAffix.value * 1.3, 4)
    expect(queryAffixModifiers(sampleAffix, 10)[0]!.value).toBeCloseTo(sampleAffix.value * 1.3, 4)
    expect(ctx.forgedEvents.length).toBeGreaterThanOrEqual(16)
  })

  it("锁词与解锁：锁词耗 1 锁词符，重铸与神圣洗值均严格保留锁定词缀，解锁免费", () => {
    const ctx = setup({ seed: 77 })
    ctx.grantAllCurrencies(20)
    const crafted = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "点灵" }))
    const lockedPrefix = crafted.imprint.prefixes[0]!
    const unlockedSuffix = crafted.imprint.suffixes[0]!

    // 锁词
    const lockRes = ctx.bus.dispatchCommand(
      issueCommand(forgingToggleLock, { baseItemId: "青钢灵剑", affixUid: lockedPrefix.uid }),
    )
    expect(lockRes.spent).toEqual({ 锁词符: 1 })
    expect(lockRes.lockedAffixUid).toBe(lockedPrefix.uid)
    expect(ctx.getState().currencies.锁词符).toBe(19)

    // 重复锁同一条不二次扣费
    const repeatLock = ctx.bus.dispatchCommand(
      issueCommand(forgingToggleLock, { baseItemId: "青钢灵剑", affixUid: lockedPrefix.uid }),
    )
    expect(repeatLock.spent).toEqual({})
    expect(ctx.getState().currencies.锁词符).toBe(19)

    // 连续重铸 5 次：锁定前缀 UID/groupId/value 均保持完全不变，后缀持续变化
    for (let i = 0; i < 5; i++) {
      const reforged = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "重铸" }))
      expect(reforged.imprint.prefixes[0]).toEqual(lockedPrefix)
      expect(reforged.imprint.suffixes[0]!.uid).not.toBe(unlockedSuffix.uid)
      expect(reforged.imprint.lockedAffixUid).toBe(lockedPrefix.uid)
    }

    // 连续神圣洗值 5 次：锁定前缀数值保持完全不变
    for (let i = 0; i < 5; i++) {
      const divined = ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "神圣洗值" }))
      expect(divined.imprint.prefixes[0]).toEqual(lockedPrefix)
    }

    // 解锁免费
    const unlock = ctx.bus.dispatchCommand(
      issueCommand(forgingToggleLock, { baseItemId: "青钢灵剑", affixUid: null }),
    )
    expect(unlock.spent).toEqual({})
    expect(unlock.lockedAffixUid).toBeNull()
    expect(ctx.getState().currencies.锁词符).toBe(19)
  })

  it("拆解富余副本守卫：已穿戴仅剩 1 件拒绝拆解，超出部分按掉落阶位确定性产出通货", () => {
    const consumed: { itemId: string; count: number }[] = []
    const ctx = setup({
      onConsume: (itemId, count) => consumed.push({ itemId, count }),
    })

    // 灵蚕法衣已穿戴且仅有 1 件 → 拒绝
    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingSalvageDuplicate, { baseItemId: "灵蚕法衣", count: 1 })),
    ).toThrow(RangeError)
    // 青钢灵剑持有 2 件且已穿戴 1 件 → 最多拆 1 件
    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingSalvageDuplicate, { baseItemId: "青钢灵剑", count: 2 })),
    ).toThrow(RangeError)

    // 拆解 1 件青钢灵剑（炼气）→ { 点灵石: 1, 洗练砂: 1 }
    const s1 = ctx.bus.dispatchCommand(issueCommand(forgingSalvageDuplicate, { baseItemId: "青钢灵剑", count: 1 }))
    expect(s1).toEqual({
      baseItemId: "青钢灵剑",
      count: 1,
      realmTier: "炼气",
      gained: { 点灵石: 1, 洗练砂: 1 },
    })
    expect(ctx.getInventoryState().counts.青钢灵剑).toBe(1)

    // 秋水无痕剑未穿戴持有 2 件（筑基）→ 全部拆解 2 件
    const s2 = ctx.bus.dispatchCommand(issueCommand(forgingSalvageDuplicate, { baseItemId: "秋水无痕剑", count: 2 }))
    expect(s2.realmTier).toBe("筑基")
    expect(s2.gained).toEqual({ 点灵石: 2, 天工玉: 2, 洗练砂: 2, 淬灵晶: 2 })
    expect(ctx.getInventoryState().counts.秋水无痕剑).toBeUndefined()
    expect(consumed).toEqual([
      { itemId: "青钢灵剑", count: 1 },
      { itemId: "秋水无痕剑", count: 2 },
    ])
    expect(ctx.getState().totalSalvages).toBe(3)
    expect(ctx.salvagedEvents).toHaveLength(2)

    // 缺少行囊端口时拒绝拆解
    const bare = setup({ wireInventory: false })
    expect(() =>
      bare.bus.dispatchCommand(issueCommand(forgingSalvageDuplicate, { baseItemId: "青钢灵剑", count: 1 })),
    ).toThrow(RangeError)
  })

  it("全部 6 大共鸣（含异质武器五行计数与三才古宝共鸣）纯派生正确生效", () => {
    const elements: readonly { readonly el: BattleElement; readonly label: string }[] = [
      { el: "木", label: "建木回春共鸣" },
      { el: "火", label: "赤炎焚天共鸣" },
      { el: "土", label: "后土不灭共鸣" },
      { el: "金", label: "太白诛仙共鸣" },
      { el: "水", label: "玄冥镇海共鸣" },
    ]

    for (const { el, label } of elements) {
      const state: ForgingState = isolateForgingState({
        currencies: createEmptyCurrencies(),
        imprints: {
          青钢灵剑: {
            baseItemId: "青钢灵剑",
            rarity: "灵器",
            prefixes: [makeAffix({ uid: "w-p1", groupId: "g1", position: "prefix", stat: "maxHp", element: el })],
            suffixes: [makeAffix({ uid: "w-s1", groupId: "g2", position: "suffix", stat: "speed", element: el })],
            lockedAffixUid: null,
            temperLevel: 0,
          },
          灵蚕法衣: {
            baseItemId: "灵蚕法衣",
            rarity: "灵器",
            prefixes: [makeAffix({ uid: "a-p1", groupId: "g3", position: "prefix", stat: "maxQi", element: el })],
            suffixes: [],
            lockedAffixUid: null,
            temperLevel: 0,
          },
        },
        totalForges: 2,
        totalSalvages: 0,
      })

      const loadout = queryForgingLoadout(state, {
        weapon: "青钢灵剑",
        armor: "灵蚕法衣",
        accessory: null,
      })
      expect(loadout.resonanceLabels).toEqual([label])
      expect(loadout.slotSummaries[2]!.rarity).toBeNull()
    }

    // 异质火系武器自带 1 点火计数，仅需再搭配 2 条火属性词缀即可触发「赤炎焚天共鸣」
    const hetState: ForgingState = isolateForgingState({
      currencies: createEmptyCurrencies(),
      imprints: {
        "兽火·赤磷妖焰": {
          baseItemId: "兽火·赤磷妖焰",
          rarity: "古宝",
          prefixes: [makeAffix({ uid: "hw-p1", groupId: "pre_fire_boost", position: "prefix", stat: "fireBoost", element: "火", value: 12, min: 10, max: 15 })],
          suffixes: [makeAffix({ uid: "hw-s1", groupId: "suf_frenzy_fire_water", position: "suffix", stat: "fireBoost", element: "火", value: 16, min: 12, max: 20, secondaryStat: "waterResist", secondaryKind: "flat", secondaryValue: -10, secondaryMin: -12, secondaryMax: -8 })],
          lockedAffixUid: null,
          temperLevel: 0,
        },
        灵蚕法衣: {
          baseItemId: "灵蚕法衣",
          rarity: "古宝",
          prefixes: [makeAffix({ uid: "ar-p1", groupId: "pre_max_hp_flat", position: "prefix", stat: "maxHp", value: 100, min: 70, max: 125 })],
          suffixes: [],
          lockedAffixUid: null,
          temperLevel: 0,
        },
        聚气玉佩: {
          baseItemId: "聚气玉佩",
          rarity: "古宝",
          prefixes: [makeAffix({ uid: "ac-p1", groupId: "pre_max_qi_flat", position: "prefix", stat: "maxQi", value: 50, min: 48, max: 86 })],
          suffixes: [],
          lockedAffixUid: null,
          temperLevel: 0,
        },
      },
      totalForges: 3,
      totalSalvages: 0,
    })

    // 通过模块 Query 验证同时激活「赤炎焚天共鸣」与「三才古宝共鸣」
    const ctx = setup()
    ctx.module.restore(hetState)
    const loadout = ctx.bus.executeQuery(
      runQuery(forgingLoadoutQuery, {
        equipped: {
          weapon: "兽火·赤磷妖焰",
          armor: "灵蚕法衣",
          accessory: "聚气玉佩",
        },
      }),
    )
    expect(loadout.resonanceLabels).toContain("赤炎焚天共鸣")
    expect(loadout.resonanceLabels).toContain("三才古宝共鸣")
    expect(loadout.modifiers.some((m) => m.stat === "fireBoost" && m.value === 24)).toBe(true)
    expect(loadout.modifiers.some((m) => m.stat === "fireResist" && m.value === 12)).toBe(true)
    expect(loadout.modifiers.some((m) => m.stat === "waterResist" && m.value === -10)).toBe(true)
    expect(loadout.modifiers.some((m) => m.stat === "physicalAttack" && m.kind === "percent" && m.value === 0.1)).toBe(true)

    // 少 1 件古宝不触发三才古宝共鸣
    const twoAncient = queryForgingLoadout(hetState, {
      weapon: "兽火·赤磷妖焰",
      armor: "灵蚕法衣",
      accessory: null,
    })
    expect(twoAncient.resonanceLabels).toEqual(["赤炎焚天共鸣"])
  })

  it("相同 RNG 种子完全确定性一致，存档隔离拒绝越界与篡改", () => {
    const run = (seed: number) => {
      const ctx = setup({ seed })
      ctx.grantAllCurrencies(30)
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "点灵" }))
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "升华" }))
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "添词" }))
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "重铸" }))
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "神圣洗值" }))
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "淬炼" }))
      return ctx.getState()
    }

    expect(run(987654)).toEqual(run(987654))
    expect(run(987654)).not.toEqual(run(123456))

    const snap = run(555)
    expect(Object.isFrozen(snap)).toBe(true)
    expect(Object.isFrozen(snap.currencies)).toBe(true)
    expect(Object.isFrozen(snap.imprints)).toBe(true)
    expect(Object.isFrozen(snap.imprints.青钢灵剑)).toBe(true)

    // 非法存档被 isolateForgingState 拒绝
    expect(() =>
      isolateForgingState({
        ...snap,
        currencies: { ...snap.currencies, 点灵石: -1 },
      }),
    ).toThrow(RangeError)
    expect(() =>
      isolateForgingState({
        ...snap,
        imprints: {
          青钢灵剑: { ...snap.imprints.青钢灵剑!, temperLevel: 11 },
        },
      }),
    ).toThrow(RangeError)
    expect(() =>
      isolateForgingState({
        ...snap,
        imprints: {
          青钢灵剑: { ...snap.imprints.青钢灵剑!, lockedAffixUid: "不存在的UID" },
        },
      }),
    ).toThrow(RangeError)
  })

  it("阻塞期间与非法请求零 RNG 消耗且不污染状态", () => {
    const blockedCtx = setup({ blocked: true, seed: 321 })
    blockedCtx.grantAllCurrencies(10)
    const rngBefore = blockedCtx.bus.executeQuery(runQuery(rngStateQuery, undefined))
    expect(() =>
      blockedCtx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "点灵" })),
    ).toThrow("战报播放中")
    expect(blockedCtx.bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual(rngBefore)

    const ctx = setup({ seed: 321, initialInventory: createEmptyInventoryState() })
    ctx.grantAllCurrencies(10)
    const rngStart = ctx.bus.executeQuery(runQuery(rngStateQuery, undefined))
    // 未持有底材拒绝锻造，零 RNG 消耗
    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "点灵" })),
    ).toThrow(RangeError)
    // 非装备物品拒绝锻造
    expect(() =>
      ctx.bus.dispatchCommand(issueCommand(forgingCraft, { baseItemId: "不存在底材", action: "点灵" })),
    ).toThrow(RangeError)
    expect(ctx.bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual(rngStart)
    expect(ctx.getState().totalForges).toBe(0)
  })
})
