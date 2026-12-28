import { describe, expect, it } from "vitest"
import { CoreBus, issueCommand, defineQuery, runQuery } from "../../core/index.ts"
import { CONVENTIONAL_WEAPON_TYPES } from "../battle/index.ts"
import type { WeaponType } from "../battle/index.ts"
import { EXPLORATION_CONFIG } from "../../data/module/exploration/index.ts"
import { TECHNIQUE_GRADES, TechniquesModule, queryTechniqueLoadout, techniquesEquip, techniquesEquipArts, techniquesPruneIncompatibleArts, techniquesUseActive, techniquesAdvance, validateMartialArtsTable } from "./index.ts"
import { TECHNIQUE_TABLE, MARTIAL_ARTS } from "../../data/module/techniques/index.ts"

const ELEMENTS = ["木", "火", "土", "金", "水"] as const
const state = () => ({ knownTechniqueIds: ["青木引气诀", "赤炎吐纳法"], activeTechniqueId: "青木引气诀", knownArtIds: MARTIAL_ARTS.slice(0, 4).map(a => a.id), equippedArtIds: MARTIAL_ARTS.slice(0, 4).map(a => a.id) })

describe("心法战斗装备", () => {
  it("卸心法及换成不足容量时卸全部武技，已学保留", () => {
    const owner = new TechniquesModule(); owner.restore(state()); owner.equip(null)
    expect(owner.getState()?.equippedArtIds).toEqual([]); expect(owner.getState()?.knownArtIds).toHaveLength(4)
    const table = { ...TECHNIQUE_TABLE, techniques: TECHNIQUE_TABLE.techniques.map(t => ({ ...t, artCapacity: t.id === "赤炎吐纳法" ? 1 : 4 })) }
    const limited = new TechniquesModule({ table }); limited.restore(state()); limited.equip("赤炎吐纳法")
    expect(limited.getState()?.equippedArtIds).toEqual([])
  })
  it("容量足够保留，拒绝未学及重复武技", () => {
    const owner = new TechniquesModule(); owner.restore(state()); owner.equip("赤炎吐纳法")
    expect(owner.getState()?.equippedArtIds).toHaveLength(4)
    expect(() => owner.equipArts([MARTIAL_ARTS[0]!.id, MARTIAL_ARTS[0]!.id])).toThrow()
    expect(() => owner.equipArts(["未知"])).toThrow()
  })
  it("战报封锁公共换装及主动命令且不改变状态", () => {
    const bus = new CoreBus(); const blocker = defineQuery<"test.block", void, { reason: string } | null>("test.block")
    bus.registerQuery(blocker, () => ({ reason: "战报播放中" }))
    const owner = new TechniquesModule({ blocker: runQuery(blocker, undefined) }); owner.restore(state()); owner.register(bus)
    const before = owner.getState()
    expect(() => bus.dispatchCommand(issueCommand(techniquesEquip, { id: null }))).toThrow("战报")
    expect(() => bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: [] }))).toThrow("战报")
    expect(() => bus.dispatchCommand(issueCommand(techniquesUseActive, undefined))).toThrow("战报")
    expect(owner.getState()).toBe(before)
  })
  it("主动按4Tick每月计时，换装清增益但保留冷却", () => {
    const owner = new TechniquesModule(); owner.restore(state())
    expect(queryTechniqueLoadout(owner.getState()!, 0).buffs).toEqual([])
    owner.useActive(10); expect(owner.getState()?.activeCooldowns?.青木引气诀).toBe(34)
    expect(queryTechniqueLoadout(owner.getState()!, 17).buffs).toHaveLength(1)
    expect(queryTechniqueLoadout(owner.getState()!, 18).buffs).toHaveLength(0)
    owner.equip("赤炎吐纳法"); expect(owner.getState()?.worldBuff).toBeNull()
    owner.equip("青木引气诀"); expect(() => owner.useActive(33)).toThrow("冷却")
    owner.useActive(34); expect(owner.getState()?.activeCooldowns?.青木引气诀).toBe(58)
  })
  it("世界期限结束清增益，查询不倒扣，输入与输出隔离", () => {
    const bus = new CoreBus(); let tick = 0
    const time = defineQuery<"test.time", void, number>("test.time"); bus.registerQuery(time, () => tick)
    const owner = new TechniquesModule({ currentTick: runQuery(time, undefined) }); const source = state(); owner.restore(source); owner.register(bus)
    source.knownTechniqueIds.length = 0
    bus.dispatchCommand(issueCommand(techniquesUseActive, undefined))
    for (let i = 0; i < 10; i++) expect(queryTechniqueLoadout(owner.getState()!, 1).buffs).toHaveLength(1)
    expect(owner.getState()?.knownTechniqueIds).toHaveLength(2)
    expect(Object.isFrozen(owner.getState()?.activeCooldowns)).toBe(true)
    tick = 8; bus.dispatchCommand(issueCommand(techniquesAdvance, undefined))
    expect(owner.getState()?.worldBuff).toBeNull(); expect(owner.getState()?.activeCooldowns?.青木引气诀).toBe(24)
  })
})

