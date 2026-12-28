import { describe, expect, it } from "vitest"
import { CoreBus, defineQuery, issueCommand, runQuery } from "../../core/index.ts"
import { CONVENTIONAL_WEAPON_TYPES, ELEMENT_BOOST_STAT } from "../battle/index.ts"
import type { BattleElement } from "../battle/index.ts"
import { INVENTORY_TABLE } from "../../data/module/inventory/index.ts"
import { EXPLORATION_CONFIG } from "../../data/module/exploration/index.ts"
import {
  createEmptyInventoryState,
  EQUIPMENT_BASE_ARCHETYPES,
  EQUIPMENT_ORIGIN_TAGS,
  inventoryAddItem,
  inventoryConsumeItem,
  inventoryCraftRecipe,
  inventoryEquip,
  inventoryInitialize,
  inventoryLoadoutQuery,
  InventoryModule,
  inventoryStateQuery,
  inventoryUnequip,
  inventoryUseConsumable,
  itemConsumed,
  queryInventoryLoadout,
  validateInventoryTable,
} from "./index.ts"
import type { ConsumableEffect, EquipmentItemDefinition, InventoryTableConfig } from "./index.ts"

function setup(options: {
  blocked?: boolean
  onChanged?: () => void
  onEffect?: (effect: ConsumableEffect) => void
} = {}) {
  const bus = new CoreBus()
  const blocker = defineQuery<"test.blocker", void, { reason: string } | null>("test.blocker")
  bus.registerQuery(blocker, () => (options.blocked ? { reason: "战报播放中" } : null))
  const changed = defineQuery<"test.noop", void, void>("test.noop")
  void changed
  let changedCalls = 0
  const changedCmd = { type: "test.changed", payload: undefined } as const
  if (options.onChanged) {
    bus.registerCommand({ type: "test.changed" } as never, () => {
      changedCalls++
      options.onChanged?.()
    })
  }
  const module = new InventoryModule({
    blocker: runQuery(blocker, undefined),
    changed: options.onChanged ? (changedCmd as never) : undefined,
    applyEffect: options.onEffect ? (_bus, effect) => options.onEffect?.(effect) : undefined,
  })
  module.register(bus)
  bus.dispatchCommand(issueCommand(inventoryInitialize, undefined))
  return { bus, module, getChangedCalls: () => changedCalls }
}