describe("80 心法与 146 双分类武技内容契约 + 兵器/五行双重限制", () => {
  it("心法精确 80 门：五行各 16 门、品级凡10/黄15/玄15/地20/天20、10 门神话天品 9 武技位且 ID/护盾/Buff 唯一", () => {
    const techs = TECHNIQUE_TABLE.techniques
    expect(techs).toHaveLength(80)
    expect(new Set(techs.map(t => t.id)).size).toBe(80)
    for (const element of ELEMENTS) {
      expect(techs.filter(t => t.element === element)).toHaveLength(16)
    }
    const expectedByGrade: Readonly<Record<(typeof TECHNIQUE_GRADES)[number], number>> = {
      凡: 10,
      黄: 15,
      玄: 15,
      地: 20,
      天: 20,
    }
    for (const grade of TECHNIQUE_GRADES) {
      expect(techs.filter(t => t.grade === grade)).toHaveLength(expectedByGrade[grade])
    }
    const mythicNineSlot = techs.filter(t => t.grade === "天" && t.artCapacity === 9)
    expect(mythicNineSlot).toHaveLength(10)
    expect(mythicNineSlot.every(t => Boolean(t.activeSkill) && (t.passiveShields ?? []).length > 0)).toBe(true)
    const mythicShieldIds = techs.flatMap(t => (t.passiveShields ?? []).filter(s => s.id.startsWith("心盾·")).map(s => s.id))
    expect(mythicShieldIds).toHaveLength(30)
    expect(new Set(mythicShieldIds).size).toBe(30)
    expect(techs.flatMap(t => t.passiveShields ?? []).every(s => Number.isSafeInteger(s.cooldownSeasons) && s.cooldownSeasons >= 1 && s.cooldownSeasons <= 6)).toBe(true)
    const activeBuffIds = techs.flatMap(t => (t.activeSkill ? [t.activeSkill.buff.id] : []))
    expect(activeBuffIds.length).toBeGreaterThanOrEqual(55)
    expect(new Set(activeBuffIds).size).toBe(activeBuffIds.length)
    // 五行特化校验
    for (const tech of techs) {
      expect(tech.specialty && tech.specialty.length > 0).toBe(true)
      expect(tech.description && tech.description.length > 0).toBe(true)
      expect((tech.battleModifiers ?? []).length).toBeGreaterThan(0)
      expect((tech.passiveShields ?? []).length).toBeGreaterThan(0)
    }
    expect(techs.filter(t => t.element === "土").every(t => (t.battleModifiers ?? []).some(m => m.stat === "physicalDefense" || m.stat === "magicalDefense" || m.stat === "shieldPower"))).toBe(true)
    expect(techs.filter(t => t.element === "金").every(t => (t.battleModifiers ?? []).some(m => m.stat === "physicalAttack" || m.stat === "physicalPenetration"))).toBe(true)
    expect(techs.filter(t => t.element === "火").every(t => (t.battleModifiers ?? []).some(m => m.stat === "magicalAttack" || m.stat === "magicalPenetration"))).toBe(true)
    expect(techs.filter(t => t.element === "水").every(t => (t.battleModifiers ?? []).some(m => m.stat === "maxQi" || m.stat === "speed" || m.stat === "evasion"))).toBe(true)
    expect(techs.filter(t => t.element === "木").every(t => (t.battleModifiers ?? []).some(m => m.stat === "maxHp" || m.stat === "cultivationSpeed" || m.stat === "shieldPower"))).toBe(true)
  })

  it("武技精确 146 门：56 无属性兵器（7×8）+ 90 有属性五行（5×18），五系偏重鲜明且 100% 接入秘境掉落", () => {
    expect(validateMartialArtsTable(MARTIAL_ARTS, { requireProductionCounts: true })).toEqual([])
    expect(MARTIAL_ARTS).toHaveLength(146)
    expect(new Set(MARTIAL_ARTS.map(a => a.id)).size).toBe(146)

    const unattributed = MARTIAL_ARTS.filter(a => a.artKind === "unattributed")
    const attributed = MARTIAL_ARTS.filter(a => a.artKind === "attributed")
    expect(unattributed).toHaveLength(56)
    expect(attributed).toHaveLength(90)

    for (const weaponType of CONVENTIONAL_WEAPON_TYPES) {
      const family = unattributed.filter(a => a.weaponType === weaponType)
      expect(family).toHaveLength(8)
      expect(family.every(a => a.element === undefined)).toBe(true)
      const traits = new Set<string>()
      for (const art of family) {
        expect(art.styleTag && art.styleTag.length > 0).toBe(true)
        expect(art.description && art.description.length > 0).toBe(true)
        if (art.segments.length >= 2) traits.add("multi-hit")
        if (art.charge > 0) traits.add("charge")
        if (art.selfEffects.some(e => e.type === "heal")) traits.add("heal")
        if (art.selfEffects.some(e => e.type === "shield")) traits.add("shield")
        if (art.selfEffects.some(e => e.type === "buff")) traits.add("self-buff")
        if (art.enemyEffects.some(e => e.type === "interrupt")) traits.add("interrupt")
        if (art.enemyEffects.some(e => e.type === "buff")) traits.add("enemy-debuff")
      }
      expect(traits.size, `兵器系「${weaponType}」机制特性不足`).toBeGreaterThanOrEqual(3)
    }

    // 验证「万剑归宗」为无属性剑系物理连击（配合木心法打出木属性物理伤害）
    const wanjian = MARTIAL_ARTS.find(a => a.id === "万剑归宗")
    expect(wanjian).toBeDefined()
    expect(wanjian?.artKind).toBe("unattributed")
    expect(wanjian?.weaponType).toBe("剑")
    expect(wanjian?.element).toBeUndefined()
    expect(wanjian?.segments.every(s => s.type === "physical")).toBe(true)

    // 验证五系属性武技均无兵器限制且各有鲜明偏重
    for (const element of ELEMENTS) {
      const family = attributed.filter(a => a.element === element)
      expect(family).toHaveLength(18)
      expect(family.every(a => a.weaponType === undefined)).toBe(true)
      expect(family.every(a => a.styleTag && a.description)).toBe(true)
    }
    const wood = attributed.filter(a => a.element === "木")
    expect(wood.map(a => a.id)).toEqual(expect.arrayContaining(["缠绕术", "树界降临"]))
    expect(wood.filter(a => a.selfEffects.some(e => e.type === "heal")).length).toBeGreaterThanOrEqual(4)
    expect(wood.some(a => a.enemyEffects.some(e => e.type === "buff" && e.buff.modifiers.some(m => m.stat === "woodResist" && m.value < 0)))).toBe(true)

    const fire = attributed.filter(a => a.element === "火")
    expect(fire.map(a => a.id)).toContain("烈焰焚空")
    expect(fire.filter(a => a.selfEffects.some(e => e.type === "heal")).length).toBe(0)
    expect(fire.every(a => a.segments.length > 0 && a.segments.every(s => s.type === "magical"))).toBe(true)
    expect(fire.some(a => a.enemyEffects.some(e => e.type === "buff" && e.buff.modifiers.some(m => m.stat === "fireResist" && m.value < 0)))).toBe(true)

    const earth = attributed.filter(a => a.element === "土")
    expect(earth.some(a => a.selfEffects.some(e => e.type === "shield" && e.source.retainActions === 2))).toBe(true)
    expect(earth.some(a => a.enemyEffects.some(e => e.type === "interrupt" && e.chance === 1))).toBe(true)

    const metal = attributed.filter(a => a.element === "金")
    expect(metal.some(a => a.segments.length >= 4)).toBe(true)
    expect(metal.some(a => a.selfEffects.some(e => e.type === "buff" && e.buff.modifiers.some(m => m.stat === "critical")))).toBe(true)
    expect(metal.some(a => a.enemyEffects.some(e => e.type === "buff" && e.buff.modifiers.some(m => m.stat === "metalResist" && m.value < 0)))).toBe(true)

    const water = attributed.filter(a => a.element === "水")
    expect(water.some(a => a.selfEffects.some(e => e.type === "buff" && e.buff.modifiers.some(m => m.stat === "qiRecoveryEfficiency" || m.stat === "qiRecoveryPercent")))).toBe(true)
    expect(water.some(a => a.enemyEffects.some(e => e.type === "buff" && e.buff.modifiers.some(m => (m.stat === "qiRecoveryEfficiency" || m.stat === "qiRecoveryFlat") && m.value < 0)))).toBe(true)

    // 全部 80 心法与 146 武技 100% 接入秘境掉落池
    const droppedTechs = new Set(EXPLORATION_CONFIG.monsters.flatMap(m => m.techniqueDrops.pool.filter(p => p.kind === "technique").map(p => p.id)))
    const droppedArts = new Set(EXPLORATION_CONFIG.monsters.flatMap(m => m.techniqueDrops.pool.filter(p => p.kind === "art").map(p => p.id)))
    expect(TECHNIQUE_TABLE.techniques.every(t => droppedTechs.has(t.id))).toBe(true)
    expect(MARTIAL_ARTS.every(a => droppedArts.has(a.id))).toBe(true)
  })

  it("双分类装配与自动卸下：兵器武技检兵器、五行武技检主修心法且互不误删，查询层双重过滤", () => {
    const bus = new CoreBus()
    let currentWeapon: WeaponType | null = null
    const weaponQuery = defineQuery<"test.weapon", void, WeaponType | null>("test.weapon")
    bus.registerQuery(weaponQuery, () => currentWeapon)
    const owner = new TechniquesModule({ equippedWeaponType: runQuery(weaponQuery, undefined) })
    owner.restore({
      knownTechniqueIds: ["青木引气诀", "赤炎吐纳法"],
      activeTechniqueId: "青木引气诀",
      knownArtIds: ["青锋三叠", "断金劈", "缠绕术", "树界降临", "炎弹连珠"],
      equippedArtIds: [],
    })
    owner.register(bus)

    // 空手尝试装配无属性剑法拒绝，但有属性木武技在主修木心法时可直接装配
    expect(() => bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: ["青锋三叠"] }))).toThrow(/需要装备【剑】/)
    bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: ["缠绕术", "树界降临"] }))
    expect(owner.getState()?.equippedArtIds).toEqual(["缠绕术", "树界降临"])

    // 主修木心法拒绝装配火武技
    expect(() => bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: ["炎弹连珠"] }))).toThrow(/需要主修【火】属性心法/)

    // 装备异质武器同样可装配有属性武技，但不能装剑法
    currentWeapon = "异质"
    bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: ["树界降临"] }))
    expect(() => bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: ["青锋三叠"] }))).toThrow(/仅限【剑】/)

    // 装备剑：可同时装配无属性剑法 + 木属性法术，拒绝刀法
    currentWeapon = "剑"
    bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: ["青锋三叠", "树界降临"] }))
    expect(owner.getState()?.equippedArtIds).toEqual(["青锋三叠", "树界降临"])
    expect(() => bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: ["青锋三叠", "断金劈"] }))).toThrow(/仅限【刀】/)

    // 切换为刀：自动卸下不兼容剑法，但保留木属性武技「树界降临」
    currentWeapon = "刀"
    const pruned = bus.dispatchCommand(issueCommand(techniquesPruneIncompatibleArts, { weaponType: "刀" }))
    expect(pruned.removed).toEqual(["青锋三叠"])
    expect(owner.getState()?.equippedArtIds).toEqual(["树界降临"])
    expect(owner.getState()?.knownArtIds).toContain("青锋三叠")

    // 切回剑并重新装上「青锋三叠」+「树界降临」，然后把心法切换为火系：自动卸下「树界降临」，保留「青锋三叠」
    currentWeapon = "剑"
    bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: ["青锋三叠", "树界降临"] }))
    bus.dispatchCommand(issueCommand(techniquesEquip, { id: "赤炎吐纳法" }))
    expect(owner.getState()?.equippedArtIds).toEqual(["青锋三叠"])

    // queryTechniqueLoadout 双重过滤并返回 activeElement
    const dirty = {
      knownTechniqueIds: ["青木引气诀"],
      activeTechniqueId: "青木引气诀",
      knownArtIds: ["青锋三叠", "断金劈", "树界降临", "炎弹连珠"],
      equippedArtIds: ["青锋三叠", "断金劈", "树界降临", "炎弹连珠"],
    }
    const knifeWood = queryTechniqueLoadout(dirty, 0, TECHNIQUE_TABLE, MARTIAL_ARTS, undefined, "刀")
    expect(knifeWood.activeElement).toBe("木")
    expect(knifeWood.moves.map(m => m.id)).toEqual(["断金劈", "树界降临"])
    const unarmedWood = queryTechniqueLoadout(dirty, 0, TECHNIQUE_TABLE, MARTIAL_ARTS, undefined, null)
    expect(unarmedWood.moves.map(m => m.id)).toEqual(["树界降临"])
  })
})