describe("InventoryModule 行囊系统", () => {
  it("生产行囊与炼丹配置通过校验，含 170 件仿 PoE 底材装备（124 把 8 类武器 + 28 防具 + 18 饰品）、材料与消耗品", () => {
    expect(validateInventoryTable(INVENTORY_TABLE)).toEqual([])
    const equipments = INVENTORY_TABLE.items.filter((i): i is EquipmentItemDefinition => i.category === "equipment")
    expect(equipments).toHaveLength(170)
    const weapons = equipments.filter((i) => i.slot === "weapon")
    const armors = equipments.filter((i) => i.slot === "armor")
    const accessories = equipments.filter((i) => i.slot === "accessory")
    expect(weapons).toHaveLength(124)
    expect(armors).toHaveLength(28)
    expect(accessories).toHaveLength(18)

    // 7 类常规武器（剑/刀/枪/锤/鞭/鼎/印）每类精确 12 种底材，且同类型内词条签名互不相同（反同质化）
    for (const weaponType of CONVENTIONAL_WEAPON_TYPES) {
      const group = weapons.filter((w) => w.weaponType === weaponType)
      expect(group, `常规武器【${weaponType}】数量应为 12`).toHaveLength(12)
      const signatures = new Set(group.map((w) =>
        [...w.modifiers, ...(w.implicitModifiers ?? [])]
          .map((m) => `${m.stat}:${m.kind}`)
          .sort()
          .join(","),
      ))
      expect(signatures.size, `常规武器【${weaponType}】存在完全同质化的词条结构`).toBe(12)
    }

    // 异质武器：5 种五行属性每种精确 8 种，零正物攻、高法攻且含对应属强
    const heterogeneous = weapons.filter((w) => w.weaponType === "异质")
    expect(heterogeneous).toHaveLength(40)
    const elements: readonly BattleElement[] = ["木", "火", "土", "金", "水"]
    for (const element of elements) {
      const group = heterogeneous.filter((w) => w.weaponElement === element)
      expect(group.length, `异质武器【${element}】至少 3 种`).toBeGreaterThanOrEqual(3)
      expect(group).toHaveLength(8)
      for (const item of group) {
        const allMods = [...item.modifiers, ...(item.implicitModifiers ?? [])]
        expect(allMods.some((m) => m.stat === "magicalAttack" && m.value > 0), `${item.id} 必须提升法攻`).toBe(true)
        expect(allMods.some((m) => m.stat === "physicalAttack" && m.value > 0), `${item.id} 不得提升物攻`).toBe(false)
        expect(allMods.some((m) => m.stat === ELEMENT_BOOST_STAT[element] && m.value > 0), `${item.id} 必须提供${element}属强`).toBe(true)
      }
    }

    // 全部 170 件装备底材均不设品级，统一为「凡品」
    expect(equipments.every((eq) => eq.grade === "凡品")).toBe(true)

    // 全部 170 件底材均具备合法文化/神话谱系标签，且五大谱系均有覆盖
    const originTags = new Set<string>()
    for (const eq of equipments) {
      expect(eq.originTag, `装备 ${eq.id} 缺少 originTag`).toBeDefined()
      expect((EQUIPMENT_ORIGIN_TAGS as readonly string[]).includes(eq.originTag!), `装备 ${eq.id} originTag 非法：${eq.originTag}`).toBe(true)
      originTags.add(eq.originTag!)
    }
    expect(originTags).toEqual(new Set(EQUIPMENT_ORIGIN_TAGS))

    // 全部 170 件底材均具备合法底材流派、唯一固有标签，以及至少 1 项固有词条或护盾
    const implicitLabels = new Set<string>()
    for (const eq of equipments) {
      expect(eq.baseArchetype).toBeDefined()
      expect((EQUIPMENT_BASE_ARCHETYPES as readonly string[]).includes(eq.baseArchetype!)).toBe(true)
      expect(typeof eq.implicitLabel === "string" && eq.implicitLabel.trim().length > 0).toBe(true)
      expect(implicitLabels.has(eq.implicitLabel!)).toBe(false)
      implicitLabels.add(eq.implicitLabel!)
      const hasImplicit = (eq.implicitModifiers?.length ?? 0) > 0 || (eq.implicitShields?.length ?? 0) > 0
      expect(hasImplicit, `装备 ${eq.id} 缺少固有属性或固有护盾`).toBe(true)
    }

    // 28 件防具完整覆盖全部 7 种防具底材流派
    const armorArchetypes = new Set(armors.map((a) => a.baseArchetype))
    expect(armorArchetypes).toEqual(new Set([
      "重甲·物防",
      "轻甲·闪避",
      "法袍·灵盾",
      "鳞甲·防闪",
      "法铠·防盾",
      "幽衣·闪盾",
      "异宝·特化",
    ]))

    // 全部 170 件装备底材 100% 接入秘境掉落池
    const dropIds = new Set(EXPLORATION_CONFIG.monsters.flatMap((m) => m.equipmentDrops.pool.map((p) => p.itemId)))
    for (const eq of equipments) {
      expect(dropIds.has(eq.id), `装备底材 ${eq.id} 未接入秘境掉落池`).toBe(true)
    }

    expect(INVENTORY_TABLE.items.filter((i) => i.category === "material")).toHaveLength(16)
    expect(INVENTORY_TABLE.items.filter((i) => i.category === "consumable")).toHaveLength(16)
    expect(INVENTORY_TABLE.recipes).toHaveLength(16)

    // 新增 8 种材料全部接入秘境掉落池
    const matDropIds = new Set(EXPLORATION_CONFIG.monsters.flatMap((m) => m.materialDrops.map((d) => d.itemId)))
    for (const matId of ["赤铜砂", "青木灵藤", "地火炎晶", "幽冥寒铁", "庚金剑魄", "万年息壤", "九天星砂", "建木神芯"]) {
      expect(matDropIds.has(matId), `新材料 ${matId} 未接入秘境掉落池`).toBe(true)
    }
  })

  it("非法底材流派、防具误标兵器流派、缺少 implicitLabel 或固有护盾 ID 重复均被拒绝", () => {
    const badArchetype: InventoryTableConfig = {
      items: [{
        id: "非法流派甲",
        name: "非法流派甲",
        category: "equipment",
        slot: "armor",
        baseArchetype: "神仙·外挂" as never,
        grade: "凡品",
        realmTier: "炼气",
        description: "非法底材流派",
        modifiers: [],
      }],
      recipes: [],
    }
    expect(validateInventoryTable(badArchetype).some((e) => e.includes("底材流派非法"))).toBe(true)

    const armorWeaponArchetype: InventoryTableConfig = {
      items: [{
        id: "错标兵器流派甲",
        name: "错标兵器流派甲",
        category: "equipment",
        slot: "armor",
        baseArchetype: "兵器·剑",
        grade: "凡品",
        realmTier: "炼气",
        description: "防具误标兵器流派",
        modifiers: [],
      }],
      recipes: [],
    }
    expect(validateInventoryTable(armorWeaponArchetype).some((e) => e.includes("底材流派非法"))).toBe(true)

    const missingImplicitLabel: InventoryTableConfig = {
      items: [{
        id: "缺标签甲",
        name: "缺标签甲",
        category: "equipment",
        slot: "armor",
        baseArchetype: "重甲·物防",
        grade: "凡品",
        realmTier: "炼气",
        description: "缺固有标签",
        implicitModifiers: [{ stat: "maxHp", kind: "percent", value: 0.05 }],
        modifiers: [],
      }],
      recipes: [],
    }
    expect(validateInventoryTable(missingImplicitLabel).some((e) => e.includes("缺少 implicitLabel"))).toBe(true)

    const duplicateShield: InventoryTableConfig = {
      items: [{
        id: "重盾甲",
        name: "重盾甲",
        category: "equipment",
        slot: "armor",
        baseArchetype: "法铠·防盾",
        grade: "凡品",
        realmTier: "炼气",
        description: "固有护盾与普通护盾重名",
        implicitLabel: "重盾",
        implicitShields: [{ id: "同名护盾", category: "equipment", amount: 10, cooldownActions: 2, cooldownSeasons: 1 }],
        shields: [{ id: "同名护盾", category: "equipment", amount: 20, cooldownActions: 2, cooldownSeasons: 1 }],
        modifiers: [],
      }],
      recipes: [],
    }
    expect(validateInventoryTable(duplicateShield).some((e) => e.includes("护盾 id 非法或重复"))).toBe(true)

    const nonCommonBase: InventoryTableConfig = {
      items: [{
        id: "非凡品底材甲",
        name: "非凡品底材甲",
        category: "equipment",
        slot: "armor",
        baseArchetype: "重甲·物防",
        grade: "真品" as never,
        realmTier: "元婴",
        description: "装备底材不允许设高品级",
        modifiers: [],
      }],
      recipes: [],
    }
    expect(validateInventoryTable(nonCommonBase).some((e) => e.includes("必须统一为「凡品」"))).toBe(true)
  })

  it("queryInventoryLoadout 正确合并基础 modifiers 与底材 implicitModifiers / implicitShields", () => {
    const loadout1 = queryInventoryLoadout({
      counts: { 太古星辰重铠: 1, 赤血珊瑚坠: 1 },
      equipped: { weapon: null, armor: "太古星辰重铠", accessory: "赤血珊瑚坠" },
    })
    expect(loadout1.modifiers).toContainEqual({ stat: "maxHp", kind: "flat", value: 2900 })
    expect(loadout1.modifiers).toContainEqual({ stat: "maxHp", kind: "percent", value: 0.1 })
    expect(loadout1.modifiers).toContainEqual({ stat: "physicalDefense", kind: "percent", value: 0.12 })
    expect(loadout1.modifiers).toContainEqual({ stat: "maxHp", kind: "percent", value: 0.06 })
    expect(loadout1.shields).toEqual([])

    const loadout2 = queryInventoryLoadout({
      counts: { 太虚无相道衣: 1 },
      equipped: { weapon: null, armor: "太虚无相道衣", accessory: null },
    })
    expect(loadout2.modifiers).toContainEqual({ stat: "cultivationSpeed", kind: "flat", value: 0.18 })
    expect(loadout2.modifiers).toContainEqual({ stat: "magicalPenetration", kind: "flat", value: 45 })
    expect(loadout2.shields.map((s) => s.id)).toEqual(["无相虚盾"])
  })

  it("武器缺少合法 weaponType 或非武器携带 weaponType 均被拒绝", () => {
    const missingType: InventoryTableConfig = {
      items: [
        {
          id: "无类型武器",
          name: "无类型武器",
          category: "equipment",
          slot: "weapon",
          grade: "凡品",
          realmTier: "炼气",
          description: "缺少兵器类型",
          modifiers: [],
        },
      ],
      recipes: [],
    }
    expect(validateInventoryTable(missingType).some((e) => e.includes("缺少合法武器类型"))).toBe(true)

    const armorWithWeaponType: InventoryTableConfig = {
      items: [
        {
          id: "错标防具",
          name: "错标防具",
          category: "equipment",
          slot: "armor",
          weaponType: "剑",
          grade: "凡品",
          realmTier: "炼气",
          description: "防具误标武器类型",
          modifiers: [],
        },
      ],
      recipes: [],
    }
    expect(validateInventoryTable(armorWithWeaponType).some((e) => e.includes("不能声明武器类型"))).toBe(true)

    const badHeteroNoElem: InventoryTableConfig = {
      items: [
        {
          id: "缺五行异质",
          name: "缺五行异质",
          category: "equipment",
          slot: "weapon",
          weaponType: "异质",
          baseArchetype: "兵器·异质",
          grade: "凡品",
          realmTier: "炼气",
          description: "异质武器缺五行",
          modifiers: [{ stat: "magicalAttack", kind: "flat", value: 20 }],
        },
      ],
      recipes: [],
    }
    expect(validateInventoryTable(badHeteroNoElem).some((e) => e.includes("缺少合法五行属性"))).toBe(true)

    const badHeteroPhysical: InventoryTableConfig = {
      items: [
        {
          id: "加物攻异质",
          name: "加物攻异质",
          category: "equipment",
          slot: "weapon",
          weaponType: "异质",
          weaponElement: "火",
          baseArchetype: "兵器·异质",
          grade: "凡品",
          realmTier: "炼气",
          description: "异质武器非法加物攻",
          modifiers: [{ stat: "physicalAttack", kind: "flat", value: 10 }],
        },
      ],
      recipes: [],
    }
    const physErrs = validateInventoryTable(badHeteroPhysical)
    expect(physErrs.some((e) => e.includes("必须提供正向法术攻击"))).toBe(true)
    expect(physErrs.some((e) => e.includes("不得提供正向物理攻击"))).toBe(true)

    const normalWithElem: InventoryTableConfig = {
      items: [
        {
          id: "误标五行剑",
          name: "误标五行剑",
          category: "equipment",
          slot: "weapon",
          weaponType: "剑",
          weaponElement: "火",
          baseArchetype: "兵器·剑",
          grade: "凡品",
          realmTier: "炼气",
          description: "常规武器误标异质五行",
          modifiers: [{ stat: "physicalAttack", kind: "flat", value: 10 }],
        },
      ],
      recipes: [],
    }
    expect(validateInventoryTable(normalWithElem).some((e) => e.includes("不能声明异质五行属性"))).toBe(true)
  })

  it("重复初始化显式拒绝；非法配置在构造期拒绝", () => {
    const { bus } = setup()
    expect(() => bus.dispatchCommand(issueCommand(inventoryInitialize, undefined))).toThrow(RangeError)

    const badTable: InventoryTableConfig = {
      items: [
        {
          id: "坏物品",
          name: "坏物品",
          category: "equipment",
          slot: "ring" as never,
          grade: "凡品",
          realmTier: "炼气",
          description: "非法槽位",
          modifiers: [],
        },
      ],
      recipes: [],
    }
    expect(() => new InventoryModule({ table: badTable })).toThrow(/行囊配置非法/)
  })

  it("添加物品累加数量，穿戴/替换/卸下三槽位装备正确聚合属性与护盾", () => {
    let syncCount = 0
    const { bus, module } = setup({ onChanged: () => { syncCount++ } })
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 1 }))
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "灵蚕法衣", amount: 1 }))
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "聚气玉佩", amount: 1 }))
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "紫电飞剑", amount: 1 }))

    bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))
    bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: "灵蚕法衣" }))
    bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: "聚气玉佩" }))
    expect(syncCount).toBe(3)

    const loadout = bus.executeQuery(runQuery(inventoryLoadoutQuery, undefined))
    expect(loadout.modifiers.length).toBeGreaterThanOrEqual(6)
    expect(loadout.shields.map((s) => s.id)).toEqual(["灵蚕护光"])
    expect(loadout.weaponType).toBe("剑")

    // 替换武器
    bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: "紫电飞剑" }))
    expect(module.getState()?.equipped.weapon).toBe("紫电飞剑")
    expect(syncCount).toBe(4)

    // 卸下武器
    bus.dispatchCommand(issueCommand(inventoryUnequip, { slot: "weapon" }))
    expect(module.getState()?.equipped.weapon).toBeNull()
    expect(bus.executeQuery(runQuery(inventoryLoadoutQuery, undefined)).weaponType).toBeNull()
    expect(syncCount).toBe(5)

    // 重复穿戴或未持有装备
    expect(() => bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: "太虚古剑" }))).toThrow(/尚未持有/)
    expect(() => bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: "妖兽皮毛" }))).toThrow(/非装备/)
  })

  it("使用消耗品扣除数量并触发注入效果，数量归零后删键", () => {
    const effects: ConsumableEffect[] = []
    const { bus, module } = setup({ onEffect: (effect) => effects.push(effect) })
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "回春散", amount: 1 }))
    const result = bus.dispatchCommand(issueCommand(inventoryUseConsumable, { itemId: "回春散" }))
    expect(result).toEqual({ itemId: "回春散", remaining: 0 })
    expect(module.getState()?.counts["回春散"]).toBeUndefined()
    expect(effects).toEqual([
      { type: "resource.restore_percent", resource: "气血", ratio: 0.35 },
      { type: "resource.restore_percent", resource: "真气", ratio: 0.35 },
    ])
    expect(() => bus.dispatchCommand(issueCommand(inventoryUseConsumable, { itemId: "回春散" }))).toThrow(/数量不足/)
  })

  it("纯材料炼丹原子扣减材料并产出消耗品，材料不足拒绝且不扣除", () => {
    const { bus, module } = setup()
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "妖兽皮毛", amount: 1 }))
    expect(() => bus.dispatchCommand(issueCommand(inventoryCraftRecipe, { recipeId: "炼制回春散" }))).toThrow(/材料不足/)
    expect(module.getState()?.counts["妖兽皮毛"]).toBe(1)

    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "妖兽皮毛", amount: 2 }))
    const crafted = bus.dispatchCommand(issueCommand(inventoryCraftRecipe, { recipeId: "炼制回春散" }))
    expect(crafted).toEqual({ recipeId: "炼制回春散", outputItemId: "回春散", outputCount: 1, total: 1 })
    expect(module.getState()?.counts["妖兽皮毛"]).toBe(1)
    expect(module.getState()?.counts["回春散"]).toBe(1)

    // 新配方混合新旧材料炼制新丹药
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "赤铜砂", amount: 2 }))
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "筑基妖丹", amount: 1 }))
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "百年灵芝", amount: 1 }))
    const newCrafted = bus.dispatchCommand(issueCommand(inventoryCraftRecipe, { recipeId: "炼制铸脉灵丹" }))
    expect(newCrafted).toEqual({ recipeId: "炼制铸脉灵丹", outputItemId: "铸脉灵丹", outputCount: 1, total: 1 })
    expect(module.getState()?.counts["赤铜砂"]).toBeUndefined()
    expect(module.getState()?.counts["筑基妖丹"]).toBeUndefined()
    expect(module.getState()?.counts["百年灵芝"]).toBeUndefined()
  })

  it("inventoryConsumeItem 校验数量、保护穿戴装备、allowEquipped 卸装并发布 itemConsumed", () => {
    let changedCalls = 0
    const { bus, module } = setup({ onChanged: () => { changedCalls++ } })
    const consumedEvents: Array<{ itemId: string; amount: number; remaining: number }> = []
    bus.subscribe(itemConsumed, (payload) => consumedEvents.push(payload))

    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "赤铜砂", amount: 3 }))
    expect(bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "赤铜砂", amount: 1 }))).toEqual({
      itemId: "赤铜砂",
      amount: 1,
      remaining: 2,
    })
    expect(bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "赤铜砂", amount: 2 }))).toEqual({
      itemId: "赤铜砂",
      amount: 2,
      remaining: 0,
    })
    expect(module.getState()?.counts["赤铜砂"]).toBeUndefined()

    expect(() => bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "不存在物品", amount: 1 }))).toThrow(/未知物品/)
    expect(() => bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "赤铜砂", amount: 0 }))).toThrow(/正安全整数/)
    expect(() => bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "赤铜砂", amount: 1.5 }))).toThrow(/正安全整数/)
    expect(() => bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "赤铜砂", amount: 1 }))).toThrow(/数量不足/)

    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 2 }))
    bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))
    const syncBeforeConsume = changedCalls

    // 存在多余副本时允许消耗，保留至少 1 件穿戴中
    expect(bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "青钢灵剑", amount: 1 }))).toEqual({
      itemId: "青钢灵剑",
      amount: 1,
      remaining: 1,
    })
    expect(module.getState()?.equipped.weapon).toBe("青钢灵剑")
    expect(changedCalls).toBe(syncBeforeConsume)

    // 默认不允许消耗最后 1 件正在穿戴的装备
    expect(() => bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "青钢灵剑", amount: 1 }))).toThrow(/正在穿戴中/)
    expect(module.getState()?.equipped.weapon).toBe("青钢灵剑")

    // allowEquipped=true 时清空槽位并删键
    expect(bus.dispatchCommand(issueCommand(inventoryConsumeItem, { itemId: "青钢灵剑", amount: 1, allowEquipped: true }))).toEqual({
      itemId: "青钢灵剑",
      amount: 1,
      remaining: 0,
    })
    expect(module.getState()?.equipped.weapon).toBeNull()
    expect(module.getState()?.counts["青钢灵剑"]).toBeUndefined()
    expect(changedCalls).toBe(syncBeforeConsume + 1)

    expect(consumedEvents).toEqual([
      { itemId: "赤铜砂", amount: 1, remaining: 2 },
      { itemId: "赤铜砂", amount: 2, remaining: 0 },
      { itemId: "青钢灵剑", amount: 1, remaining: 1 },
      { itemId: "青钢灵剑", amount: 1, remaining: 0 },
    ])
  })

  it("战报播放/终局封锁下禁止换装、服丹与炼丹", () => {
    const { bus } = setup({ blocked: true })
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 1 }))
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "回春散", amount: 1 }))
    bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: "妖兽皮毛", amount: 2 }))
    expect(() => bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))).toThrow(/战报/)
    expect(() => bus.dispatchCommand(issueCommand(inventoryUseConsumable, { itemId: "回春散" }))).toThrow(/战报/)
    expect(() => bus.dispatchCommand(issueCommand(inventoryCraftRecipe, { recipeId: "炼制回春散" }))).toThrow(/战报/)
  })

  it("存档恢复严格校验且深冻结隔离外部引用", () => {
    const { bus, module } = setup()
    const raw = {
      counts: { 青钢灵剑: 1, 妖兽皮毛: 2 },
      equipped: { weapon: "青钢灵剑", armor: null, accessory: null },
    }
    module.restore(raw)
    raw.counts.妖兽皮毛 = 99
    raw.equipped.weapon = "太虚古剑"

    const snapshot = bus.executeQuery(runQuery(inventoryStateQuery, undefined))
    expect(snapshot.counts["妖兽皮毛"]).toBe(2)
    expect(snapshot.equipped.weapon).toBe("青钢灵剑")
    expect(Object.isFrozen(snapshot)).toBe(true)
    expect(Object.isFrozen(snapshot.counts)).toBe(true)
    expect(Object.isFrozen(snapshot.equipped)).toBe(true)

    expect(() => module.restore({ ...createEmptyInventoryState(), equipped: { weapon: "青钢灵剑", armor: null, accessory: null } })).toThrow(/未持有/)
    expect(() => module.restore({ counts: { 灵蚕法衣: 1 }, equipped: { weapon: "灵蚕法衣", armor: null, accessory: null } })).toThrow(/槽位不匹配/)
    expect(() => module.restore({ counts: { 未知神兵: 1 }, equipped: { weapon: null, armor: null, accessory: null } })).toThrow(/未知物品/)
  })
})
